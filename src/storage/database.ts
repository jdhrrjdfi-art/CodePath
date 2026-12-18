import type { CodeFiles, Profile } from '../domain/types';
import { createLearningPreferences } from '../learning/preferences';
import type { SourceDraft } from '../domain/python';
import { withAutomaticErrorHelp } from '../domain/ai-consent';
import { isRestorableProfile } from './profile-format';
import type { ScreenLibrary } from '../domain/ui-screen';
import { emptyScreenLibrary, validateScreenLibrary } from '../learning/screen-library';
import { emptyProjectLibrary, validateProjectLibrary, type ProjectLibrary } from '../learning/projects';

export function createProfile(): Profile {
  return { version: 1, selectedCourseId: null, learningPreferences: createLearningPreferences(), completed: {}, attempts: [], settings: { theme: 'dark', fontSize: 14, wordWrap: true } };
}

const databaseName = 'codepath-ai';
const epochKey = '__codepath_storage_epoch__';
type StorageEvent = { kind: 'paused'; reason: string } | { kind: 'reset-complete' } | {kind:'profile-replaced';settings?:Pick<Profile['settings'],'theme'|'appearance'>};
const listeners = new Set<(event: StorageEvent) => void>();
const consentListeners = new Set<() => void>();
let connection: Promise<IDBDatabase> | undefined;
let epoch: string | null | undefined;
let paused = false;
const channel = typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('codepath-data-lifecycle-v1') : null;
function emit(event: StorageEvent) { listeners.forEach((listener) => listener(event)); }
if (channel) channel.onmessage = (event) => {
  if (event.data === 'reset-complete') { paused = true; emit({ kind: 'reset-complete' }); }
  if (event.data === 'profile-replaced') { paused=true;emit({kind:'profile-replaced'}); }
  if (event.data === 'ai-consent-changed') consentListeners.forEach(listener => listener());
};
export function subscribeAiConsent(listener: () => void) {
  consentListeners.add(listener);
  return () => { consentListeners.delete(listener); };
}
export function subscribeStorageEvents(listener: (event: StorageEvent) => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export const storageWritable = () => !paused;
function pause(reason: string) { paused = true; emit({ kind: 'paused', reason }); }
function requireWritable() {
  if (paused) throw new Error('Запись приостановлена. Обнови приложение после завершения сброса.');
}
function checkEpoch(stored: unknown) {
  const observed = typeof stored === 'string' ? stored : null;
  if (epoch === undefined) epoch = observed;
  else if (epoch !== observed) {
    pause('Данные сброшены в другой вкладке. Обнови приложение, чтобы продолжить с чистым профилем.');
    throw new Error('Поколение хранилища изменилось. Старая запись отменена.');
  }
}

function database(): Promise<IDBDatabase> {
  if (!connection) {
    connection = new Promise((resolve, reject) => {
      const request = indexedDB.open(databaseName);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains('profile')) request.result.createObjectStore('profile');
        if (!request.result.objectStoreNames.contains('drafts')) request.result.createObjectStore('drafts');
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          connection = undefined;
          pause('В другой вкладке меняется хранилище. Работа остановлена, чтобы старые данные не вернулись. Дождись завершения или обнови приложение.');
        };
        resolve(db);
      };
      request.onerror = () => { connection = undefined; reject(request.error); };
      request.onblocked = () => { connection = undefined; reject(new Error('Хранилище занято. Закрой другие вкладки CodePath и обнови приложение.')); };
    });
  }
  return connection;
}

async function read<Value>(store: string, key: string): Promise<Value | undefined> {
  requireWritable();
  const db = await database();
  requireWritable();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction([...new Set(['profile', store])], 'readonly');
    let failure: unknown;
    const generation = transaction.objectStore('profile').get(epochKey);
    generation.onsuccess = () => {
      try { checkEpoch(generation.result); } catch (error) { failure = error; transaction.abort(); }
    };
    const request = transaction.objectStore(store).get(key);
    request.onsuccess = () => { if (!failure) resolve(request.result as Value | undefined); };
    transaction.onerror = () => reject(failure ?? transaction.error);
    transaction.onabort = () => reject(failure ?? transaction.error ?? new Error('Чтение прервано.'));
  });
}

async function write(store: string, key: string, value: unknown): Promise<void> {
  requireWritable();
  const db = await database();
  requireWritable();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction([...new Set(['profile', store])], 'readwrite');
    let failure: unknown;
    const generation = transaction.objectStore('profile').get(epochKey);
    generation.onsuccess = () => {
      try {
        checkEpoch(generation.result);
        checkEpoch(generation.result); transaction.objectStore(store).put(value, key);
      }
      catch (error) { failure = error; transaction.abort(); }
    };
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(failure ?? transaction.error);
    transaction.onabort = () => reject(failure ?? transaction.error ?? new Error('Сохранение прервано.'));
  });
}

export async function resetLocalData(): Promise<void> {
  requireWritable();
  paused = true;
  let db: IDBDatabase;
  try { db = await database(); }
  catch (error) {
    pause('Сброс не выполнен: нет доступа к хранилищу. Ничего не удалено. Обнови приложение и попробуй ещё раз.');
    throw error;
  }
  const nextVersion = db.version + 1;
  db.close();
  connection = undefined;
  return new Promise((resolve, reject) => {
    let abandoned = false;
    let settled = false;
    let upgraded = false;
    let blockedTimeout: ReturnType<typeof setTimeout> | undefined;
    const fail = (message: string) => {
      abandoned = true;
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      clearTimeout(blockedTimeout);
      pause(message);
      reject(new Error(message));
    };
    const timeout = setTimeout(() => fail('Сброс не завершён: хранилище не ответило. Запрос отменён. Закрой другие вкладки CodePath и обнови приложение.'), 8000);
    let request: IDBOpenDBRequest;
    try { request = indexedDB.open(databaseName, nextVersion); }
    catch { fail('Сброс не выполнен: браузер запретил доступ к IndexedDB. Обнови приложение и проверь доступ к хранилищу.'); return; }
    // close() waits for active transactions, including those in another tab.
    // Give cooperative clients a bounded drain period; a real blocker still
    // abandons this request, and any later upgrade must abort before clearing.
    request.onblocked = () => {
      blockedTimeout ??= setTimeout(() => fail('Сброс не выполнен: другая вкладка удерживает хранилище. Ничего не удалено. Закрой её и обнови приложение. Для нового сброса потребуется подтверждение.'), 1000);
    };
    request.onupgradeneeded = () => {
      const transaction = request.transaction!;
      if (abandoned) { transaction.abort(); return; }
      upgraded = true;
      clearTimeout(timeout);
      clearTimeout(blockedTimeout);
      try {
        for (const store of request.result.objectStoreNames) transaction.objectStore(store).clear();
        transaction.objectStore('profile').put(crypto.randomUUID(), epochKey);
      } catch { transaction.abort(); }
    };
    request.onerror = () => fail('Сброс не выполнен: операция IndexedDB отменена или завершилась ошибкой. Обнови приложение. Удаление не было подтверждено.');
    request.onsuccess = () => {
      request.result.close();
      if (abandoned) return;
      if (!upgraded) { fail('Хранилище уже изменилось в другой вкладке. Обнови приложение перед новым действием.'); return; }
      settled = true;
      clearTimeout(timeout);
      clearTimeout(blockedTimeout);
      channel?.postMessage('reset-complete');
      emit({ kind: 'reset-complete' });
      resolve();
    };
  });
}

export type ConsentChange = 'general' | 'automatic' | 'mode';
export class LearningHistoryConflict extends Error {
  constructor() { super('История обучения изменилась в другой вкладке. Обнови страницу перед новой попыткой: сохранённые данные не изменены.'); }
}
const sameStoredValue = (left: unknown, right: unknown) => left === right || JSON.stringify(left) === JSON.stringify(right);
// Take the stored value for an unrelated edit; never replace two divergent
// histories. Keep the caller's reference when the durable data is equivalent.
function reconcileHistoryBranch<T>(base: T, incoming: T, stored: T): T {
  if (sameStoredValue(incoming, stored)) return incoming;
  if (sameStoredValue(incoming, base)) return stored;
  if (sameStoredValue(base, stored)) return incoming;
  throw new LearningHistoryConflict();
}
// Keep independent lessons from separate tabs; two incompatible edits to the
// same lesson (including content-version changes) need a reload, not a guess.
type TheoryHistory = Profile['lessonLearning'];
function reconcileTheory(base: TheoryHistory, incoming: TheoryHistory, stored: TheoryHistory): TheoryHistory {
  if (incoming === base) return stored;
  if (sameStoredValue(incoming, stored) || sameStoredValue(base, stored)) return incoming;
  if (sameStoredValue(incoming, base)) return stored;
  const entries = new Map(Object.entries(stored ?? {}));
  for (const id of new Set([...Object.keys(base ?? {}), ...Object.keys(incoming ?? {})])) {
    const previous = base && Object.hasOwn(base, id) ? base[id] : undefined;
    const next = incoming && Object.hasOwn(incoming, id) ? incoming[id] : undefined;
    const merged = reconcileHistoryBranch(previous, next, entries.get(id));
    if (merged === undefined) entries.delete(id);
    else entries.set(id, merged);
  }
  return Object.fromEntries(entries);
}
function preserveClassicEvidence(stored:Profile, incoming:Profile):Pick<Profile,'completed'|'attempts'> {
  const completed={...stored.completed};
  for(const [lesson,at] of Object.entries(incoming.completed)){
    const previous=Date.parse(completed[lesson]), next=Date.parse(at);
    if(!Object.hasOwn(completed,lesson)||(Number.isFinite(next)&&(!Number.isFinite(previous)||next>previous))){
      Object.defineProperty(completed,lesson,{value:at,enumerable:true,writable:true,configurable:true});
    }
  }
  // Snapshots from separate tabs share earlier attempts; do not count them twice.
  const remaining=new Map<string,number>();
  for(const item of stored.attempts){
    const key=JSON.stringify(item);
    remaining.set(key,(remaining.get(key)??0)+1);
  }
  const additions=incoming.attempts.filter(item=>{
    const key=JSON.stringify(item),copies=remaining.get(key)??0;
    if(!copies)return true;
    remaining.set(key,copies-1);
    return false;
  });
  return {completed,attempts:additions.length?[...stored.attempts,...additions].sort((a,b)=>a.at.localeCompare(b.at)):stored.attempts};
}
function preserveStudyTime(stored:Profile['activeLearningSeconds'],incoming:Profile['activeLearningSeconds']):Profile['activeLearningSeconds'] {
  if (stored===undefined || stored===incoming) return incoming;
  if (incoming===undefined) return stored;
  // Each day's value is a cumulative total. Keep both dates and the
  // larger overlapping total without adding an earlier copy twice.
  const retained=new Map(Object.entries(incoming ?? {}));
  for (const [day,seconds] of Object.entries(stored ?? {})) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(seconds) || seconds<0) continue;
    const current=retained.get(day);
    if (current===undefined || !Number.isFinite(current) || seconds>current) retained.set(day,seconds);
  }
  return Object.fromEntries(retained);
}
export async function saveLearningProfile(profile: Profile, consentChange?: ConsentChange, historyBase?: Pick<Profile, 'dynamicLearning' | 'exerciseVariants' | 'lessonPractice' | 'lessonLearning'>): Promise<Profile> {
  requireWritable();
  const db = await database();
  requireWritable();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('profile', 'readwrite');
    const store = transaction.objectStore('profile');
    let failure: unknown;
    let saved = profile;
    const generation = store.get(epochKey);
    generation.onsuccess = () => {
      try {
        checkEpoch(generation.result);
        const latest = store.get('local');
        latest.onsuccess = () => {
          try {
            if (latest.result !== undefined && !isRestorableProfile(latest.result)) throw new Error('Формат профиля изменился. Обнови приложение перед сохранением.');
            const stored: Profile | undefined = latest.result;
            if (consentChange === 'automatic') saved = withAutomaticErrorHelp(stored ?? profile, profile.aiConsent?.automaticErrors?.enabled === true, profile.aiConsent!.at);
            else if (consentChange === 'mode') saved = { ...(stored ?? profile), aiSetup: profile.aiSetup, aiConsent: profile.aiConsent };
            else if (consentChange === 'general') saved = { ...(stored ?? profile), aiConsent: profile.aiConsent };
            else {
              saved = { ...profile };
              // Settings and ordinary study saves carry whole snapshots, but
              // earned completions and attempts must not disappear in a stale tab.
              if(stored&&(stored.settings.cloudSyncAccountId??null)===(profile.settings.cloudSyncAccountId??null)){
                Object.assign(saved,preserveClassicEvidence(stored,profile));
                const time=preserveStudyTime(stored.activeLearningSeconds,profile.activeLearningSeconds);
                if (time!==undefined) saved.activeLearningSeconds=time;
              }
              if (historyBase && stored) {
                // An unrelated setting write from a stale tab must keep the
                // current history. A competing study edit must be retried.
                if ((stored.settings.cloudSyncAccountId ?? null) !== (profile.settings.cloudSyncAccountId ?? null)) throw new LearningHistoryConflict();
                saved.dynamicLearning = reconcileHistoryBranch(historyBase.dynamicLearning, profile.dynamicLearning, stored.dynamicLearning);
                if (Object.hasOwn(historyBase, 'exerciseVariants')) {
                  saved.exerciseVariants = reconcileHistoryBranch(historyBase.exerciseVariants, profile.exerciseVariants, stored.exerciseVariants);
                }
                if (Object.hasOwn(historyBase, 'lessonLearning')) {
                  saved.lessonLearning = reconcileTheory(historyBase.lessonLearning, profile.lessonLearning, stored.lessonLearning);
                }
                if (Object.hasOwn(historyBase, 'lessonPractice')) {
                  saved.lessonPractice = reconcileHistoryBranch(historyBase.lessonPractice, profile.lessonPractice, stored.lessonPractice);
                }
              }
              if (stored?.aiSetup && !sameStoredValue(saved.aiSetup, stored.aiSetup)) saved.aiSetup = stored.aiSetup;
              if (stored?.aiConsent) {
                if (!sameStoredValue(saved.aiConsent, stored.aiConsent)) saved.aiConsent = stored.aiConsent;
              } else delete saved.aiConsent;
            }
            // The stored history was already validated above. Do not parse it
            // twice when a write only changes a setting or permission.
            const unchangedHistory = saved.dynamicLearning === stored?.dynamicLearning;
            if (!isRestorableProfile(unchangedHistory ? { ...saved, dynamicLearning: undefined } : saved)) throw new Error('Новый профиль нельзя восстановить. Прежние данные не изменены.');
            store.put(saved, 'local');
          } catch (problem) { failure = problem; transaction.abort(); }
        };
      } catch (problem) { failure = problem; transaction.abort(); }
    };
    transaction.oncomplete = () => {
      resolve(saved);
      if (consentChange) {
        consentListeners.forEach(listener => listener());
        try { channel?.postMessage('ai-consent-changed'); } catch {}
      }
    };
    transaction.onerror = () => reject(failure ?? transaction.error);
    transaction.onabort = () => reject(failure ?? transaction.error ?? new Error('Сохранение прервано.'));
  });
}
export const loadProfile = () => read<Profile>('profile', 'local');
export const loadScopedProfile=(scope:string)=>read<Profile>('profile','scope:'+scope);
// Replace only the profile. Drafts stay intact; an epoch barrier rejects old-tab writes.
export async function replaceLocalProfile(next:Profile|((current:Profile|undefined)=>Profile)):Promise<void>{
  if(typeof next!=='function'&&!isRestorableProfile(next))throw new Error('Некорректный профиль');
  requireWritable();const db=await database();requireWritable();
  const saved=await new Promise<Profile>((resolve,reject)=>{
    const transaction=db.transaction('profile','readwrite'),store=transaction.objectStore('profile');let failure:unknown,replacement:Profile|undefined;
    const generation=store.get(epochKey);
    generation.onsuccess=()=>{
      try{
        checkEpoch(generation.result);
        const old=store.get('local');
        old.onsuccess=()=>{
          try{
            // File imports must merge against the snapshot read under this
            // write transaction, not an earlier read that another tab can overtake.
            replacement=typeof next==='function'?next(old.result):next;
            if(typeof next==='function'&&!isRestorableProfile(replacement))throw new Error('Некорректный профиль');
            const legacyOwner=store.get('meta:draft-legacy-scope');
            legacyOwner.onsuccess=()=>{if(legacyOwner.result===undefined)store.put(old.result?.settings?.cloudSyncAccountId?'account:'+old.result.settings.cloudSyncAccountId:'guest','meta:draft-legacy-scope');};
            if(old.result&&isRestorableProfile(old.result))store.put(old.result,'scope:'+(old.result.settings.cloudSyncAccountId?'account:'+old.result.settings.cloudSyncAccountId:'guest'));
            store.put(replacement,'local');store.put(crypto.randomUUID(),epochKey);
          }catch(error){failure=error;transaction.abort();}
        };
      }catch(error){failure=error;transaction.abort();}
    };
    transaction.oncomplete=()=>replacement?resolve(replacement):reject(new Error('Замена профиля не выполнена'));
    transaction.onerror=transaction.onabort=()=>reject(failure??transaction.error??new Error('Замена профиля не выполнена'));
  });
  paused=true;try{channel?.postMessage('profile-replaced');}catch{}emit({kind:'profile-replaced',settings:{theme:saved.settings.theme,appearance:saved.settings.appearance}});
}
export const saveProfile = (profile: Profile) => write('profile', 'local', profile);
// Claim legacy drafts once, without exposing them to another account or deleting them.
async function scopedDraft<Value>(key: string, value?: Value, saving = false, beforeWrite?: (previous: Value | undefined) => void, expectedScope?: string): Promise<Value | undefined> {
  requireWritable();
  const db = await database();
  requireWritable();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(['profile', 'drafts'], 'readwrite');
    const profiles = transaction.objectStore('profile'), drafts = transaction.objectStore('drafts');
    let failure: unknown, result: Value | undefined;
    const generation = profiles.get(epochKey);
    generation.onsuccess = () => {
      try {
        checkEpoch(generation.result);
        const current = profiles.get('local');
        current.onsuccess = () => {
          const scope = current.result?.settings?.cloudSyncAccountId ? 'account:' + current.result.settings.cloudSyncAccountId : 'guest';
          if (expectedScope !== undefined && scope !== expectedScope) { failure = new Error('Профиль изменился. Открой проекты заново.'); transaction.abort(); return; }
          const scopedKey = ['scope', scope, key];
          const legacyOwner = profiles.get('meta:draft-legacy-scope');
          legacyOwner.onsuccess = () => {
            const owner = legacyOwner.result ?? scope;
            if (saving && legacyOwner.result === undefined) profiles.put(owner, 'meta:draft-legacy-scope');
            if (saving) {
              if (!beforeWrite) { drafts.put(value, scopedKey); return; }
              const previous = drafts.get(scopedKey);
              previous.onsuccess = () => {
                const persist = (stored: Value | undefined) => {
                  try { beforeWrite(stored); drafts.put(value, scopedKey); }
                  catch (error) { failure = error; transaction.abort(); }
                };
                // Reads expose the owner's legacy value until a scoped copy is
                // saved. Compare against that same value on the first edit.
                if (previous.result === undefined && owner === scope) {
                  const legacy = drafts.get(key);
                  legacy.onsuccess = () => persist(legacy.result);
                } else persist(previous.result);
              };
              return;
            }
            const stored = drafts.get(scopedKey);
            stored.onsuccess = () => {
              result = stored.result;
              if (result === undefined && owner === scope) {
                const legacy = drafts.get(key);
                legacy.onsuccess = () => { result = legacy.result; if (result !== undefined && legacyOwner.result === undefined) profiles.put(owner, 'meta:draft-legacy-scope'); };
              }
            };
          };
        };
      } catch (error) { failure = error; transaction.abort(); }
    };
    transaction.oncomplete = () => resolve(result);
    transaction.onerror = transaction.onabort = () => reject(failure ?? transaction.error ?? new Error('Не удалось сохранить черновик'));
  });
}
export const loadDraft = (id: string) => scopedDraft<CodeFiles>(id);
export const saveDraft = (id: string, files: CodeFiles) => scopedDraft(id, files, true).then(() => {});
export const sourceDraftKey = (languageId: string, id: string) => 'source:' + languageId + ':' + id;
export const loadSourceDraft = (languageId: string, id: string) => scopedDraft<SourceDraft>(sourceDraftKey(languageId, id));
export const saveSourceDraft = (languageId: string, id: string, source: string) => scopedDraft(sourceDraftKey(languageId, id), { version: 1, languageId, source } satisfies SourceDraft, true).then(() => {});
// A stale editor must not replace a newer tab's work. Compare and put in the
// same IndexedDB transaction, including on first creation and legacy migration.
export class SourceDraftConflict extends Error {}
export function saveBoundSourceDraft(languageId:string, id:string, source:string, expected:string|undefined, scope:string) {
  return scopedDraft<SourceDraft>(sourceDraftKey(languageId,id),{version:1,languageId,source},true,previous=>{
    if (previous !== undefined && (previous?.version !== 1 || previous.languageId !== languageId || typeof previous.source !== 'string'))
      throw new SourceDraftConflict();
    if (previous?.source !== expected && previous?.source !== source) throw new SourceDraftConflict();
  },scope).then(()=>{});
}
export const loadScreenLibrary = async () => {
  const value = await scopedDraft<unknown>('learning-screens:v1');
  return value === undefined ? emptyScreenLibrary() : validateScreenLibrary(value);
};
export const saveScreenLibrary = (library: ScreenLibrary, expectedRevision: number) => {
  const next = validateScreenLibrary(library);
  if (next.revision !== expectedRevision + 1) return Promise.reject(new Error('Недопустимая версия библиотеки экранов.'));
  return scopedDraft<ScreenLibrary>('learning-screens:v1', next, true, previous => {
    const current = previous === undefined ? emptyScreenLibrary() : validateScreenLibrary(previous);
    if (current.revision !== expectedRevision) throw new Error('Экраны изменились в другой вкладке. Обнови библиотеку; новая работа не перезаписала историю.');
  }).then(() => {});
};
export async function loadProjectLibrary(scope: string) {
  const value = await scopedDraft<unknown>('code-projects:v1', undefined, false, undefined, scope);
  return value === undefined ? emptyProjectLibrary() : validateProjectLibrary(value);
}
export interface ProjectSyncMeta { version:1; remoteRevision:number; base:ProjectLibrary }
export async function loadProjectSyncMeta(scope:string):Promise<ProjectSyncMeta> {
  const value=await scopedDraft<ProjectSyncMeta>('code-project-sync:v1',undefined,false,undefined,scope);
  if(!value)return {version:1,remoteRevision:0,base:emptyProjectLibrary()};
  if(value.version!==1||!Number.isSafeInteger(value.remoteRevision)||value.remoteRevision<0)throw new Error('Некорректная история синхронизации проектов');
  return {...value,base:validateProjectLibrary(value.base)};
}
export function saveProjectSyncMeta(scope:string,value:ProjectSyncMeta){
  return scopedDraft<ProjectSyncMeta>('code-project-sync:v1',{...value,base:validateProjectLibrary(value.base)},true,previous=>{
    if(previous&&previous.remoteRevision>value.remoteRevision)throw new Error('Версия синхронизации устарела');
  },scope).then(()=>{});
}
export function saveProjectLibrary(library: ProjectLibrary, expectedRevision: number, scope: string) {
  const next = validateProjectLibrary(library);
  if (next.revision !== expectedRevision + 1) return Promise.reject(new Error('Неверная версия проектов.'));
  return scopedDraft<ProjectLibrary>('code-projects:v1', next, true, previous => {
    const current = previous === undefined ? emptyProjectLibrary() : validateProjectLibrary(previous);
    if (current.revision !== expectedRevision) throw new Error('Проекты изменены в другой вкладке. Экспортируй текущую копию и обнови страницу.');
  }, scope).then(() => {});
}

import {resetPending,onResetIntent} from '../accounts/reset-session';
import { t } from "../i18n/locale";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { GenerationPollUnavailable, generationEnvelope, generationPending, generationRequest, generationTargetKey, generationTargetsMatch, prepareGenerationAdmission, readGenerationRegistry, subscribeGenerationRegistry, withGenerationLock, writeGenerationRegistry } from '../ai/generation-jobs';
import type { GenerationInput, GenerationJob, GenerationPhase, GenerationRegistry, GenerationTarget } from '../ai/generation-jobs';
import { dynamicContext, validateGeneratedCurriculum, validateModelMaterial } from '../content/dynamic-contract.mjs';
import { validateGuidance, validateNovelMaterial } from '../content/dynamic-guidance.mjs';
import type { Curriculum, DynamicMaterial, GuidanceDecision } from '../domain/dynamic';
import { guidedWork } from '../learning/guided-learning';
import { preflightMaterial } from '../learning/dynamic-runtime';
import {serverMaterialValidation} from '../learning/server-practice';
import { loadProfile, storageWritable, subscribeStorageEvents } from '../storage/database';
import { useLearning } from './learning-context';
import { withLegacyPreferences } from '../learning/preferences';

interface GenerationState {
  ready: boolean;
  jobs: GenerationJob[];
  error: string;
  start: (input: GenerationInput, target: GenerationTarget, session: string) => Promise<void>;
  cancel: (id: string) => Promise<void>;
  stopForModeChange: () => Promise<void>;
  reconnect: (id: string) => Promise<void>;
}
const GenerationContext = createContext<GenerationState | null>(null);
export const useGeneration = () => { const value = useContext(GenerationContext); if (!value) throw new Error('GenerationProvider missing'); return value; };
export const generationProfileChanged = 'Профиль изменился в другой вкладке. Обнови страницу и проверь сохранённый ответ ещё раз. Новый AI-запрос не нужен.';
const pollable = (job: GenerationJob) => generationPending(job) && !['disconnected', 'cancelling'].includes(job.phase);

export async function admitGenerationJob(job: GenerationJob, owner: string, request = generationRequest): Promise<GenerationJob> {
  try {
    const result = await request('POST', job, owner);
    return { ...job, serverId: result.id };
  } catch (problem) {
    return { ...job, phase: (problem as { status?: number }).status ? 'failed' : 'disconnected', error: (problem as Error).message };
  }
}

export async function cancelGenerationJob(job: GenerationJob, owner: string, request = generationRequest): Promise<Pick<GenerationJob, 'phase' | 'error'>> {
  try {
    const result = await request('DELETE', job, owner);
    if (result.id !== job.serverId || result.state !== 'cancelled') throw new Error('Cancellation not confirmed');
    return { phase: 'cancelled', error: t("Генерация и проверка остановлены. Старая работа не изменена.") };
  } catch (problem) {
    const inaccessible = [403, 404].includes((problem as { status?: number }).status ?? 0);
    return { phase: inaccessible ? 'failed' : 'cancelling', error: inaccessible ? t("Старая задача больше недоступна на сервере. Ответ не будет сохранён. Новый AI-запрос возможен только вручную.") : t("Сервер не подтвердил отмену. Материал не публикуется. Проверь связь и повтори отмену.") };
  }
}

export function GenerationProvider({ children }: { children: ReactNode }) {
  const learning = useLearning();
  const current = useRef(learning); current.current = learning;
  const aiEnabled=():boolean=>current.current.profile.aiConsent?.enabled===true&&current.current.profile.aiSetup?.mode!=='none';
  const [registry, setRegistry] = useState<GenerationRegistry | null>(null);
  const registryRef = useRef(registry); registryRef.current = registry;
  const [error, setError] = useState('');
  const pollers = useRef(new Map<string, AbortController>());
  const cancellations = useRef(new Map<string, Promise<void>>());
  const observe = useCallback((value: GenerationRegistry) => {
    const previous = registryRef.current;
    if (previous && (!previous.jobs.length && !value.jobs.length || JSON.stringify(previous) === JSON.stringify(value))) return;
    const next = structuredClone(value);
    registryRef.current = next; setRegistry(next);
  }, []);
  const patch = useCallback(async (id: string, changes: Partial<GenerationJob>, cancellation = false) => withGenerationLock('registry', async () => {
    const value = await readGenerationRegistry();
    const job = value.jobs.find(item => item.id === id);
    if (!job || job.phase === 'cancelled' || (!storageWritable() || resetPending())) return false;
    if (changes.phase === 'cancelling' && !generationPending(job)) return false;
    // A poll started before Stop must not resurrect work or erase its cancellation error.
    if (job.phase === 'cancelling' && !cancellation) return false;
    Object.assign(job, changes); await writeGenerationRegistry(value, job.id); observe(value); return { job, owner: value.owner };
  }), [observe]);
  const cancel = useCallback((id: string) => {
    pollers.current.get(id)?.abort();
    const existing = cancellations.current.get(id);
    if (existing) return existing;
    // Wait for admission to release the registry lock. The reply can
    // identify an existing server job whose ID differs from the local ID.
    const operation = (async () => {
      const stopping = await patch(id, { phase: 'cancelling', error: undefined }, true);
      if (!stopping) return;
      pollers.current.get(id)?.abort();
      const outcome = await cancelGenerationJob(stopping.job, stopping.owner);
      await patch(id, outcome, true);
    })().finally(() => cancellations.current.delete(id));
    cancellations.current.set(id, operation);
    return operation;
  }, [patch]);
  const stopForModeChange=useCallback(async()=>{
    // Abort active pollers synchronously, before the registry read yields.
    // Otherwise a generated response can be published while mode revocation
    // waits for its IndexedDB transaction.
    for (const controller of pollers.current.values()) controller.abort();
    const saved=await readGenerationRegistry();
    observe(saved);
    await Promise.all(saved.jobs.filter(generationPending).map(job=>cancel(job.id)));
    if((await readGenerationRegistry()).jobs.some(generationPending))throw new Error('Model cancellation not confirmed');
  },[cancel,observe]);
  const cancelAll = useCallback(() => {
    for (const controller of pollers.current.values()) controller.abort();
    const value = registryRef.current;
    if (!value) return;
    for (const job of value.jobs.filter(job => generationPending(job) || job.phase === 'failed')) {
      if (!storageWritable() || resetPending() || job.phase === 'failed') {
        // Cleanup is best effort across a reset: the old registry is read-only.
        void generationRequest('DELETE', job, value.owner).catch(() => {});
      } else if (job.phase !== 'cancelling') {
        void cancel(job.id).catch(() => {});
      }
    }
  }, [cancel]);
  useEffect(() => subscribeStorageEvents(() => cancelAll()), [cancelAll]);
  useEffect(()=>onResetIntent(()=>{if(resetPending())cancelAll();}),[cancelAll]);
  useEffect(() => { if (learning.ready && (!learning.profile.aiConsent?.enabled||learning.profile.aiSetup?.mode==='none')) cancelAll(); }, [learning.ready, learning.profile.aiConsent?.enabled, learning.profile.aiSetup?.mode, cancelAll]);
  useEffect(() => {
    for (const job of registryRef.current?.jobs ?? []) if (job.target.kind !== 'plan' && job.target.automatic && generationPending(job) && !learning.profile.dynamicLearning?.programs[job.target.programId]?.guide?.enabled) void cancel(job.id);
  }, [learning.profile.dynamicLearning, cancel]);
  useEffect(() => {
    if (!learning.ready || learning.storageSessionIssue) return;
    let disposed = false;
    let reading = false;
    let readAgain = false;
    let restoreDisconnected = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function wake() {
      clearTimeout(timer);
      if (disposed || !storageWritable() || resetPending()) return;
      if (reading) { readAgain = true; return; }
      void tick();
    }
    async function tick() {
      reading = true;
      try {
        const value = await withGenerationLock('registry', async () => {
          const saved = await readGenerationRegistry();
          if (restoreDisconnected && aiEnabled() && storageWritable() && !resetPending()) {
            const disconnected = saved.jobs.filter(job => job.phase === 'disconnected');
            for (const job of disconnected) { job.phase = 'waiting-model'; delete job.error; }
            if (disconnected.length) await writeGenerationRegistry(saved);
          }
          restoreDisconnected = false;
          return saved;
        });
        if (disposed || resetPending()) return;
        observe(value);
        const storedConsent = value.jobs.some(generationPending) ? (await loadProfile())?.aiConsent?.enabled : current.current.profile.aiConsent?.enabled;
        if (!aiEnabled() || !storedConsent) { cancelAll(); return; }
        for (const job of value.jobs.filter(pollable)) {
          if (pollers.current.has(job.id)) continue;
          const controller = new AbortController(); pollers.current.set(job.id, controller);
          void navigator.locks.request('codepath-generation-work-' + job.id, { ifAvailable: true }, async lock => {
            if (!lock || disposed) return;
            try {
              const newest = await readGenerationRegistry();
              if (!newest.jobs.some(item => item.id === job.id && pollable(item))) return;
              const result = await generationRequest('GET', job, value.owner, controller.signal);
              controller.signal.throwIfAborted();
              if (result.state === 'failed' || result.state === 'cancelled') { await patch(job.id, { phase: result.state, error: result.error ?? t("Генерация и проверка остановлены.") }); return; }
              if (result.state !== 'generated' && Date.now() - job.createdAt >= 240000) {
                await generationRequest('DELETE', job, value.owner, controller.signal).catch(() => {});
                if (!controller.signal.aborted) await patch(job.id, {phase:'failed', error:t('Подготовка заняла слишком много времени. Попробуй ещё раз')});
                return;
              }
              if (result.state !== 'generated') { if (job.phase !== result.state) await patch(job.id, { phase: result.state }); return; }
              if (result.result?.source !== 'external-model' || !['local', 'cloud'].includes(result.result.providerKind)) throw new Error(t("Источник ответа не подтверждён сервером."));
              if (!await patch(job.id, { phase: 'validating', error: undefined })) return;
              const content = job.input.intent === 'curriculum-plan' ? validateGeneratedCurriculum(result.result.content, job.input.planFormat, job.input.request.subject) as Curriculum : job.input.intent === 'curriculum-next' ? validateGuidance(result.result.content, dynamicContext(generationEnvelope(job.input))) as GuidanceDecision : validateNovelMaterial(validateModelMaterial(result.result.content, job.input.request, job.input.lessonFormat), job.input.recentMaterials) as DynamicMaterial;
              const validation = job.target.kind === 'material' ? await serverMaterialValidation(result.result.content,content as DynamicMaterial,result.result.executionValidation)??await preflightMaterial(content as DynamicMaterial, job.input.request.subject.kind === 'language' && job.input.request.subject.key === 'python', { signal: controller.signal }) : undefined;
              controller.signal.throwIfAborted();
              if (!aiEnabled() || (!storageWritable() || resetPending())) return;
              if (current.current.saveState !== 'saved') return;
              if (!await patch(job.id, { phase: 'saving' })) return;
              const stored = await loadProfile();
              controller.signal.throwIfAborted();
              if (!aiEnabled() || (!storageWritable() || resetPending())) return;
              if (job.target.kind !== 'plan' && job.target.automatic && !current.current.profile.dynamicLearning?.programs[job.target.programId]?.guide?.enabled) { await cancel(job.id); return; }
              const normalized = stored && withLegacyPreferences(stored, current.current.profile.learningPreferences?.onboarding?.at ?? '');
              if (JSON.stringify(normalized) !== JSON.stringify(current.current.profile)) {
                // Keep the existing result resumable; do not turn a local conflict into a new model request.
                await patch(job.id, { phase: 'disconnected', error: generationProfileChanged });
                return;
              }
              const state = current.current.profile.dynamicLearning;
              if (job.target.kind === 'plan') {
                if (!state?.programs[job.id]) await current.current.dispatchDynamic({ kind: 'propose', program: { id: job.id, parentId: job.target.parentId, createdAt: new Date(job.createdAt).toISOString(), providerKind: result.result.providerKind, request: job.input.request, proposal: content as Curriculum, materials: {}, progress: {}, personalization: {enabled:true,at:new Date().toISOString()}, ...(job.target.guided ? { guide: { version: 1, enabled: true, currentNodeId: (content as Curriculum).nodes.find(node => !node.prerequisites.length)!.id, requested: [], decisions: [] } } : {}) } });
              } else if (job.target.kind === 'guidance') {
                if (!state?.programs[job.target.programId]?.guide?.decisions.some(item => item.id === job.id)) await current.current.dispatchDynamic({ kind: 'guided-decision', programId: job.target.programId, nodeId: job.target.nodeId, id: job.id, decision: content as GuidanceDecision });
              } else if (!state?.programs[job.target.programId]?.materials[job.target.nodeId]) {
                await current.current.dispatchDynamic({ kind: 'material', programId: job.target.programId, nodeId: job.target.nodeId, material: { id: job.id, createdAt: new Date().toISOString(), providerKind: result.result.providerKind, content: content as DynamicMaterial, validation } });
              }
              const saved = await loadProfile();
              if (job.target.kind === 'plan' ? !saved?.dynamicLearning?.programs[job.id] : job.target.kind === 'guidance' ? !saved?.dynamicLearning?.programs[job.target.programId]?.guide?.decisions.some(item => item.id === job.id) : !saved?.dynamicLearning?.programs[job.target.programId]?.materials[job.target.nodeId]) throw new Error(t("Материал не сохранён в IndexedDB. Ответ остаётся на сервере до истечения срока; проверь сохранённый ответ ещё раз."));
              await patch(job.id, { phase: 'done', error: undefined });
              if (job.target.kind === 'plan' && window.location.hash.split('?')[0] === '#/studio' + (job.target.parentId ? '/' + job.target.parentId : '')) window.location.hash = '/studio/' + job.id + (job.target.guided ? '/' + saved!.dynamicLearning!.programs[job.id].guide!.currentNodeId : '');
            } catch (problem) {
              if (controller.signal.aborted || disposed || (!storageWritable() || resetPending())) return;
              const failure = problem as Error & { status?: number };
              const disconnected = failure instanceof GenerationPollUnavailable || (!failure.status && ['TypeError', 'TimeoutError'].includes(failure.name));
              await patch(job.id, { phase: disconnected ? 'disconnected' : 'failed', error: failure.message || t("Связь с задачей потеряна. Повторный запрос модели не запущен.") });
            }
          }).catch(problem => { if (!disposed) setError((problem as Error).message); }).finally(() => {
            if (pollers.current.get(job.id) === controller) pollers.current.delete(job.id);
          });
        }
      } catch (problem) { if (!disposed) setError((problem as Error).message); }
      finally {
        reading = false;
        if (!disposed && storageWritable() && !resetPending()) {
          if (readAgain) { readAgain = false; wake(); }
          else if (!registryRef.current || registryRef.current.jobs.some(pollable)) timer = setTimeout(wake, 1000);
        }
      }
    }
    const unsubscribe = subscribeGenerationRegistry(wake);
    const unsubscribeReset = onResetIntent(wake);
    const visible = () => { if (document.visibilityState === 'visible') wake(); };
    window.addEventListener('focus', wake);
    document.addEventListener('visibilitychange', visible);
    wake();
    return () => {
      disposed = true; clearTimeout(timer); unsubscribe(); unsubscribeReset();
      window.removeEventListener('focus', wake);
      document.removeEventListener('visibilitychange', visible);
      for (const controller of pollers.current.values()) controller.abort();
    };
  }, [learning.ready, learning.storageSessionIssue, learning.profile.settings.cloudSyncAccountId, observe, patch, cancelAll, cancel]);
  async function start(input: GenerationInput, target: GenerationTarget, session: string) {
    setError('');
    try {
      if (session === 'browser-local') throw new Error(t('Локальная модель в браузере пока отвечает на вопросы и помогает выбрать следующую тему. Для создания программы и занятий выбери модель на сервере или свой API.'));
      if (!aiEnabled() || (!storageWritable() || resetPending())) throw new Error(t("Нужно согласие на AI-обработку и доступное хранилище."));
      await withGenerationLock('registry', async () => {
        const permission=await loadProfile();
        if (!permission?.aiConsent?.enabled || permission.aiSetup?.mode==='none' || resetPending()) throw new Error(t("Согласие отозвано или не сохранено. Обнови страницу перед новым запросом."));
        const previous = await readGenerationRegistry();
        if(resetPending()) return;
        const matchTarget=target.kind==='plan'&&!target.parentId&&!target.requestKey
          ? {...target,requestKey:input.request.subject.kind+':'+input.request.subject.key} : target;
        if (previous.jobs.some(job => generationPending(job) && generationTargetsMatch(job, matchTarget))) { observe(previous); return; }
        const requestedInput = input;
        const id = crypto.randomUUID();
        // Apply preferences only to new material. Existing lessons and retry IDs are immutable.
        if(input.intent==='curriculum-material'){
          const {studyStyle,lessonMinutes}=permission.settings;
          const note=input.revisionNote.replace(/^Target lesson duration: (5|15|30) minutes\.\s*/u,'');
          input={...input,request:{...input.request,style:studyStyle && studyStyle!=='auto'?studyStyle:input.request.style},
            revisionNote:lessonMinutes?('Target lesson duration: '+lessonMinutes+' minutes. '+note).slice(0,1000):note};
        }
        const job: GenerationJob = { id, serverId: id, session, input, target, phase: 'waiting-model', createdAt: Date.now() };
        // Refuse impossible admissions before consuming a guided step's one-shot key.
        const value = prepareGenerationAdmission(previous, job);
        if (target.kind !== 'plan' && target.automatic) {
          const stored = await loadProfile();
          const state = stored?.dynamicLearning;
          const program = state?.programs[target.programId];
          const work = program && state ? guidedWork(program, state) : null;
          if (!work || generationTargetKey(work.target) !== generationTargetKey(target) || JSON.stringify(work.input) !== JSON.stringify(requestedInput)) throw new Error(t("Автоматический запрос уже начат, остановлен или устарел."));
          await current.current.dispatchDynamic({ kind: 'guided-reserve', programId: target.programId, key: work.key });
          const confirmed = await loadProfile();
          if (resetPending() || !confirmed?.aiConsent?.enabled || !confirmed.dynamicLearning?.programs[target.programId]?.guide?.enabled || !confirmed.dynamicLearning.programs[target.programId].guide?.requested.includes(work.key)) throw new Error(t("Разрешение автоматического запроса не сохранено. Запрос не отправлен."));
        }
        await writeGenerationRegistry(value, job.id); observe(value);
        if (!storageWritable() || resetPending()) return;
        try {
          const latest = await loadProfile();
          if (!aiEnabled() || !latest?.aiConsent?.enabled || latest.aiSetup?.mode === 'none') {
            Object.assign(job, { phase: 'cancelled', error: t("Генерация и проверка остановлены: согласие отозвано.") });
          } else if (storageWritable() && !resetPending()) {
            // Admission is bounded by the request timeout, not by the
            // polling effect. Detaching a view must not give up its job ID.
            Object.assign(job, await admitGenerationJob(job, value.owner));
          }
        } catch (problem) { job.phase = 'failed'; job.error = (problem as Error).message; }
        if ((!aiEnabled() || !storageWritable() || resetPending()) && generationPending(job)) {
          Object.assign(job, await cancelGenerationJob(job, value.owner));
        }
        if (storageWritable()&&!resetPending()) { await writeGenerationRegistry(value, job.id); observe({ ...value }); }
      });
    } catch (problem) { setError(t((problem as Error).message)); }
  }
  async function reconnect(id: string) { await patch(id, { phase: 'waiting-model', error: undefined }); }
  return <GenerationContext.Provider value={{ ready: registry !== null, jobs: registry?.jobs ?? [], error, start, cancel, reconnect, stopForModeChange }}>{children}</GenerationContext.Provider>;
}

export const generationLabels: Record<GenerationPhase, string> = { 'waiting-model': 'Ожидание модели', generating: 'Модель создаёт материал', validating: 'Проверяем занятие', saving: 'Сохраняем…', done: 'Проверено и сохранено', cancelling: 'Останавливаем задачу', failed: 'Материал не опубликован', disconnected: 'Нужно проверить связь с задачей', cancelled: 'Остановлено' };

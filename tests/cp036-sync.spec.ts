import { expect, test, type Page } from '@playwright/test';
import { accountProgress } from '../src/accounts/progress.js';
import { portableState, type PortableState } from '../src/accounts/portable-state.js';
import type { Profile } from '../src/domain/types';
import { seedSyntheticProfile, readRecords } from './controls-helpers';

const user={id:'cp036-isolated-profile',username:'CP036 Student',admin:false,provider:'email',linkedProviders:['email']};
const emptyProgress={version:1,completed:{},attempts:[],lessonLearning:{},lessonPractice:{}};

async function chooseLanguage(page:Page,name:string,selected:boolean){
  await page.goto('/#/');
  await page.getByRole('button',{name:'Изменить выбор',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'Изменить предпочтения',exact:true});
  const direction=dialog.locator('.preferences-step').filter({hasText:'Направление'});
  await direction.click();
  const web=dialog.getByRole('button',{name:'Группа: Веб-разработка',exact:true});
  if(await web.getAttribute('aria-pressed')!=='true')await web.click();
  const languages=dialog.locator('.preferences-step').filter({hasText:'Языки'});
  await languages.click();
  while(!await dialog.getByRole('button',{name,exact:true}).count())await dialog.getByRole('button',{name:/Ещё языки/}).click();
  const option=dialog.getByRole('button',{name,exact:true});
  if((await option.getAttribute('aria-pressed')==='true')!==selected)await option.click();
  await dialog.getByRole('button',{name:'Сохранить',exact:true}).click();
  await expect(dialog).toHaveCount(0);
}

async function languageIds(page:Page){
  const profile=(await readRecords(page)).profile.local as Profile;
  return profile.learningPreferences?.interests.filter(item=>item.kind==='language').map(item=>item.kind==='language'?item.languageId:'')??[];
}
function watchMainNavigations(page:Page){
  let count=0;page.on('framenavigated',frame=>{if(frame===page.mainFrame())count++;});
  return {get count(){return count;},waitFor:async(target:number)=>expect.poll(()=>count,{timeout:20000}).toBeGreaterThanOrEqual(target)};
}

test('Julia preference deletion survives isolated account sync, revision conflicts, reload and reauthorization',async({page})=>{
  test.setTimeout(120000);
  let activeUser:any=null;
  let serverState:PortableState|null=null;
  let serverRevision=4;
  let conflictNext=false;
  let holdNextMerge=false;
  let startHeld!:()=>void;
  let releaseHeld!:()=>void;
  let heldStarted=new Promise<void>(resolve=>{startHeld=resolve;});
  let heldRelease:Promise<void>|null=null;
  const mergeRequests:{revision:number|undefined;preferences:string[]}[]=[];
  const lastProgress={...emptyProgress} as typeof emptyProgress;

  await page.route('**/api/accounts/**',async route=>{
    const path=new URL(route.request().url()).pathname;
    const body=route.request().method()==='POST'?route.request().postDataJSON():{};
    if(path.endsWith('/config'))return route.fulfill({json:{configured:true,clientId:'synthetic.apps.googleusercontent.com',emailConfigured:true,githubConfigured:false,discordConfigured:false}});
    if(path.endsWith('/me'))return route.fulfill({json:{user:activeUser,csrf:activeUser?'synthetic-csrf':null}});
    if(path.endsWith('/activity'))return route.fulfill({json:{ok:true}});
    if(path.endsWith('/progress')){
      if(body.action==='read')return route.fulfill({json:{progress:lastProgress,state:serverState,stateRevision:serverRevision}});
      if(body.action==='merge'){
        const submitted=body.state as PortableState|undefined;
        if(submitted)mergeRequests.push({revision:body.baseStateRevision as number|undefined,preferences:submitted.learningPreferences?.interests.filter(item=>item.kind==='language').map(item=>item.kind==='language'?item.languageId:'')??[]});
        if(conflictNext&&submitted){
          conflictNext=false;serverRevision++;
          if(serverState)serverState={...serverState,settings:{...serverState.settings,fontSize:22}};
        }
        if(holdNextMerge&&submitted){
          holdNextMerge=false;heldRelease=new Promise<void>(resolve=>{releaseHeld=resolve;});startHeld();await heldRelease;
        }
        const conflict=Boolean(submitted&&body.baseStateRevision!==serverRevision);
        if(conflict)return route.fulfill({json:{progress:body.progress??lastProgress,state:serverState,stateRevision:serverRevision,conflict:true}});
        if(submitted){serverState=submitted;serverRevision++;}
        return route.fulfill({json:{progress:body.progress??lastProgress,state:serverState,stateRevision:serverRevision,conflict:false}});
      }
    }
    if(path.endsWith('/email/start'))return route.fulfill({json:{csrf:'synthetic-email-challenge',retryAfter:1}});
    if(path.endsWith('/email/verify')){activeUser=user;return route.fulfill({json:{user,csrf:'synthetic-csrf'}});}
    if(path.endsWith('/logout')){activeUser=null;return route.fulfill({json:{ok:true}});}
    return route.fulfill({json:{user:activeUser,csrf:activeUser?'synthetic-csrf':null}});
  });

  const seeded=await seedSyntheticProfile(page);
  const profile=structuredClone(seeded) as Profile;
  profile.learningPreferences={...profile.learningPreferences!,interests:[]};
  profile.languageLearning={...profile.languageLearning,julia:{version:1,path:{skillIds:['julia.intro'],currentSkillId:'julia.intro'},goal:{kind:'projects',description:'Synthetic Julia progress'},activityGoals:[]}};
  profile.settings={...profile.settings,localMutationVersion:0,lastSyncedMutationVersion:0};
  serverState=portableState(profile);
  profile.settings.lastSyncedSnapshot=JSON.stringify(serverState);
  await page.evaluate(async value=>new Promise<void>((resolve,reject)=>{
    const request=indexedDB.open('codepath-ai');
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{const db=request.result,tx=db.transaction('profile','readwrite');tx.objectStore('profile').put(value,'local');tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>reject(tx.error);};
  }),profile);

  const navigation=watchMainNavigations(page);
  activeUser=user;
  await page.reload();
  await expect(page.locator('.profile-identity > span:last-child')).toHaveText('CP036 Student');
  await navigation.waitFor(2);
  await expect.poll(async()=>((await readRecords(page)).profile.local as Profile).settings.cloudSyncAccountId).toBe(user.id);
  expect(((await readRecords(page)).profile.local as Profile).learningPreferences?.interests).toEqual([]);
  await chooseLanguage(page,'Python',true);
  await chooseLanguage(page,'Julia',true);
  await expect.poll(()=>serverState?.learningPreferences?.interests.map(item=>item.kind==='language'?item.languageId:'')).toEqual(['julia','python']);
  let stored=(await readRecords(page)).profile.local as Profile;
  expect(stored.settings.localMutationVersion).toBeGreaterThan(0);
  expect(stored.settings.lastSyncedMutationVersion).toBe(stored.settings.localMutationVersion);
  expect(stored.settings.lastSyncedSnapshot).toContain('julia');
  expect(stored.languageLearning?.julia?.goal?.description).toBe('Synthetic Julia progress');

  await chooseLanguage(page,'Julia',false);
  await expect.poll(()=>serverState?.learningPreferences?.interests.map(item=>item.kind==='language'?item.languageId:'')).toEqual(['python']);
  stored=(await readRecords(page)).profile.local as Profile;
  expect(stored.learningPreferences?.interests.map(item=>item.kind==='language'?item.languageId:'')).toEqual(['python']);
  expect(stored.languageLearning?.julia?.goal?.description).toBe('Synthetic Julia progress');
  expect(stored.settings.lastSyncedMutationVersion).toBe(stored.settings.localMutationVersion);

  await page.reload();
  await expect.poll(()=>languageIds(page)).toEqual(['python']);
  const beforeSignOut=navigation.count;
  await page.locator('.profile-identity').click();
  await page.getByRole('button',{name:'Выйти из аккаунта',exact:true}).click();
  // The hash changes before IndexedDB commits the guest profile and reloads.
  await navigation.waitFor(beforeSignOut+2);
  await expect.poll(async()=>((await readRecords(page)).profile.local as Profile).settings.cloudSyncAccountId).toBeFalsy();
  await page.waitForLoadState('load');
  // Restore the synthetic server session as if the browser authenticated again.
  activeUser=user;
  await page.reload({waitUntil:'commit'});
  await expect.poll(async()=>((await readRecords(page)).profile.local as Profile).settings.cloudSyncAccountId).toBe(user.id);
  await page.waitForLoadState('load');
  await page.goto('/#/');
  await expect(page.locator('.profile-identity > span:last-child')).toHaveText('CP036 Student');
  await expect.poll(()=>languageIds(page)).toEqual(['python']);
  await expect(page.locator('.interest-home-card').filter({hasText:'Julia'})).toHaveCount(0);
  await page.goto('/#/learn');
  await expect(page.locator('.path-interest-chip').filter({hasText:'Julia'})).toHaveCount(0);

  // Simulate a second client advancing the server revision between the local read and write.
  const syncedDeletionRequestIndex=mergeRequests.length;
  conflictNext=true;
  await chooseLanguage(page,'JavaScript',true);
  await expect.poll(()=>serverState?.learningPreferences?.interests.map(item=>item.kind==='language'?item.languageId:'')).toEqual(['javascript','python']);
  await expect.poll(async()=>((await readRecords(page)).profile.local as Profile).settings.fontSize).toBe(22);
  expect(await languageIds(page)).toEqual(['javascript','python']);
  expect(mergeRequests.slice(syncedDeletionRequestIndex).every(item=>!item.preferences.includes('julia'))).toBe(true);

  // Hold one accepted request, make a newer edit while it is in flight, then release the stale reply.
  holdNextMerge=true;heldStarted=new Promise<void>(resolve=>{startHeld=resolve;});
  await chooseLanguage(page,'TypeScript',true);
  await Promise.race([heldStarted,new Promise((_,reject)=>setTimeout(()=>reject(new Error('sync request did not enter the held fake API')),15000))]);
  await chooseLanguage(page,'Go',true);
  releaseHeld();heldRelease=null;
  await expect.poll(()=>serverState?.learningPreferences?.interests.map(item=>item.kind==='language'?item.languageId:'')).toEqual(['go','typescript','javascript','python'],{timeout:20000});
  stored=(await readRecords(page)).profile.local as Profile;
  expect(stored.settings.localMutationVersion).toBe(stored.settings.lastSyncedMutationVersion);
  expect(stored.learningPreferences?.interests.some(item=>item.kind==='language'&&item.languageId==='julia')).toBe(false);

  // Reload at equal revision and then at a different revision; the synced cloud snapshot wins both times.
  await page.reload();
  await expect.poll(()=>languageIds(page)).toEqual(['go','typescript','javascript','python']);
  serverRevision++;
  await page.reload();
  await expect.poll(()=>languageIds(page)).toEqual(['go','typescript','javascript','python']);

  await chooseLanguage(page,'Julia',true);
  await expect.poll(()=>serverState?.learningPreferences?.interests.some(item=>item.kind==='language'&&item.languageId==='julia')).toBe(true);
  stored=(await readRecords(page)).profile.local as Profile;
  expect(stored.languageLearning?.julia?.goal?.description).toBe('Synthetic Julia progress');
  expect(mergeRequests.at(-1)?.revision).toBeLessThan(serverRevision);
});

test('an equal-revision legacy cache cannot restore a removed language during account migration',async({page})=>{
  let activeUser:any=null;
  let state:PortableState|null=null;
  let revision=7;
  let lastMerge:PortableState|undefined;
  await page.route('**/api/accounts/**',async route=>{
    const path=new URL(route.request().url()).pathname,body=route.request().method()==='POST'?route.request().postDataJSON():{};
    if(path.endsWith('/config'))return route.fulfill({json:{configured:true,clientId:'synthetic.apps.googleusercontent.com'}});
    if(path.endsWith('/me'))return route.fulfill({json:{user:activeUser,csrf:activeUser?'legacy-csrf':null}});
    if(path.endsWith('/progress')){
      if(body.action==='read')return route.fulfill({json:{progress:emptyProgress,state,stateRevision:revision}});
      if(body.action==='merge'){
        if(body.state){lastMerge=body.state as PortableState;state=lastMerge;revision++;}
        return route.fulfill({json:{progress:body.progress??emptyProgress,state,stateRevision:revision}});
      }
    }
    return route.fulfill({json:{ok:true,user:activeUser,csrf:activeUser?'legacy-csrf':null}});
  });
  const guest=await seedSyntheticProfile(page);
  const local=structuredClone(guest) as Profile;
  local.learningPreferences={...local.learningPreferences!,interests:[{kind:'language',languageId:'python'},{kind:'language',languageId:'julia'}]};
  local.settings={...local.settings,cloudStateRevision:revision};
  delete local.settings.localMutationVersion;
  delete local.settings.lastSyncedMutationVersion;
  delete local.settings.lastSyncedSnapshot;
  const cloud=structuredClone(local);
  cloud.learningPreferences={...cloud.learningPreferences!,interests:[{kind:'language',languageId:'python'}]};
  state=portableState(cloud);
  await page.evaluate(async value=>new Promise<void>((resolve,reject)=>{
    const request=indexedDB.open('codepath-ai');request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{const db=request.result,tx=db.transaction('profile','readwrite'),store=tx.objectStore('profile');store.put(value.local,'scope:account:cp036-legacy');tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>reject(tx.error);};
  }),{local});
  await page.goto('/#/progress');
  await page.addInitScript(()=>Object.defineProperty(document,'visibilityState',{configurable:true,get:()=> 'hidden'}));
  const navigation=watchMainNavigations(page);activeUser={...user,id:'cp036-legacy'};
  await page.reload({waitUntil:'commit'});await navigation.waitFor(2);
  await page.waitForLoadState('load');
  await expect.poll(()=>languageIds(page)).toEqual(['python']);
  const migrated=(await readRecords(page)).profile.local as Profile;
  expect(migrated.settings.localMutationVersion).toBe(0);
  expect(migrated.settings.lastSyncedMutationVersion).toBe(0);
  expect(migrated.settings.syncConflicts?.some(conflict=>conflict.path==='learningPreferences.interests'&&JSON.stringify(conflict.local).includes('julia'))).toBe(true);
  expect(state?.learningPreferences?.interests.map(item=>item.kind==='language'?item.languageId:'')).toEqual(['python']);
  if(lastMerge)expect(lastMerge.learningPreferences?.interests.map(item=>item.kind==='language'?item.languageId:'')).toEqual(['python']);
});

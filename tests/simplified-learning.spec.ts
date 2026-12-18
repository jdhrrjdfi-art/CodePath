import {test,expect} from '@playwright/test';
import {seedSyntheticProfile,writePython} from './controls-helpers';
import {mockAiSetup,readStoredProfile} from './onboarding-helpers';
import {curriculum,learningRequest,material} from './dynamic-fixtures.mjs';

async function guest(page:import('@playwright/test').Page){
 await page.context().route('**/api/accounts/**',route=>route.fulfill({json:new URL(route.request().url()).pathname.endsWith('/config')?{configured:false}:{user:null,csrf:null}}));
 await mockAiSetup(page);
}
test('home has one continue action and a separate settings block without inventing disconnected lessons',async({page})=>{
 await guest(page);await page.route('**/api/tutor/status',route=>route.fulfill({json:{available:false,session:null}}));
 await seedSyntheticProfile(page);await page.goto('/');
 await expect(page.locator('.interest-home-card').getByRole('button',{name:'Продолжить обучение',exact:true})).toHaveCount(1);
 await expect(page.getByText('Начать обучение с ИИ',{exact:true})).toHaveCount(0);
 await page.locator('.interest-home-card').first().click({position:{x:20,y:20}});
 await expect(page.locator('#ai-settings')).toBeVisible();await expect(page.locator('#ai-settings [role=radiogroup]')).toBeVisible();
 await expect(page.getByRole('dialog')).toHaveCount(0);
});
test('continue reopens a saved personal topic with no generation request',async({page})=>{
 test.setTimeout(90000);
 await guest(page);await page.route('**/api/tutor/status',route=>route.fulfill({json:{available:false,session:null}}));let generated=0;
 await page.route('**/api/tutor/jobs/**',route=>{generated++;return route.fulfill({status:503,json:{error:'Unexpected request'}});});
 await seedSyntheticProfile(page);
 await page.evaluate(async({curriculum,learningRequest,material})=>{
  const {loadProfile,saveProfile}=await import('/src/storage/database.ts');const {applyDynamic}=await import('/src/learning/dynamic.ts');
  let profile=(await loadProfile())!;const at='2026-10-28T00:00:00Z';
  profile=applyDynamic(profile,{kind:'propose',program:{id:'personal',createdAt:at,providerKind:'local',request:learningRequest,proposal:curriculum,materials:{},progress:{}}},at,'propose');
  profile=applyDynamic(profile,{kind:'accept',programId:'personal',curriculum},at,'accept');
  const {preflightMaterial}=await import('/src/learning/dynamic-runtime.ts');
  const validation=await preflightMaterial(material,true,{signal:AbortSignal.timeout(60000)});
  profile=applyDynamic(profile,{kind:'material',programId:'personal',nodeId:'rectangle-area',material:{id:'saved-material',content:material,providerKind:'local',createdAt:at,validation}},at,'material');
  profile.dynamicLearning!.programs.personal.progress['rectangle-area']={hintLevel:0,attempts:[],quizPassedAt:at};await saveProfile(profile);
 },{curriculum,learningRequest,material});
 await page.goto('/');await page.reload();await page.locator('.interest-home-card').getByRole('button',{name:'Продолжить обучение',exact:true}).click();
 await expect(page).toHaveURL(/#\/studio\/personal\/compound-area$/);expect(generated).toBe(0);
});
test('a previously revoked AI permission stays revoked after reload and card click',async({page})=>{
 await guest(page);await page.route('**/api/tutor/status',route=>route.fulfill({json:{available:true,session:'synthetic',providerKind:'local'}}));let requests=0;
 await page.route('**/api/tutor/jobs/**',route=>{if(route.request().method()==='POST')requests++;return route.fulfill({status:503,json:{error:'Unexpected generation'}});});
 await seedSyntheticProfile(page);
 await page.evaluate(async()=>{const {loadProfile,saveProfile}=await import('/src/storage/database.ts');const profile=(await loadProfile())!;profile.aiConsent={enabled:false,at:new Date().toISOString()};await saveProfile(profile);});
 await page.goto('/');await page.reload();await page.locator('.interest-home-card').first().click();
 await expect(page.locator('#ai-settings')).toBeVisible();
 const stored=await readStoredProfile(page);expect(stored?.aiConsent?.enabled).toBe(false);expect(requests).toBe(0);
});
test('reload reconnects a disconnected job without posting another request',async({page})=>{
 await guest(page);let posts=0,gets=0;
 await page.route('**/api/tutor/status',route=>route.fulfill({json:{available:true,session:'synthetic',providerKind:'local'}}));
 await page.route('**/api/tutor/jobs/**',route=>{if(route.request().method()==='POST')posts++;if(route.request().method()==='GET')gets++;const id=new URL(route.request().url()).pathname.split('/').at(-1);return route.fulfill({json:{id,state:'failed',error:'Controlled failure'}});});
 await seedSyntheticProfile(page);
 await page.evaluate(async request=>{const {writeGenerationRegistry}=await import('/src/ai/generation-jobs.ts');const id=crypto.randomUUID();await writeGenerationRegistry({version:1,owner:crypto.randomUUID(),jobs:[{id,serverId:id,session:'synthetic',input:{intent:'curriculum-plan',request,curriculum:null,nodeId:null,revisionNote:''},target:{kind:'plan'},phase:'disconnected',createdAt:Date.now()}]});},learningRequest);
 await page.goto('/');await expect.poll(()=>gets).toBeGreaterThan(0);expect(posts).toBe(0);
});
test('two tabs share one pending plan when the same card is clicked',async({page,context})=>{
 await guest(page);let posts=0;
 await context.route('**/api/tutor/status',route=>route.fulfill({json:{available:true,session:'synthetic',providerKind:'local'}}));
 await context.route('**/api/tutor/jobs/**',route=>{if(route.request().method()==='POST')posts++;const id=new URL(route.request().url()).pathname.split('/').at(-1);return route.fulfill({json:{id,state:'generating'}});});
 await seedSyntheticProfile(page);await page.goto('/');const second=await context.newPage();await second.goto('/');
 const firstCard=page.locator('.interest-home-card').first().getByRole('button',{name:'Продолжить обучение'});
 const secondCard=second.locator('.interest-home-card').first().getByRole('button',{name:'Продолжить обучение'});
 await expect(firstCard).toBeEnabled();await expect(secondCard).toBeEnabled();
 await Promise.allSettled([firstCard.click({timeout:3000}),secondCard.click({timeout:3000})]);
 await expect.poll(()=>posts).toBe(1);await second.reload();await expect(secondCard).toBeDisabled();expect(posts).toBe(1);
 await second.close();
});
test('a pending plan for one course does not block another course card',async({page})=>{
 await guest(page);const requests:Array<{kind:string;key:string}>=[];
 await page.route('**/api/tutor/status',route=>route.fulfill({json:{available:true,configured:true,session:'synthetic',providerKind:'local'}}));
 await page.route('**/api/tutor/jobs/**',route=>{const id=new URL(route.request().url()).pathname.split('/').at(-1)!;if(route.request().method()==='POST'){const body=route.request().postDataJSON();requests.push({kind:body.learningRequest.subject.kind,key:body.learningRequest.subject.key});}return route.fulfill({json:{id,state:'generating',createdAt:Date.now(),expiresAt:Date.now()+60000}});});
 await seedSyntheticProfile(page);
 await page.evaluate(async()=>{const {loadProfile,saveProfile}=await import('/src/storage/database.ts');const profile=(await loadProfile())!;profile.learningPreferences!.interests=[{kind:'language',languageId:'python'},{kind:'language',languageId:'javascript'}];await saveProfile(profile);});
 await page.goto('/');const cards=page.locator('.interest-home-card');await expect(cards).toHaveCount(2);
 await cards.nth(0).getByRole('button',{name:'Продолжить обучение',exact:true}).click();
 await cards.nth(1).getByRole('button',{name:'Продолжить обучение',exact:true}).click();
 await expect.poll(()=>requests.length).toBe(2);
 expect(new Set(requests.map(item=>item.key))).toEqual(new Set(['python','javascript']));
});
test('retry opens AI settings if the assistant became unavailable',async({page})=>{
 await guest(page);await page.route('**/api/tutor/status',route=>route.fulfill({json:{available:false,session:null}}));
 await seedSyntheticProfile(page);
 await page.evaluate(async request=>{const {writeGenerationRegistry}=await import('/src/ai/generation-jobs.ts');const id=crypto.randomUUID();request.subject={kind:'language',key:'python',title:'Python'};await writeGenerationRegistry({version:1,owner:crypto.randomUUID(),jobs:[{id,serverId:id,session:'synthetic',input:{intent:'curriculum-plan',request,curriculum:null,nodeId:null,revisionNote:''},target:{kind:'plan'},phase:'failed',error:'failure',createdAt:Date.now()}]});},structuredClone(learningRequest));
 await page.goto('/');await page.locator('.interest-home-card').getByRole('button',{name:'Повторить'}).click();await expect(page.locator('#ai-settings')).toBeVisible();
});
test('reset signs out first, preserves server data and restarts both tabs without restoring the account',async({page,context})=>{
 let logged=false,logout=0,writesAfterLogout=0,rejectLogout=true;
 await context.route('**/api/accounts/**',route=>{
  const path=new URL(route.request().url()).pathname;
  if(path.endsWith('/config'))return route.fulfill({json:{configured:true,clientId:'synthetic.apps.googleusercontent.com'}});
  if(path.endsWith('/me'))return route.fulfill({json:{user:logged?{id:'student',username:'Student',admin:false}:null,csrf:logged?'csrf':null}});
  if(path.endsWith('/logout')){if(rejectLogout)return route.fulfill({status:503,json:{error:'Выход временно недоступен'}});logged=false;logout++;return route.fulfill({json:{ok:true}});}
  if(path.endsWith('/progress')){if(!logged&&route.request().method()==='POST')writesAfterLogout++;return route.fulfill({json:{progress:{version:1,completed:{},attempts:[],lessonLearning:{},lessonPractice:{}},state:null,stateRevision:0}});}
  return route.fulfill({json:{ok:true}});
 });
 await context.route('https://accounts.google.com/gsi/client',route=>route.fulfill({body:'window.google={accounts:{id:{initialize(){},renderButton(){},disableAutoSelect(){}}}};'}));
 await mockAiSetup(page);await seedSyntheticProfile(page);
 await page.evaluate(async()=>{const {loadProfile,saveProfile}=await import('/src/storage/database.ts');const profile=(await loadProfile())!;profile.settings.cloudSyncAccountId='student';await saveProfile(profile);});
 logged=true;await page.goto('/#/settings');await page.reload();await expect(page.locator('.sidebar .profile-identity')).toContainText('Student');
 const other=await context.newPage();await other.goto('/#/settings');
 await page.getByRole('button',{name:'Сбросить все данные',exact:true}).click();await page.getByRole('textbox',{name:'Введи СБРОС для подтверждения',exact:true}).fill('СБРОС');await page.getByRole('button',{name:'Подтвердить полный сброс',exact:true}).click();
 await expect(page.getByRole('alert').filter({hasText:'Выход временно недоступен'})).toBeVisible();expect(logged).toBe(true);await expect(page.locator('.setup-screen')).toHaveCount(0);
 rejectLogout=false;await page.getByRole('button',{name:'Подтвердить полный сброс',exact:true}).click();
 await expect(page.locator('.setup-screen')).toBeVisible();await expect(other.locator('.setup-screen')).toBeVisible();await page.reload();await expect(page.locator('.setup-screen')).toBeVisible();
 expect(logout).toBe(1);expect(writesAfterLogout).toBe(0);await other.close();
});

test('continue creates a ten-lesson personal plan without the manual studio form',async({page})=>{
 await guest(page);let plans=0,materials=0;
 await page.route('**/api/tutor/status',route=>route.fulfill({json:{available:true,configured:true,session:'synthetic',providerKind:'local'}}));
 const plan={title:'Personal Python',summary:'Controlled provider fixture',modules:[{id:'first',parentId:null,title:'First module'}],nodes:Array.from({length:10},(_,index)=>({id:'topic-'+index,moduleId:'first',title:'Topic '+index,outcome:'Learn topic '+index,prerequisites:index?['topic-'+(index-1)]:[]}))};
 await page.route('**/api/tutor/jobs/**',route=>{
  const id=new URL(route.request().url()).pathname.split('/').at(-1)!;
  if(route.request().method()==='POST'){
   const input=route.request().postDataJSON();
   if(input.intent==='curriculum-plan'){
    plans++;expect(input.planFormat).toBe('ten-lessons-v1');expect(input.learningRequest.subject.key).toBe('python');
    expect(input.learningRequest.goal).toBe('Создавать маленькие игры');
    expect(JSON.parse(input.revisionNote)).toMatchObject({daysPerWeek:4,recentResults:[{lesson:'python-first-program',passed:false,assisted:true}]});
   }
   else {materials++;return route.fulfill({json:{id,state:'failed',createdAt:Date.now(),expiresAt:Date.now()+60000,error:'Controlled test ends after plan'}});}
  }
  return route.fulfill({json:{id,state:'generated',createdAt:Date.now(),expiresAt:Date.now()+60000,result:{source:'external-model',providerKind:'local',content:plan}}});
 });
 await seedSyntheticProfile(page);
 await page.evaluate(async()=>{const {loadProfile,saveProfile}=await import('/src/storage/database.ts');const profile=(await loadProfile())!;profile.settings.forecastGoals={python:{goal:'Создавать маленькие игры',daysPerWeek:4}};profile.attempts.push({lessonId:'python-first-program',passed:false,failedTests:['output'],at:'2026-10-28T00:00:00Z',assistance:{hintLevel:1}});await saveProfile(profile);});
 await page.goto('/');await page.reload();await page.locator('.interest-home-card').getByRole('button',{name:'Продолжить обучение',exact:true}).click();
 await expect(page).toHaveURL(/#\/studio\/[^/]+\/topic-0$/);expect(plans).toBe(1);
 await expect(page.getByRole('button',{name:'Создать программу с ИИ',exact:true})).toHaveCount(0);
 await expect(page.locator('.dynamic-form')).toHaveCount(0);
 const panel=page.locator('.guided-course-status');
 const retry=panel.getByRole('button',{name:'Продолжить обучение',exact:true});
 await expect(retry).toBeVisible();
 await expect(panel.getByRole('button',{name:'Проверить сохранённый ответ ещё раз',exact:true})).toHaveCount(0);
 // Read both rectangles in one frame; the panel's entry animation is live.
 await expect.poll(()=>retry.evaluate(button=>{
  const frame=button.closest('.guided-course-status')!.getBoundingClientRect(),rect=button.getBoundingClientRect();
  return Math.min(rect.left-frame.left,frame.bottom-rect.bottom);
 })).toBeGreaterThanOrEqual(20);
 await panel.locator('.guided-options>summary').click();
 await panel.getByRole('checkbox',{name:'Автоматически готовить следующие уроки и закрепление',exact:true}).uncheck();
 const manual=page.locator('.dynamic-form').getByRole('button',{name:'Продолжить обучение',exact:true});
 await expect(manual).toBeEnabled();await manual.click();
 await expect.poll(()=>materials).toBe(2);await expect(manual).toBeEnabled();
 const programId=new URL(page.url()).hash.split('/')[2];
 expect((await readStoredProfile(page)).dynamicLearning!.programs[programId].guide!.enabled).toBe(false);
 await page.reload();await expect(manual).toBeEnabled();expect(materials).toBe(2);expect(plans).toBe(1);
});

test('the dedicated assistant settings follow both themes and both interface languages',async({page})=>{
 await guest(page);await page.route('**/api/tutor/status',route=>route.fulfill({json:{available:false,session:null}}));await seedSyntheticProfile(page);
 for(const language of ['ru','en'])for(const theme of ['dark','light']){
  await page.evaluate(async({language,theme})=>{const {loadProfile,saveProfile}=await import('/src/storage/database.ts');const profile=(await loadProfile())!;await saveProfile({...profile,settings:{...profile.settings,theme:theme as 'dark'|'light',interfaceLanguage:language as 'ru'|'en'}});},{language,theme});
  await page.goto('/#/settings?section=ai');await page.reload();
  await expect(page.locator('#ai-settings h2')).toHaveText(language==='en'?'AI settings':'Настройки ИИ');
  await expect(page.locator('#ai-settings')).toBeInViewport();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
});

test('AI settings show balanced connection modes and adapt controls to desktop, tablet and phone',async({page})=>{
 await guest(page);await page.route('**/api/tutor/status',route=>route.fulfill({json:{available:true,session:'synthetic'}}));await seedSyntheticProfile(page);
 await page.goto('/#/settings?section=ai');
 const cards=page.locator('#ai-settings [role="radio"]');
 for(const width of [1280,820,390]){
  await page.setViewportSize({width,height:900});await expect(cards).toHaveCount(3);
  const boxes=await cards.evaluateAll(elements=>elements.map(element=>{const {x,y,height}=element.getBoundingClientRect();return{x,y,width:(element as HTMLElement).offsetWidth,height};}));
  expect(boxes.every(box=>box.width>0&&box.height>0)).toBe(true);
  expect(Math.max(...boxes.map(box=>box.width))-Math.min(...boxes.map(box=>box.width))).toBeLessThan(3);
  if(width>960)expect(Math.max(...boxes.map(box=>box.y))-Math.min(...boxes.map(box=>box.y))).toBeLessThan(2);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
 await page.getByRole('radio',{name:/На этом устройстве/}).click();
 await expect(page.getByRole('combobox',{name:'Производитель'})).toBeVisible();await expect(page.getByRole('combobox',{name:'Модель'})).toBeVisible();
 await page.getByRole('radio',{name:/На сервере/}).click();
 await expect(page.getByRole('combobox',{name:'Производитель'})).toBeVisible();await expect(page.getByRole('combobox',{name:'Модель'})).toBeVisible();
 await page.getByRole('radio',{name:/На сервере/}).click();
 const connect=page.getByRole('button',{name:'Подключить',exact:true});await expect(connect).toBeEnabled();await connect.click();
 await expect(page.getByRole('button',{name:'Подключено',exact:true})).toBeVisible();
 await expect.poll(async()=>(await readStoredProfile(page)).aiSetup?.api?.provider).toBe('cloudflare');
 await page.getByRole('radio',{name:/На этом устройстве/}).click();
 await expect(page.getByRole('button',{name:'Подключить',exact:true})).toBeVisible();
 await page.getByRole('radio',{name:/Через API/}).click();
 await expect(page.getByRole('combobox',{name:'Провайдер'})).toBeVisible();await expect(page.getByLabel('API-ключ',{exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Подключить',exact:true})).toBeDisabled();
});

test('language search offers the same continue action for a custom language without the manual AI form',async({page})=>{
 await guest(page);await page.route('**/api/tutor/status',route=>route.fulfill({json:{available:false,session:null}}));await seedSyntheticProfile(page);await page.goto('/');
 await page.getByPlaceholder('Название любого языка программирования').fill('Zig');
 const matches=page.locator('.language-search-results');
 await expect(matches).toContainText('Zig');await matches.getByRole('button',{name:'Продолжить обучение',exact:true}).click();
 await expect(page.locator('#ai-settings')).toBeVisible();
await expect(page).not.toHaveURL(/#\/studio/);
});

test('reset intent prevents a queued generation from starting after its lock becomes available',async({page})=>{
 await guest(page);await page.route('**/api/tutor/status',route=>route.fulfill({json:{available:true,session:'synthetic',providerKind:'local'}}));let posted=0;
 await page.route('**/api/tutor/jobs/**',route=>{if(route.request().method()==='POST')posted++;return route.fulfill({status:503,json:{error:'Unexpected generation'}});});
 await seedSyntheticProfile(page);await page.goto('/');const button=page.locator('.interest-home-card').getByRole('button',{name:'Продолжить обучение',exact:true});await expect(button).toBeEnabled();
 await page.evaluate(()=>new Promise<void>(resolve=>{
  void navigator.locks.request('codepath-generation-registry',async()=>{resolve();await new Promise<void>(release=>{(window as unknown as {releaseGeneration:()=>void}).releaseGeneration=release;});});
 }));
 await button.click();
 await expect.poll(()=>page.evaluate(async()=>Boolean((await navigator.locks.query()).pending?.some(lock=>lock.name==='codepath-generation-registry')))).toBe(true);
 await page.evaluate(async()=>{const {setResetPending}=await import('/src/accounts/reset-session.ts');setResetPending(true);(window as unknown as {releaseGeneration:()=>void}).releaseGeneration();});
 await expect(button).toBeEnabled();expect(posted).toBe(0);
});

test('a saved custom topic remains a topic instead of becoming a programming language',async({page})=>{
 await guest(page);await page.route('**/api/tutor/status',route=>route.fulfill({json:{available:true,session:'synthetic',providerKind:'local'}}));let subject:unknown;
 await page.route('**/api/tutor/jobs/**',route=>{
  if(route.request().method()==='POST')subject=route.request().postDataJSON().learningRequest.subject;
  return route.fulfill({json:{id:new URL(route.request().url()).pathname.split('/').at(-1),state:'failed',error:'Controlled request ends here',createdAt:Date.now(),expiresAt:Date.now()+60000}});
 });

 await seedSyntheticProfile(page);await page.evaluate(async()=>{const {loadProfile,saveProfile}=await import('/src/storage/database.ts');const profile=(await loadProfile())!;profile.learningPreferences!.interests=[{kind:'custom',id:'design',subjectKind:'topic',title:'Цветоведение'}];await saveProfile(profile);});
 await page.goto('/');await page.reload();await page.locator('.interest-home-card').getByRole('button',{name:'Продолжить обучение',exact:true}).click();
 await expect.poll(()=>subject).toEqual({kind:'topic',key:'custom:design',title:'Цветоведение'});
});

test('explicit no-AI mode opens the prepared course without starting any model request',async({page})=>{
 test.setTimeout(90000);
 await guest(page);let inference=0;
 await page.route('**/api/tutor**',route=>{if(route.request().method()==='POST')inference++;return route.fulfill({json:{available:false,session:null}});});
 await seedSyntheticProfile(page);await page.evaluate(async()=>{const {loadProfile,saveProfile}=await import('/src/storage/database.ts');const profile=(await loadProfile())!;profile.aiSetup={mode:'none',modelId:'qwen3-4b-q4km'};await saveProfile(profile);});
 await page.goto('/');await page.reload();await expect(page.getByText('Готовый курс',{exact:true})).toBeVisible();
 await page.locator('.interest-home-card').getByRole('button',{name:'Продолжить обучение',exact:true}).click();
 await expect(page).toHaveURL(/#\/prepared\/python-foundations-v1\/greetings/);expect(inference).toBe(0);
 await expect(page.getByRole('heading',{name:'Подготовка занятия',exact:true})).toHaveCount(0);
 await page.getByRole('radio').nth(0).check();
 await page.getByRole('button',{name:'Проверить ответ',exact:true}).click();
 await expect(page.locator('.test-success')).toBeVisible();expect(inference).toBe(0);
});

import {test,expect,type Page} from '@playwright/test';
import {seedSyntheticProfile} from './controls-helpers';
import {mockAiSetup} from './onboarding-helpers';
async function writePython(page:Page,source:string){
 const editor=page.getByRole('textbox',{name:'Редактор python',exact:true});await editor.focus();await editor.press('ControlOrMeta+A');
 await editor.evaluate((element,text)=>{const clipboard=new DataTransfer();clipboard.setData('text/plain',text);element.dispatchEvent(new ClipboardEvent('paste',{clipboardData:clipboard,bubbles:true,cancelable:true}));},source);
 await expect(page.getByRole('status').filter({hasText:'Все изменения сохранены'})).toBeVisible();
}
async function setup(page:Page){
 await page.context().route('**/api/accounts/**',route=>route.fulfill({json:new URL(route.request().url()).pathname.endsWith('/config')?{configured:false}:{user:null,csrf:null}}));
 await mockAiSetup(page);await seedSyntheticProfile(page);
 await page.evaluate(async()=>{const {loadProfile,saveProfile}=await import('/src/storage/database.ts');const profile=(await loadProfile())!;profile.aiSetup={mode:'none',modelId:'qwen3-4b-q4km'};await saveProfile(profile);});
 await page.goto('/');await page.reload();
 let inference=0;
 await page.route('**/api/tutor**',async route=>{
  if(new URL(route.request().url()).pathname.startsWith('/api/tutor/executions')){
   const response=await route.fetch({url:'http://127.0.0.1:8787'+new URL(route.request().url()).pathname,headers:{...route.request().headers(),origin:'http://127.0.0.1:5173'}});return route.fulfill({response});
  }
  if(route.request().method()==='POST')inference++;
  return route.fallback();
 });
 return ()=>inference;
}
test('prepared first lesson completes all five forms with actual code execution, retains history and resumes without AI',async({page})=>{
 test.setTimeout(120000);const inference=await setup(page);await page.goto('/');await page.reload();
 await page.locator('.interest-home-card').getByRole('button',{name:'Продолжить обучение',exact:true}).click();
 await expect(page).toHaveURL(/#\/prepared\/python-foundations-v1\/greetings$/);
 await expect(page.getByRole('heading',{name:'Текст и строки',exact:true})).toBeVisible();
 await expect(page.locator('.learning-source-label')).toHaveText('Готовый курс');
 const about=page.locator('.learning-extra-options').filter({hasText:'Готовый курс без генерации ИИ'});
 await about.locator(':scope > summary').click();
 await expect(page.getByText('Готовый курс без генерации ИИ, код проверяется настоящим запуском')).toBeVisible();
 await about.locator(':scope > summary').click();
 await expect(page.getByText(/Вопрос и ключ предложены ИИ|ключом модели/)).toHaveCount(0);
 await page.getByRole('radio').nth(0).check();await page.getByRole('button',{name:'Проверить ответ',exact:true}).click();await page.getByRole('button',{name:'Следующее задание',exact:true}).click();
 await page.getByRole('checkbox').nth(0).check();await page.getByRole('checkbox').nth(1).check();await page.getByRole('button',{name:'Проверить ответ',exact:true}).click();await page.getByRole('button',{name:'Следующее задание',exact:true}).click();
 await page.getByRole('radio').nth(1).check();await page.getByRole('button',{name:'Проверить ответ',exact:true}).click();await page.getByRole('button',{name:'Следующее задание',exact:true}).click();
 await writePython(page,'print("Название")\nprint("Автор")');await page.getByRole('button',{name:'Проверить запуском',exact:true}).click();await expect(page.locator('.test-success')).toBeVisible();await page.getByRole('button',{name:'Следующее задание',exact:true}).click();
 await writePython(page,'print("Читаю")\nprint("Каждый день")');await page.getByRole('button',{name:'Проверить запуском',exact:true}).click();await expect(page.locator('.test-success')).toBeVisible();
 const profile=await page.evaluate(async()=> (await import('/src/storage/database.ts')).loadProfile());
 expect(profile!.completed['python-first-program']).toBeTruthy();expect(profile!.dynamicLearning!.programs['prepared-python-foundations-v1'].progress.greetings.activities!.completedAt).toBeTruthy();
 expect(inference()).toBe(0);await page.goto('/');await page.reload();await page.locator('.interest-home-card').getByRole('button',{name:'Продолжить обучение',exact:true}).click();await expect(page).toHaveURL(/\/arithmetic$/);expect(inference()).toBe(0);
 await page.evaluate(async()=>{const {loadProfile,saveProfile}=await import('/src/storage/database.ts');const profile=(await loadProfile())!;profile.aiSetup={mode:'local',modelId:'qwen3-4b-q4km'};await saveProfile(profile);});
 await page.route('**/api/tutor/status',route=>route.fulfill({json:{available:true,session:'synthetic',providerKind:'local'}}));let note='';
 await page.route('**/api/tutor/jobs/**',route=>{if(route.request().method()==='POST')note=route.request().postDataJSON().revisionNote;return route.fulfill({json:{id:new URL(route.request().url()).pathname.split('/').at(-1),state:'failed',error:'Synthetic request ends here',createdAt:Date.now(),expiresAt:Date.now()+60000}});});
 await page.goto('/');await page.reload();await page.locator('.interest-home-card').getByRole('button',{name:'Продолжить обучение',exact:true}).click();await expect.poll(()=>note).not.toBe('');
 expect(JSON.parse(note).preparedTopics).toContainEqual({title:'Текст и строки',passed:2,independent:2});expect(note).not.toContain('print(');expect(note).not.toContain('Каждый день');
});
test('prepared overview retains ten lessons across reload, language and theme changes',async({page})=>{
 const inference=await setup(page);await page.goto('/#/prepared/python-foundations-v1');await expect(page.locator('.prepared-course-overview li')).toHaveCount(10);
 for(const theme of ['dark','light'] as const){
  await page.evaluate(async theme=>{const {loadProfile,saveProfile}=await import('/src/storage/database.ts');const profile=(await loadProfile())!;profile.settings={...profile.settings,theme,interfaceLanguage:'en'};await saveProfile(profile);},theme);
  await page.reload();await expect(page.getByRole('heading',{name:'Python from your first programs',exact:true})).toBeVisible();await expect(page.locator('.prepared-course-overview li')).toHaveCount(10);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
 await page.getByRole('link',{name:'Text and lines',exact:true}).click();await expect(page.getByRole('heading',{name:'Text and lines',exact:true})).toBeVisible();await expect(page.getByText('Single answer',{exact:false})).toBeVisible();expect(inference()).toBe(0);
});
test('switching back to AI creates an AI request instead of silently reusing prepared material',async({page})=>{
 await setup(page);await page.goto('/#/prepared/python-foundations-v1');await expect(page.locator('.prepared-course-overview li')).toHaveCount(10);
 await page.evaluate(async()=>{const {loadProfile,saveProfile}=await import('/src/storage/database.ts');const profile=(await loadProfile())!;profile.aiSetup={mode:'local',modelId:'qwen3-4b-q4km'};await saveProfile(profile);});
 await page.route('**/api/tutor/status',route=>route.fulfill({json:{available:true,session:'synthetic',providerKind:'local'}}));let requests=0;
 await page.route('**/api/tutor/jobs/**',route=>{if(route.request().method()==='POST')requests++;return route.fulfill({json:{id:new URL(route.request().url()).pathname.split('/').at(-1),state:'failed',error:'Synthetic request ends here',createdAt:Date.now(),expiresAt:Date.now()+60000}});});
 await page.goto('/');await page.reload();await page.locator('.interest-home-card').getByRole('button',{name:'Продолжить обучение',exact:true}).click();await expect.poll(()=>requests).toBe(1);await expect(page).not.toHaveURL(/#\/prepared\//);
});
test('all fifty prepared exercises complete through the UI with real execution and reopen as a finished course',async({page})=>{
 test.setTimeout(600000);const inference=await setup(page);await page.goto('/#/prepared/python-foundations-v1');await expect(page.locator('.prepared-course-overview li')).toHaveCount(10);
 const lessons=await page.evaluate(async()=> (await import('/src/content/prepared/python-foundations.mjs')).lessons);
 for(const sample of lessons){
  await page.goto('/#/prepared/python-foundations-v1/'+sample.nodeId);await expect(page.getByRole('heading',{name:sample.lesson.title,exact:true})).toBeVisible();
  for(const [index,activity]of sample.lesson.practice.activitySet.items.entries()){
   if(activity.kind==='write-code'||activity.kind==='repair-code'){
    const check=sample.lesson.practice.verification.checks.find(item=>item.activityId===activity.id)!;await writePython(page,check.reference);
    const sent=page.waitForRequest(request=>request.method()==='POST'&&new URL(request.url()).pathname==='/api/tutor/executions');await page.getByRole('button',{name:'Проверить запуском',exact:true}).click();const submitted=(await sent).postDataJSON().files['main.py'];expect(submitted.replaceAll('\r\n','\n')).toBe(check.reference);if(activity.kind==='write-code')expect(submitted).not.toContain('\r\n');
   }else{
    for(const answer of activity.answers)await page.getByRole(activity.kind==='multiple-choice'?'checkbox':'radio').nth(answer).check();
    await page.getByRole('button',{name:'Проверить ответ',exact:true}).click();
   }
   await expect(page.locator('.test-success')).toBeVisible();if(index<4)await page.getByRole('button',{name:'Следующее задание',exact:true}).click();
  }
 }
 await page.goto('/');await page.reload();await page.locator('.interest-home-card').getByRole('button',{name:'Продолжить обучение',exact:true}).click();await expect(page).toHaveURL(/#\/prepared\/python-foundations-v1$/);await expect(page.locator('.prepared-course-overview li')).toHaveCount(10);
 const profile=await page.evaluate(async()=> (await import('/src/storage/database.ts')).loadProfile());expect(Object.values(profile!.dynamicLearning!.programs['prepared-python-foundations-v1'].progress).filter(item=>item.activities?.completedAt)).toHaveLength(10);expect(inference()).toBe(0);
});

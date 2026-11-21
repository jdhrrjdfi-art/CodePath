import {test,expect} from '@playwright/test';
import {seedSyntheticProfile} from './controls-helpers';
import {executionLanguages} from '../src/content/execution-contract.mjs';

test('sandbox lists all twenty languages, normalizes known names and saves a custom-language draft without another runtime',async({page})=>{
 await seedSyntheticProfile(page);
 await page.route('**/api/tutor/executions',route=>route.fulfill({json:{session:'synthetic-session',languages:executionLanguages.map(item=>({...item,available:true}))}}));
 await page.goto('/#/playground');
 await expect(page.locator('.playground-choices > a')).toHaveCount(20);
 await expect(page.getByText('Свой интерфейс, визуализации и мини-приложения',{exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'Добавить язык',exact:true}).click();await page.getByRole('searchbox').fill('C++');
 await expect(page.locator('.sandbox-language-search a')).toHaveAttribute('href','#/playground/cpp');
 await page.getByRole('searchbox').fill('Zig');await page.locator('.sandbox-language-search a').click();
 await expect(page.getByRole('heading',{name:'Zig',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Запустить',exact:true})).toBeDisabled();
 const editor=page.getByRole('textbox',{name:'Редактор plaintext',exact:true});await page.locator('.monaco-editor').click();await editor.focus();await page.keyboard.insertText('const number = 7;');
 await expect.poll(()=>page.evaluate(async()=>{const {loadSourceDraft}=await import('/src/storage/database.ts');return (await loadSourceDraft('custom:zig','playground'))?.source;})).toBe('const number = 7;');
 await page.reload();await expect(page.locator('.monaco-editor')).toContainText('const number = 7;');
 await expect(page.locator('.workspace-heading')).not.toContainText('Python');
});

test('JavaScript scratchpad uses the shared execution API and preserves an earlier web draft',async({page})=>{
 await seedSyntheticProfile(page);await page.evaluate(async()=>{const {saveDraft}=await import('/src/storage/database.ts');await saveDraft('playground:javascript',{html:'<main>old</main>',css:'main{}',javascript:'console.log(2);'});});
 const id='11111111-1111-4111-8111-111111111111';let payload:any;
 await page.route('**/api/tutor/executions',async route=>{if(route.request().method()==='GET')return route.fulfill({json:{session:'synthetic-session',languages:executionLanguages.map(item=>({...item,available:true}))}});payload=route.request().postDataJSON();return route.fulfill({status:202,json:{id,receipt:'a'.repeat(72)}});});
 await page.route('**/api/tutor/executions/'+id,route=>route.fulfill({json:{state:'completed',result:{status:'success',stdout:'2\n',stderr:'',exitCode:0}}}));
 await page.goto('/#/playground/javascript');await expect(page.locator('.monaco-editor')).toContainText('console.log(2)');
 await page.getByRole('button',{name:'Запустить',exact:true}).click();await expect(page.getByRole('log',{name:'Вывод программы',exact:true})).toContainText('2');
 expect(payload.language).toBe('javascript');expect(payload.files['main.js']).toBe('console.log(2);');
 expect(await page.evaluate(async()=>{const {loadDraft}=await import('/src/storage/database.ts');return (await loadDraft('playground:javascript'))?.html;})).toBe('<main>old</main>');
});
import {tenLessonCurriculum,learningRequest} from './dynamic-fixtures.mjs';
for(const theme of ['dark','light'] as const)test('home moves courses, caches three model recommendations and keeps tools in sandbox '+theme,async({page})=>{
 await seedSyntheticProfile(page);let requests=0;
 await page.route('**/api/tutor/status',route=>route.fulfill({json:{available:true,session:'controlled',providerKind:'local',engine:'embedded',state:'model-visible'}}));
 await page.route('**/api/tutor',route=>{const body=route.request().postDataJSON();expect(body.intent).toBe('home-advice');requests++;return route.fulfill({json:{source:'external-model',providerKind:'local',advice:body.adviceRequest.candidates.slice(0,3).map((item:any)=>({id:item.id,reason:'Продолжи с сохранённого занятия'}))}});});
 await page.evaluate(async({theme,tenLessonCurriculum,learningRequest})=>{
  const {loadProfile,saveProfile}=await import('/src/storage/database.ts');const {applyDynamic}=await import('/src/learning/dynamic.ts');let p=(await loadProfile())!;
  p.aiSetup={mode:'local',modelId:'qwen3-4b-q4km'};p.settings.theme=theme;p.learningPreferences!.interests=[{kind:'language',languageId:'python'},{kind:'language',languageId:'javascript'},{kind:'language',languageId:'rust'}];
  const at='2026-11-06T00:00:00Z';
  for(const [id,subject]of [['python-home',{kind:'language',key:'python',title:'Python'}],['topic-home',{kind:'topic',key:'computer-science',title:'Основы информатики'}]] as const){
   p=applyDynamic(p,{kind:'propose',program:{id,createdAt:at,providerKind:'local',request:{...learningRequest,subject},proposal:tenLessonCurriculum,materials:{},progress:{}}},at,'propose-'+id);
   p=applyDynamic(p,{kind:'accept',programId:id,curriculum:tenLessonCurriculum},at,'accept-'+id);p.dynamicLearning!.programs[id].guide={version:1,enabled:false,currentNodeId:'rectangle-area',requested:[],decisions:[]};
  }
  await saveProfile(p);
 },{theme,tenLessonCurriculum,learningRequest});
 await page.goto('/#/');await page.reload();
 await expect(page.getByRole('heading',{name:'Python',exact:true})).toHaveCount(1);
 await expect(page.getByRole('heading',{name:'Основы информатики',exact:true}).first()).toBeVisible();
 await expect(page.locator('.home-advice-card')).toHaveCount(0);expect(requests).toBe(0);
 await page.getByRole('button',{name:'Подобрать с ИИ'}).click();
 await expect(page.locator('.home-advice-card')).toHaveCount(3);expect(requests).toBe(1);
 await page.reload();await expect(page.locator('.home-advice-card')).toHaveCount(3);expect(requests).toBe(1);
 await page.setViewportSize({width:360,height:800});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:test.info().outputPath('home.png'),fullPage:true});
 await page.goto('/#/learn');await expect(page.getByRole('region',{name:'Учебная программа',exact:true}).locator('ol li')).toHaveCount(10);await expect(page.getByRole('link',{name:'Открыть мастерскую',exact:true})).toHaveCount(0);await expect(page.locator('.dynamic-library')).toHaveCount(0);
 await page.goto('/#/playground');await expect(page.getByRole('link',{name:'Мастерская учебных экранов',exact:true})).toBeVisible();
});
test('custom projects keep files and language identity; import is one file button and repeat selection never overwrites',async({page})=>{
 await seedSyntheticProfile(page);await page.goto('/#/playground/projects?language=Zig');
 await expect(page.getByRole('textbox',{name:'Название языка программирования',exact:true})).toHaveValue('Zig');
 await page.getByRole('button',{name:'Создать проект',exact:true}).click();
 await expect(page.getByRole('button',{name:'Запустить проект',exact:true})).toBeDisabled();
 const upload=page.getByLabel('Выберите файл',{exact:true});await expect(upload).toHaveClass('sr-only');
 const value={id:'custom-import',name:'Zig sources',language:'custom:zig',languageTitle:'Zig',entry:'src/main.zig',files:{'src/main.zig':'const number = 7;'},folders:['src'],stdin:''};
 const file={name:'zig.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(value))};
 await upload.setInputFiles(file);await expect(page.locator('.project-monaco')).toContainText('const number = 7;');await expect(upload).toHaveValue('');
 await upload.setInputFiles(file);
 await expect.poll(()=>page.evaluate(async()=>{const {loadProjectLibrary}=await import('/src/storage/database.ts');return (await loadProjectLibrary('guest')).projects.length;})).toBe(3);
 await page.reload();const saved=await page.evaluate(async()=>{const {loadProjectLibrary}=await import('/src/storage/database.ts');return loadProjectLibrary('guest');});
 expect(saved.projects.filter(project=>project.name==='Zig sources').map(project=>project.languageTitle)).toEqual(['Zig','Zig']);
 expect(new Set(saved.projects.map(project=>project.id)).size).toBe(3);
 await page.setViewportSize({width:360,height:800});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:test.info().outputPath('custom-project.png'),fullPage:true});
});

test('a selected authored web course stays directly usable in no-AI mode',async({page})=>{
 await seedSyntheticProfile(page);await page.evaluate(async()=>{const {loadProfile,saveProfile}=await import('/src/storage/database.ts');const p=(await loadProfile())!;p.aiSetup={mode:'none',modelId:'qwen3-4b-q4km'};p.learningPreferences!.interests=[{kind:'course',courseId:'web-workshop'}];await saveProfile(p);});
 await page.goto('/#/');await page.reload();await expect(page.locator('.interest-home-card')).toHaveCount(1);
 await page.locator('.interest-home-card').getByRole('button',{name:'Продолжить обучение',exact:true}).click();
 await expect(page).toHaveURL(/#\/learn\//);await expect(page.locator('.lesson-flow,.learning-page')).not.toHaveCount(0);
});

for(const language of ['ru','en'] as const)test('sandbox disclosures, import and account controls keep shared styling and keyboard access '+language,async({page})=>{
 await seedSyntheticProfile(page);await page.evaluate(async language=>{const {loadProfile,saveProfile}=await import('/src/storage/database.ts');const p=(await loadProfile())!;p.aiSetup={mode:'none'};p.settings.interfaceLanguage=language;await saveProfile(p);},language);
 await page.goto('/#/playground/projects');await page.reload();
 const upload=page.getByLabel(language==='ru'?'Выберите файл':'Choose file',{exact:true});await expect(upload).toHaveClass('sr-only');
 const mail=page.locator('.account-provider-icon').first();await expect(mail).toBeVisible();
 await mail.hover();await expect.poll(()=>mail.evaluate(element=>getComputedStyle(element).translate)).toBe('0px -2px');
 await page.emulateMedia({reducedMotion:'reduce'});await expect.poll(()=>mail.evaluate(element=>getComputedStyle(element).translate)).toBe('none');
 await page.goto('/#/playground/javascript');const summary=page.locator('summary').first();await expect(summary).toBeVisible();
 await summary.focus();await expect(summary).toBeFocused();await summary.press('Enter');await expect(summary.locator('..')).toHaveAttribute('open','');
 expect(await summary.evaluate(element=>getComputedStyle(element).padding)).toBe('12px 16px');
 expect(await summary.evaluate(element=>getComputedStyle(element,'::before').transitionDuration)).toBe('0s');
 await summary.press('Space');await expect(summary.locator('..')).not.toHaveAttribute('open','');
 await page.setViewportSize({width:360,height:800});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:test.info().outputPath('controls-'+language+'.png'),fullPage:true});
});

test('a supplemental subject can be chosen and removed without deleting its earlier study history',async({page})=>{
 await seedSyntheticProfile(page);const history=await page.evaluate(async()=>{const {loadProfile}=await import('/src/storage/database.ts');const p=(await loadProfile())!;return {completed:p.completed,attempts:p.attempts};});
 await page.goto('/#/settings');await page.getByRole('button',{name:'Изменить предпочтения',exact:true}).click();await page.locator('.preferences-step').filter({hasText:'Языки'}).click();
 await page.getByRole('checkbox',{name:'Основы информатики',exact:true}).check();await page.getByRole('button',{name:'Сохранить предпочтения',exact:true}).click();
 await page.goto('/');await page.reload();await expect(page.getByRole('article',{name:'Направление Основы информатики',exact:true})).toBeVisible();
 await page.goto('/#/settings');await page.getByRole('button',{name:'Изменить предпочтения',exact:true}).click();await page.locator('.preferences-step').filter({hasText:'Языки'}).click();await page.getByRole('button',{name:'Убрать Основы информатики',exact:true}).click();await page.getByRole('button',{name:'Сохранить предпочтения',exact:true}).click();
 await page.goto('/');await page.reload();await expect(page.getByRole('article',{name:'Направление Основы информатики',exact:true})).toHaveCount(0);
 expect(await page.evaluate(async()=>{const {loadProfile}=await import('/src/storage/database.ts');const p=(await loadProfile())!;return {completed:p.completed,attempts:p.attempts};})).toEqual(history);
});

test('language search keeps the field still while results change in both entry points', async ({ page }) => {
  await seedSyntheticProfile(page);
  await page.setViewportSize({ width: 360, height: 750 });
  const size = async (field: import('@playwright/test').Locator) => field.evaluate(element => {
    const rect = element.getBoundingClientRect();
    return [rect.x, rect.y, rect.width, rect.height].map(Math.round);
  });
  for (const route of ['/#/learn', '/#/playground']) {
    await page.goto(route);
    if (route.endsWith('playground')) await page.getByRole('button', { name: 'Добавить язык' }).click();
    const field = page.getByRole('searchbox');
    await field.focus();
    const before = await size(field);
    await field.pressSequentially('Python');
    await expect(field).toBeFocused();
    await expect(field).toHaveValue('Python');
    expect(await size(field)).toEqual(before);
    await expect(page.locator('.typing-insert-overlay')).toHaveCount(0);
    await field.fill('');
    expect(await size(field)).toEqual(before);
  }
});

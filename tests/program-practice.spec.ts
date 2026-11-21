import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import type { ProgramProposal, ProgramStep } from '../src/domain/program';
import { configureLanguageHome, readStoredProfile } from './onboarding-helpers';
import { writePython, readRecords } from './controls-helpers';
test.beforeEach(async({page})=>{await page.route('**/api/accounts/config',route=>route.fulfill({json:{configured:false}}));});
const step=(skillId:string,changes:Partial<ProgramStep>={}):ProgramStep=>({skillId,action:'practice',difficulty:'intro',practiceCount:2,reason:'Контролируемый сценарий программы, не живая модель',evidenceIds:[],...changes});
const plan=(steps:ProgramStep[]):ProgramProposal=>({summary:'Контролируемый ответ программы для browser-контракта',explanationStyle:'examples',targetSkillId:null,steps});
async function choosePython(page:Page) {
  await configureLanguageHome(page,'Python',true);
  // Legacy prepared-variant history remains accessible without a chosen learning mode.
  await page.evaluate(async()=>{const {loadProfile,saveProfile}=await import('/src/storage/database.ts');const p=await loadProfile();delete p.aiSetup;await saveProfile(p);});await page.reload();
  await expect(page.getByRole('heading',{name:'Python',level:1,exact:true})).toBeVisible();
}
async function acceptPlan(page:Page,proposal:ProgramProposal) {
  const requests:Record<string,any>[]=[];
  await page.route('**/api/tutor/status',route=>route.fulfill({json:{available:true,session:'synthetic-program-practice',providerKind:'local'}}));
  await page.route('**/api/tutor',route=>{requests.push(route.request().postDataJSON());return route.fulfill({json:{source:'external-model',providerKind:'local',proposal}});});
  await page.goto('/#/program/python');
  const consent=page.getByRole('checkbox',{name:/Разрешаю ИИ-обработку/});if(!await consent.isChecked())await consent.check();
  await page.getByRole('button',{name:/^Запросить (программу у ИИ|пересмотр)$/}).click();
  await page.getByRole('button',{name:'Принять программу',exact:true}).click();
  await expect(page.getByRole('region',{name:'Принятая программа',exact:true})).toBeVisible();
  const revision=(await readStoredProfile(page)).languageLearning!.python.program!.activeId!;
  return {revision,requests};
}
async function prepared(page:Page) {
  await page.getByRole('button',{name:/^(Другое задание|Подготовить первое задание)$/}).click();
  const dialog=page.getByRole('dialog',{name:'Другое задание',exact:true});
  await dialog.getByRole('button',{name:'Открыть подготовленный вариант',exact:true}).click();
  await expect(dialog).not.toBeVisible({timeout:45000});
  await expect(page.getByRole('textbox',{name:'Редактор python',exact:true})).toBeVisible();
  const guide=page.getByRole('button',{name:'Пропустить',exact:true});if(await guide.isVisible()) {
    await guide.click();
    await expect(page.getByRole('complementary',{name:'Знакомство с редактором',exact:true})).toHaveCount(0);
    await expect.poll(async()=>(await readStoredProfile(page)).languageLearning?.python?.program?.editorGuide?.status).toBe('skipped');
  }
  const profile=await readStoredProfile(page), state=profile.languageLearning!.python.program!;
  const current=Object.values(state.practiceByRevision![state.activeId!]).at(-1)!.activeVariantId!;
  return profile.exerciseVariants!.items[current];
}
test('an accepted series really requires its count, opens preparation without inventing completions and preserves branches, old versions and ordinary code',async({page})=>{
  test.setTimeout(180000);await choosePython(page);
  const {revision,requests}=await acceptPlan(page,plan([step('python.print',{action:'learn'}),step('python.variables'),step('python.arithmetic')]));
  const base='/#/program/python/'+revision;
  await page.goto(base+'/1/practice');await expect(page.getByRole('heading',{name:'Сначала подготовка',exact:true})).toBeVisible();
  await page.goto(base+'/0/practice');
  for(let index=0;index<3;index++)await page.getByRole('button',{name:'Далее',exact:true}).click();
  await page.getByRole('button',{name:'Проверить понимание',exact:true}).click();
  await page.getByRole('radio',{name:'Привет! в первой строке, 5 во второй',exact:true}).check();await page.getByRole('button',{name:'Ответить',exact:true}).click();
  await page.getByRole('button',{name:'Перейти к практике',exact:true}).click();await expect(page).toHaveURL(new RegExp(revision+'/0/practice$'));
  const first=await prepared(page);expect(first.preflight!.cases).toHaveLength(3);expect((await readStoredProfile(page)).attempts).toEqual([]);
  await writePython(page,first.exercise.example);await page.getByRole('button',{name:'Проверить',exact:true}).click();await expect(page.locator('.test-success')).toBeVisible();
  await expect(page.getByRole('progressbar',{name:'Прогресс шага программы',exact:true})).toHaveAttribute('aria-valuenow','50');
  const second=await prepared(page);expect(second.id).not.toBe(first.id);
  await writePython(page,second.exercise.example);await page.getByRole('button',{name:'Проверить',exact:true}).click();await expect(page.locator('.test-success')).toBeVisible();
  await expect(page.getByRole('progressbar',{name:'Прогресс шага программы',exact:true})).toHaveAttribute('aria-valuenow','100');
  expect((await readStoredProfile(page)).completed).toEqual({});
  await page.goto(base+'/1/practice');const variable=await prepared(page);await writePython(page,'city = "Неоконченное решение"');
  await page.goto(base+'/2/practice');const calculation=await prepared(page);await writePython(page,'print(7 + 5)');
  await page.goto(base+'/1/practice');await expect(page.locator('.monaco-editor')).toContainText('Неоконченное решение');
  await page.reload();await expect(page.locator('.monaco-editor')).toContainText('Неоконченное решение');
  expect((await readStoredProfile(page)).exerciseVariants!.activeByLesson).toEqual({});
  await page.goto('/#/learn/python-first-program/practice');await writePython(page,'print("Обычный урок отдельно")');
  await page.goto(base+'/0/practice');await page.getByRole('combobox',{name:'Мои варианты',exact:true}).selectOption(first.id);await expect(page.locator('.monaco-editor')).toContainText(first.spec.parameters.text!);
  await page.goto('/#/knowledge');await expect(page.getByRole('heading',{name:'Мои знания',exact:true})).toBeVisible();
  const savedProgress=await page.evaluate(async revisionId=>{const {loadProfile}=await import('/src/storage/database.ts');const {programStepProgress}=await import('/src/learning/program-practice.ts');return programStepProgress((await loadProfile())!,{languageId:'python',revisionId,stepIndex:0});},revision);
  expect(savedProgress).toMatchObject({completed:2,total:2,independent:2});
  expect(requests).toHaveLength(1);
  await acceptPlan(page,plan([step('python.print',{practiceCount:1,difficulty:'basic'})]));
  await page.getByText(/История версий программы/).click();
  await expect(page.getByRole('button',{name:'Изучить шаг',exact:true})).toBeVisible();await page.getByRole('button',{name:'Изучить шаг',exact:true}).click();
  await expect(page.locator('.monaco-editor')).toContainText(first.spec.parameters.text!);
  const records=await readRecords(page);expect(Object.keys(records.drafts).filter(key=>key.includes('variant-v1'))).toHaveLength(4);
  expect((await readStoredProfile(page)).exerciseVariants!.items[variable.id].attempts).toEqual([]);expect((await readStoredProfile(page)).exerciseVariants!.items[calculation.id].attempts).toEqual([]);
});
test('two controlled learners get different real workloads/forms; review does not fake theory and UI guide is not repeated after reload',async({page,browser})=>{
  test.setTimeout(120000);
  await choosePython(page);const first=await acceptPlan(page,plan([step('python.print',{practiceCount:3})]));await page.goto('/#/program/python/'+first.revision+'/0/practice');
  const introductory=await prepared(page);expect(introductory.spec.templateId).toBe('print.repair');await expect(page.getByRole('progressbar',{name:'Прогресс шага программы',exact:true})).toHaveAttribute('aria-valuenow','0');
  const otherContext=await browser.newContext({locale:'ru-RU'}),other=await otherContext.newPage();
  try {
    await choosePython(other);const second=await acceptPlan(other,plan([step('python.print',{action:'review',practiceCount:1,difficulty:'basic'})]));await other.goto('/#/program/python/'+second.revision+'/0/practice');
    const independent=await prepared(other);expect(independent.spec.templateId).toBe('print.two-lines');expect(independent.exercise.starter).toBe('');
    expect((await readStoredProfile(other)).lessonLearning?.['python-first-program']?.understandingPassedAt).toBeUndefined();
    await writePython(other,'print("Моя история")\nprint("Продолжение")');await other.getByRole('button',{name:'Проверить',exact:true}).click();await expect(other.locator('.test-success')).toBeVisible();
    await expect(other.getByRole('progressbar',{name:'Прогресс шага программы',exact:true})).toHaveAttribute('aria-valuenow','100');
    await other.reload();await expect(other.locator('.monaco-editor')).toContainText('Моя история');await expect(other.getByRole('complementary',{name:'Знакомство с редактором',exact:true})).toHaveCount(0);
    expect((await readStoredProfile(page)).attempts).toEqual([]);expect((await readStoredProfile(other)).completed).toEqual({});
  } finally {await otherContext.close();}
});
test('a program refuses a controlled AI form beyond difficulty; consent, offline prepared mode and mobile themes remain real',async({page})=>{
  test.setTimeout(120000);await choosePython(page);const {revision}=await acceptPlan(page,plan([step('python.print')]));await page.goto('/#/program/python/'+revision+'/0/practice');
  await page.route('**/api/tutor',route=>route.fulfill({json:{source:'external-model',providerKind:'local',spec:{skillId:'python.print',templateId:'print.postcard',templateVersion:2,parameters:{text:'Не по сложности',a:null,b:null,c:null,operation:null,situation:'story'}}}}));
  await page.getByRole('button',{name:'Подготовить первое задание',exact:true}).click();const dialog=page.getByRole('dialog',{name:'Другое задание',exact:true});
  await dialog.getByRole('button',{name:'Запросить вариант у ИИ',exact:true}).click();await expect(dialog.getByRole('alert')).toContainText('сложности');expect((await readStoredProfile(page)).exerciseVariants).toBeUndefined();
  await dialog.getByRole('checkbox',{name:/Разрешаю ИИ-обработку/}).uncheck();await expect(dialog.getByRole('button',{name:'Запросить вариант у ИИ',exact:true})).toBeDisabled();
  await dialog.getByRole('button',{name:'Открыть подготовленный вариант',exact:true}).click();await expect(dialog).not.toBeVisible({timeout:45000});
  const skip=page.getByRole('button',{name:'Пропустить',exact:true});if(await skip.isVisible())await skip.click();
  await writePython(page,'print("Мобильный черновик")');
  for(const [width,theme] of [[1440,'dark'],[390,'light']] as const) {
    await page.goto('/#/settings');await page.getByRole('button',{name:theme==='dark'?'Тёмная':'Светлая',exact:true}).click();await page.goto('/#/program/python/'+revision+'/0/practice');
    await page.setViewportSize({width,height:900});await expect(page.locator('.monaco-editor')).toContainText('Мобильный черновик');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    expect((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze()).violations.map(item=>item.id)).toEqual([]);
    await page.screenshot({path:'test-results/program-series-'+width+'-'+theme+'.png',fullPage:true});
  }
  await page.goto('/#/settings');await page.getByRole('button',{name:'Сбросить все данные',exact:true}).click();await page.getByRole('textbox',{name:'Введи СБРОС для подтверждения',exact:true}).fill('СБРОС');await page.getByRole('button',{name:'Подтвердить полный сброс',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Что хочешь освоить?',exact:true})).toBeVisible();const reset=await readRecords(page);expect(reset.drafts).toEqual({});expect(reset.profile).toEqual({__codepath_storage_epoch__:expect.any(String)});
});
test('a valid controlled AI task passes preflight; explicit model hints preserve drafts and do not count as independent work',async({page})=>{
  test.setTimeout(120000);await choosePython(page);const {revision}=await acceptPlan(page,plan([step('python.print',{practiceCount:1})]));await page.goto('/#/program/python/'+revision+'/0/practice');
  const modelCalls:Record<string,unknown>[]=[];
  await page.route('**/api/tutor',route=>{const input=route.request().postDataJSON();modelCalls.push(input);if(input.intent==='help')return route.fulfill({json:{source:'external-model',providerKind:'local',text:'Контролируемая подсказка: сравни сообщение с условием.',recommendations:[]}});return route.fulfill({json:{source:'external-model',providerKind:'local',spec:{skillId:'python.print',templateId:'print.text',templateVersion:1,parameters:{text:'Новая задача в программе',a:null,b:null,c:null,operation:null,situation:'greeting'}}}});});
  await page.getByRole('button',{name:'Подготовить первое задание',exact:true}).click();const dialog=page.getByRole('dialog',{name:'Другое задание',exact:true});
  await dialog.getByRole('button',{name:'Запросить вариант у ИИ',exact:true}).click();await expect(dialog).not.toBeVisible({timeout:45000});
  const skip=page.getByRole('button',{name:'Пропустить',exact:true});if(await skip.isVisible())await skip.click();
  let profile=await readStoredProfile(page);const state=profile.languageLearning!.python.program!,id=state.practiceByRevision![revision]['0'].activeVariantId!;
  expect(profile.exerciseVariants!.items[id]).toMatchObject({origin:'ai',providerKind:'local',program:{languageId:'python',revisionId:revision,stepIndex:0}});
  expect(profile.exerciseVariants!.items[id].preflight!.cases).toHaveLength(3);expect(profile.attempts).toEqual([]);
  expect(modelCalls).toHaveLength(1);expect(modelCalls[0].programStep).toEqual({action:'practice',difficulty:'intro'});expect(modelCalls[0].goal).toBeUndefined();expect(modelCalls[0].exercise).toBeUndefined();
  await expect(page.getByRole('button',{name:/^Помощь:/})).toHaveCount(0);
  await writePython(page,'print("Неверное сообщение")');await page.getByRole('button',{name:'Проверить',exact:true}).click();
  expect(modelCalls).toHaveLength(1);
  await page.getByRole('button',{name:'Да, подскажи',exact:true}).click();
  await expect(page.locator('.tutor-answer')).toContainText('Контролируемая подсказка');
  await expect.poll(async()=>(await readStoredProfile(page)).exerciseVariants!.items[id].help.hintLevel).toBe(1);
  await writePython(page,'print("Новая задача в программе", end="")');await page.getByRole('button',{name:'Проверить',exact:true}).click();
  await expect(page.locator('.test-success')).toBeVisible();
  await expect(page.getByText(/без подсказок решено разных задач: 0/)).toBeVisible();
  profile=await readStoredProfile(page);const passed=profile.exerciseVariants!.items[id].attempts.find(attempt=>attempt.passed)!;
  expect(passed.help.hintLevel).toBe(1);expect(passed.help.solutionViewedAt).toBeUndefined();
  await page.reload();await expect(page.locator('.monaco-editor')).toContainText('Новая задача в программе');
  expect(modelCalls).toHaveLength(2);expect((await readStoredProfile(page)).completed).toEqual({});
});

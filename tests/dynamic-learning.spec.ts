import {openLearningOptions} from './learning-options-helpers';
import { mockGeneration, resumeLegacyMaterial } from './generation-job-mock';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { tenLessonCurriculum as initialCurriculum, material, activityMaterial } from './dynamic-fixtures.mjs';
import { readStoredProfile, configureLanguageHome } from './onboarding-helpers';
import { readRecords } from './controls-helpers';

test.use({ actionTimeout: 15000 });
function conceptualMaterial(){
  const content=activityMaterial(),items=content.activitySet.items.filter(item=>item.options.length);
  const extras=items.slice(0,2).map((item,index)=>({...item,id:item.id+'-review',prompt:'Закрепление '+(index+1)+': '+item.prompt}));
  return {...content,sections:content.sections.map(section=>({...section,example:null})),practice:{kind:'unavailable',reason:'Нет исполнителя WebGL с проверкой этой задачи.'},activitySet:{version:1,items:[...items,...extras]}};
}
test('a new activity request rejects a legacy response without publishing or retrying on reload',async({page})=>{
  await enter(page);await create(page);
  let requests=0;page.on('request',request=>{if(request.method()==='POST'&&request.url().includes('/api/tutor/jobs/'))requests++;});
  await mockGeneration(page,()=>({source:'external-model',providerKind:'local',content:material}));
  await page.getByRole('link',{name:'Продолжить обучение',exact:true}).first().click();
  await page.getByRole('button',{name:'Продолжить обучение',exact:true}).click();
  await expect(page.getByRole('alert').filter({hasText:'Не удалось подготовить занятие'})).toBeVisible();
  expect((await readStoredProfile(page)).dynamicLearning!.materials).toEqual({});
  expect(requests).toBe(1);await page.reload();
  await expect(page.getByRole('button',{name:'Продолжить обучение',exact:true})).toBeEnabled();
  expect(requests).toBe(1);
});

async function writePython(page: Page, source: string) {
  const editor = page.getByRole('textbox', { name: 'Редактор python', exact: true });
  await editor.focus(); await editor.press('ControlOrMeta+A');
  await editor.evaluate((element, text) => {
    const clipboardData = new DataTransfer(); clipboardData.setData('text/plain', text);
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
  }, source);
  await expect.poll(async () => {
    const records = await readRecords(page);
    return Object.values(records.drafts).some((draft: any) => draft?.source === source);
  }).toBe(true);
}

async function enter(page: Page, available = true) {
  const calls: Record<string, any>[] = [];
  await page.route('**/api/tutor/status', route => route.fulfill({ json: { available, session: available ? 'synthetic-dynamic-session' : null, providerKind: available ? 'local' : null } }));
  await mockGeneration(page, input => { calls.push(input); return { source: 'external-model', providerKind: 'local', content: input.intent === 'curriculum-plan' ? initialCurriculum : material }; });
  await configureLanguageHome(page,'Python',true);
  await page.evaluate(async()=>{const {loadProfile,saveProfile}=await import('/src/storage/database.ts');const profile=await loadProfile();delete profile.aiSetup;await saveProfile(profile);});
  await page.reload();
  await page.goto('/#/studio?language=python');
  return calls;
}
async function create(page: Page) {
  await page.getByRole('combobox', { name: 'Что изучать', exact: true }).selectOption('language:python');
  await page.getByLabel('Зачем тебе это? Необязательно', { exact: true }).fill('Понимать площадь');
  await page.getByRole('checkbox', { name: /Разрешаю ИИ-обработку/ }).check();
  await openLearningOptions(page);
  await page.getByRole('checkbox', { name: 'ИИ ведёт обучение: готовит уроки и закрепление автоматически', exact: true }).uncheck();
    await page.getByRole('button', { name: 'Продолжить обучение', exact: true }).click();
  const pending = page.getByRole('region', { name: 'Предложение динамической программы', exact: true });
  await expect(pending).toBeVisible(); await pending.getByLabel('Название программы', { exact: true }).fill('Мой принятый маршрут');
  await page.getByRole('button', { name: 'Принять программу', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Принятая динамическая программа', exact: true })).toBeVisible();
  const profile = await readStoredProfile(page); return Object.values(profile.dynamicLearning!.programs)[0].id;
}
async function prepare(page: Page) {
  // Legacy saved materials keep their original editor/help layout. New generation
  // is covered by adaptive-activities.spec.ts; do not force v0 output into v1 jobs.
  const id=Object.values((await readStoredProfile(page)).dynamicLearning!.programs)[0].id;
  await page.evaluate(async({id,material})=>{
    const {loadProfile,saveProfile}=await import('/src/storage/database.ts');
    const {preflightMaterial}=await import('/src/learning/dynamic-runtime.ts');
    const {applyDynamic}=await import('/src/learning/dynamic.ts');
    const at=new Date().toISOString(),validation=await preflightMaterial(material,true,{signal:AbortSignal.timeout(90000)});
    await saveProfile(applyDynamic((await loadProfile())!,{kind:'material',programId:id,nodeId:'rectangle-area',material:{id:'legacy-fixture',content:material,createdAt:at,providerKind:'local',validation}},at,crypto.randomUUID()));
  },{id,material});
  await page.reload();
  await page.getByRole('link', { name: 'Продолжить обучение', exact: true }).first().click();
  await expect(page.getByRole('article', { name: 'Теория персональной темы', exact: true })).toBeVisible({ timeout: 90000 });
  await page.getByRole('radio', { name: 'Возвращает значение', exact: true }).check();
  await page.getByRole('button', { name: 'Проверить понимание', exact: true }).click();
  await page.getByRole('button', { name: 'К практике', exact: true }).click();
}
test('a restored legacy lesson keeps real preflight/practice, saved revisions, help and drafts', async ({ page }) => {
  test.setTimeout(150000);
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  const calls = await enter(page), id = await create(page); expect(calls).toHaveLength(1);
  expect((await readStoredProfile(page)).dynamicLearning!.programs[id].accepted!.curriculum.title).toBe('Мой принятый маршрут');
  expect((await readStoredProfile(page)).dynamicLearning!.materials).toEqual({});
  await prepare(page); expect(calls).toHaveLength(1); expect(calls[0]).not.toHaveProperty('profile'); expect(calls[0]).not.toHaveProperty('code');
  let state = (await readStoredProfile(page)).dynamicLearning!, lesson = Object.values(state.materials)[0];
  expect(lesson.validation).toMatchObject({ referencePassed: true, negativeRejected: true });
  await writePython(page, 'def solve(width, height):\n    return 12');
  await page.getByRole('button', { name: 'Проверить', exact: true }).click();
  await expect(page.getByText('Функция вернула другое значение', { exact: false })).toBeVisible();
  await writePython(page, 'def solve(width, height):\n    area = height * width\n    return area');
  await page.getByRole('button', { name: 'Проверить', exact: true }).click(); await expect(page.locator('.test-success')).toBeVisible();
  await page.getByRole('button', { name: 'Помощь', exact: true }).click();
  await page.getByRole('button', { name: 'Следующая подсказка', exact: true }).click();
  await page.getByRole('button', { name: 'Показать решение', exact: true }).click();
  await page.getByRole('button', { name: 'Проверить', exact: true }).click(); await expect(page.locator('.test-success')).toBeVisible();
  await expect.poll(async () => (await readStoredProfile(page)).dynamicLearning!.programs[id].progress['rectangle-area'].attempts.length).toBe(3);
  await page.reload(); await expect(page.locator('.monaco-editor')).toContainText('area = height * width'); expect(calls).toHaveLength(1);
  state = (await readStoredProfile(page)).dynamicLearning!;
  expect(state.programs[id].progress['rectangle-area'].attempts.map(attempt => [attempt.check.passed, attempt.assisted])).toEqual([[false, false], [true, false], [true, true]]);
  expect((await readStoredProfile(page)).completed).toEqual({}); expect((await readStoredProfile(page)).attempts).toEqual([]);
  await page.goto('/#/studio/' + id); await page.locator('.simple-program > details').filter({hasText:'Настройки обучения'}).locator(':scope > summary').click(); await page.getByRole('button', { name: 'Предложить изменения с ИИ', exact: true }).click();
  await openLearningOptions(page);
  await page.getByRole('checkbox', { name: 'ИИ ведёт обучение: готовит уроки и закрепление автоматически', exact: true }).uncheck();
    await page.getByRole('button', { name: 'Продолжить обучение', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Предложение динамической программы', exact: true })).toBeVisible();
  expect(calls[1].revisionNote).toBe('');
  await page.getByRole('button', { name: 'Принять программу', exact: true }).click();
  expect(Object.keys((await readStoredProfile(page)).dynamicLearning!.programs)).toHaveLength(2);
  await page.goto('/#/studio/' + id + '/rectangle-area'); await expect(page.locator('.monaco-editor')).toContainText('area = height * width');
  expect(Object.keys((await readRecords(page)).drafts).some(key => key.includes('dynamic:'))).toBe(true);
  await page.goto('/#/knowledge');
  await expect(page.getByRole('heading',{name:'Мои знания',exact:true})).toBeVisible();
  expect((await readStoredProfile(page)).dynamicLearning!.programs[id].progress['rectangle-area'].attempts).toHaveLength(3);
  await page.goto('/#/studio/' + id + '/rectangle-area'); await expect(page.locator('.monaco-editor')).toContainText('return area');
  expect(errors).toEqual([]);
  await page.screenshot({ path: 'test-results/dynamic-desktop.png', fullPage: true, animations: 'disabled' });
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});
test('no model and no consent never generate content; unsupported subjects do not silently become Python', async ({ page }) => {
  const calls = await enter(page, false);
  await page.getByRole('combobox', { name: 'Что изучать', exact: true }).selectOption('topic');
  await page.getByLabel('Тема или специализация', { exact: true }).fill('Освещение в WebGL');
  await page.getByRole('checkbox', { name: /Разрешаю ИИ-обработку/ }).check();
  await openLearningOptions(page);
  await page.getByRole('checkbox', { name: 'ИИ ведёт обучение: готовит уроки и закрепление автоматически', exact: true }).uncheck();
  await expect(page.getByRole('button', { name: 'Продолжить обучение', exact: true })).toBeDisabled(); expect(calls).toEqual([]);
  await page.route('**/api/tutor/status', route => route.fulfill({ json: { available: true, session: 'synthetic-other-topic', providerKind: 'local' } }));
  await page.reload();
  await page.getByRole('combobox', { name: 'Что изучать', exact: true }).selectOption('topic'); await page.getByLabel('Тема или специализация', { exact: true }).fill('Освещение в WebGL');
  await openLearningOptions(page);
  await page.getByRole('checkbox', { name: 'ИИ ведёт обучение: готовит уроки и закрепление автоматически', exact: true }).uncheck();
    await page.getByRole('button', { name: 'Продолжить обучение', exact: true }).click();
  await page.getByRole('button', { name: 'Принять программу', exact: true }).click();
  await mockGeneration(page, () => ({ source: 'external-model', providerKind: 'local', content: conceptualMaterial() }));
  await page.getByRole('link', { name: 'Продолжить обучение', exact: true }).first().click();
  await page.getByRole('button', { name: 'Продолжить обучение', exact: true }).click();
  await expect(page.getByText('Только теория и самопроверка', { exact: true })).toBeVisible(); await expect(page.getByRole('button', { name: 'Запустить', exact: true })).toHaveCount(0);
  const profile = await readStoredProfile(page); expect(Object.values(profile.dynamicLearning!.programs)[0].request.subject.title).toBe('Освещение в WebGL'); expect(profile.learningPreferences!.interests).toEqual([{ kind: 'language', languageId: 'python' }]);
});
test('mobile light: real Python errors and stop, editor/theory navigation, no repeated generation and no overflow', async ({ page }) => {
  test.setTimeout(150000); await page.setViewportSize({ width: 390, height: 844 });
  const calls = await enter(page); const id = await create(page);
  await page.evaluate(async () => { const { loadProfile, saveProfile } = await import('/src/storage/database.ts'); const profile = await loadProfile(); if (profile) { profile.settings.theme = 'light'; await saveProfile(profile); } });
  await page.reload(); await prepare(page);
  await writePython(page, 'def solve(width, height):\n    return ('); await page.getByRole('button', { name: 'Проверить', exact: true }).click();
  await expect(page.getByText('Python не смог завершить проверку', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Вернуться к коду', exact: true }).click();
  await writePython(page, 'while True:\n    pass'); await page.getByRole('button', { name: 'Запустить', exact: true }).click();
  await page.getByRole('button', { name: 'Мой код', exact: true }).click(); await page.getByRole('button', { name: 'Остановить', exact: true }).click();
  await page.getByRole('button', { name: 'Результат', exact: true }).click(); await expect(page.getByRole('alert').filter({ hasText: 'Выполнение остановлено.' })).toBeVisible();
  await page.getByRole('button', { name: 'Вернуться к коду', exact: true }).click(); await writePython(page, 'def solve(width, height):\n    return width * height');
  await page.getByRole('button', { name: 'Проверить', exact: true }).click(); await expect(page.locator('.test-success')).toBeVisible();
  await page.getByRole('button', { name: 'Теория под рукой', exact: true }).click(); await expect(page.getByRole('heading', { name: 'Что такое площадь', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Мой код', exact: true }).click(); await expect(page.locator('.monaco-editor')).toContainText('return width * height');
  await page.reload(); expect(calls).toHaveLength(1); await page.getByRole('button', { name: 'Результат', exact: true }).click(); await expect(page.locator('.test-success')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/dynamic-mobile.png', fullPage: true, animations: 'disabled' }); expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  expect((await readStoredProfile(page)).dynamicLearning!.programs[id].progress['rectangle-area'].attempts.at(-1)!.check.passed).toBe(true);
});

test('restored v1 Python prose disguised as code is rejected even when practice is unavailable', async ({ page }) => {
  await enter(page); const id=await create(page);
  const content = { ...conceptualMaterial(), sections: material.sections.map(section => ({ ...section, example: 'Пример: длина = 5, ширина = 3. Площадь = 15.' })) };
  await mockGeneration(page, () => ({ source: 'external-model', providerKind: 'local', content }));
  await resumeLegacyMaterial(page,id);
  await expect(page.getByRole('alert')).toContainText('Не удалось подготовить занятие',{timeout:60000});
  await page.getByText('Подробности ошибки',{exact:true}).click();
  await expect(page.locator('.generation-details')).toContainText('Python-пример модели не выполнился');
  expect((await readStoredProfile(page)).dynamicLearning!.materials).toEqual({});
  await expect(page.getByRole('article', { name: 'Теория персональной темы', exact: true })).toHaveCount(0);
});

test('bad generated references and revoked consent never publish a lesson or grant progress', async ({ page }) => {
  test.setTimeout(90000);
  await enter(page); const id = await create(page);
  await mockGeneration(page, () => ({ source: 'external-model', providerKind: 'local', content: { ...activityMaterial(), practice: { ...material.practice, reference: 'def solve(width, height):\n    return 12' } } }));
  await resumeLegacyMaterial(page,id);
  await expect(page.getByRole('alert')).toContainText('Не удалось подготовить занятие',{timeout:60000});
  await page.getByText('Подробности ошибки',{exact:true}).click();
  await expect(page.locator('.generation-details')).toContainText('Эталон модели не соответствует формуле');
  expect((await readStoredProfile(page)).dynamicLearning!.materials).toEqual({});
  expect((await readStoredProfile(page)).dynamicLearning!.programs[id].progress).toEqual({});
  let pending=false,release=()=>{};
  await mockGeneration(page, async () => {
    pending=true;await new Promise<void>(resolve => {release=resolve;});
    return { source: 'external-model', providerKind: 'local', content: activityMaterial() };
  });
  await page.getByRole('button', { name: 'Продолжить обучение', exact: true }).click();
  await expect.poll(()=>pending).toBe(true);
  await page.goto('/#/settings');
  await page.getByRole('checkbox', { name: /Разрешаю ИИ-обработку/ }).uncheck();
  await expect.poll(async()=>(await readStoredProfile(page)).aiConsent?.enabled).toBe(false);
  release();
  await page.goto('/#/studio/'+id+'/rectangle-area');
  await page.getByText('Подробности ошибки',{exact:true}).click();
  await expect(page.locator('.generation-details')).toContainText('остановлены');
  expect((await readStoredProfile(page)).dynamicLearning!.materials).toEqual({});
  await expect(page.getByRole('button', { name: 'Продолжить обучение', exact: true })).toBeDisabled();
});

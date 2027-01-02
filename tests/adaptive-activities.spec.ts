import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { createTutorServer } from '../server/app.mjs';
import { activityMaterial, curriculum, learningRequest, material } from './dynamic-fixtures.mjs';
import { readRecords, seedSyntheticProfile } from './controls-helpers';
import { readStoredProfile } from './onboarding-helpers';
async function writePython(page: Page, source: string) {
  const editor = page.getByRole('textbox', { name: 'Редактор python', exact: true });
  await editor.focus(); await editor.press('ControlOrMeta+A');
  await editor.evaluate((element, text) => { const clipboardData = new DataTransfer(); clipboardData.setData('text/plain', text); element.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true })); }, source);
  await expect.poll(async () => Object.values((await readRecords(page)).drafts).some((draft: any) => draft.source === source)).toBe(true);
}

async function backend(context: BrowserContext, respond: (input: any) => Promise<unknown>) {
  const origin = test.info().project.use.baseURL as string;
  const server = createTutorServer({ origin, provider: { kind: 'cloud', respond }, generationTimeoutMs: 90000, hourlyLimit: 100, dailyLimit: 100 });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + (server.address() as { port: number }).port;
  await context.route(/\/api\/tutor(?:\/status|\/jobs\/[a-f0-9-]+)?$/, async route => {
    try { const response = await route.fetch({ url: base + new URL(route.request().url()).pathname }); await route.fulfill({ response }); }
    catch { await route.abort().catch(() => {}); }
  });
  return async () => { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); };
}

// Legacy lessons retain their six-form contract; new ten-lesson creation is
// exercised separately in simplified-learning.spec.ts rather than fake old UI.
async function savedProgram(page: Page, content?: ReturnType<typeof activityMaterial>) {
 await page.evaluate(async ({curriculum,learningRequest,content})=>{
  const {loadProfile,saveProfile}=await import('/src/storage/database.ts');
  const {applyDynamic}=await import('/src/learning/dynamic.ts');
  const at='2026-10-28T00:00:00Z';let profile=(await loadProfile())!;
  profile=applyDynamic(profile,{kind:'propose',program:{id:'saved-adaptive',createdAt:at,providerKind:'cloud',request:learningRequest,proposal:curriculum,materials:{},progress:{}}},at,'propose');
  profile=applyDynamic(profile,{kind:'accept',programId:'saved-adaptive',curriculum},at,'accept');
  profile=applyDynamic(profile,{kind:'personalization',programId:'saved-adaptive',enabled:true},at,'personalization');
  if(content){
   const {preflightMaterial}=await import('/src/learning/dynamic-runtime.ts');
   const validation=await preflightMaterial(content,true,{signal:AbortSignal.timeout(60000)});
   profile=applyDynamic(profile,{kind:'material',programId:'saved-adaptive',nodeId:'rectangle-area',material:{id:'legacy-activities',createdAt:at,providerKind:'cloud',content,validation}},at,'material');
  }
  await saveProfile(profile);
 },{curriculum,learningRequest,content});
}

test('theory opens one readable chapter at a time and keeps practice intact',async({page})=>{
  await page.setViewportSize({width:360,height:800});
  await page.route('**/api/tutor/status*',r=>r.fulfill({json:{available:true,session:'mock-session',providerKind:'cloud'}}));
  await seedSyntheticProfile(page);
  await page.evaluate(async()=>{
    const {loadProfile,saveProfile}=await import('/src/storage/database.ts');
    const p=(await loadProfile())!;
    p.aiSetup={mode:'api',modelId:'qwen3-4b-q4km',api:{provider:'cloudflare',model:'auto',accountId:'',apiBase:''}};
    await saveProfile(p);
  });
  await savedProgram(page,activityMaterial());
  await page.goto('/#/studio/saved-adaptive/rectangle-area');
  const theory=page.locator('.dynamic-theory');
  await expect(theory.getByRole('heading',{name:'Что такое площадь'})).toBeVisible();
  await expect(theory.getByRole('heading',{name:'Как вернуть число'})).toHaveCount(0);
  await expect(theory.locator('.theory-chapters button')).toHaveCount(2);
  await page.locator('.theory-chapter-actions').getByRole('button',{name:'Продолжить',exact:true}).click();
  await expect(theory.getByRole('heading',{name:'Как вернуть число'})).toBeVisible();
  await expect(theory.getByRole('heading',{name:'Что такое площадь'})).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.getByRole('link',{name:'Перейти к заданиям'}).click();
  await expect(page.getByRole('heading',{name:'Зачем return'})).toBeVisible();
  expect((await readStoredProfile(page)).dynamicLearning!.programs['saved-adaptive'].progress['rectangle-area']?.activities?.completedAt).toBeFalsy();
});

test('saved lesson advances once and restores its completed count after reload', async ({page}) => {
  await page.route('**/api/tutor/status*', route => route.fulfill({ json: { available:true, session:'saved-lesson', providerKind:'cloud' } }));
  await seedSyntheticProfile(page);
  await savedProgram(page,activityMaterial());
  await page.goto('/#/studio/saved-adaptive/rectangle-area/practice');
  await page.reload();
  const activities=page.getByRole('region',{name:'Задания персональной темы'});
  await expect(activities.getByRole('heading',{name:'Зачем return'})).toBeVisible();
  await activities.getByRole('radio',{name:'Через return'}).check();
  await activities.getByRole('button',{name:'Проверить',exact:true}).click();
  await expect(activities.getByText('Верно',{exact:true})).toBeVisible();
  await expect(activities.getByRole('button',{name:'Следующее задание'})).toBeVisible();
  await activities.getByRole('button',{name:'Следующее задание'}).click();
  await expect(activities.getByRole('heading',{name:'Две особенности'})).toBeVisible();
  await page.reload();
  await expect(activities.getByRole('heading',{name:'Две особенности'})).toBeVisible();
  expect((await readStoredProfile(page)).dynamicLearning!.programs['saved-adaptive'].progress['rectangle-area'].activities!.entries['read-return'].attempts).toHaveLength(1);
});

test('saved six-form lesson, opt-in help and factual next-topic adaptation use real Python without replacing old progress', async ({ page, context }) => {
  test.setTimeout(180000);
  const contexts: any[] = [];
  const close = await backend(context, async input => {
    contexts.push(input);
    if(input.intent==='curriculum-material')throw new Error('Controlled test stops after capturing next-topic facts');
    return { text: 'Сравни действие функции с условием. Посмотри, какую операцию выполняет строка return, и попробуй исправить её самостоятельно.', recommendations: [] };
  });
  try {
    await seedSyntheticProfile(page); const before = await readRecords(page);
    await savedProgram(page,activityMaterial());
    const programUrl='/#/studio/saved-adaptive';
    await page.goto(programUrl+'/rectangle-area/practice');await page.reload();
    const activities = page.getByRole('region', { name: 'Задания персональной темы', exact: true });
    await expect(activities.getByRole('heading', { name: 'Зачем return', exact: true })).toBeVisible();
    expect(contexts.filter(input => input.intent === 'curriculum-material')).toHaveLength(0);
    const content = Object.values((await readStoredProfile(page)).dynamicLearning!.materials)[0];
    expect(content.validation?.activitySetVersion).toBe(1); expect(content.content.activitySet!.items).toHaveLength(6);
    await activities.getByRole('radio', { name: 'Только через print', exact: true }).check();
    await activities.getByRole('button', { name: 'Проверить', exact: true }).click();
    expect(contexts.filter(input => input.intent === 'help')).toHaveLength(0);
    await expect(activities.getByRole('heading', { name: 'Давай я помогу?', exact: true })).toBeVisible();
    await activities.getByRole('button', { name: 'Да, подскажи', exact: true }).click();
    await expect(activities.getByText('Сравни действие функции с условием.', { exact: false })).toBeVisible();
    await activities.getByRole('radio', { name: 'Через return', exact: true }).check();
    await activities.getByRole('button', { name: 'Проверить', exact: true }).click();
    await activities.getByRole('button', { name: 'Следующее задание', exact: true }).click();
    await activities.getByRole('checkbox', { name: 'Функция может возвращать число', exact: true }).check();
    await activities.getByRole('button', { name: 'Проверить', exact: true }).click();
    await expect(activities.locator('.dynamic-feedback')).toContainText('Частично верно');
    await expect(activities.locator('.dynamic-feedback')).toContainText('Пропущен подходящий вариант');
    await activities.getByRole('checkbox', { name: 'Аргументы могут изменяться при каждом вызове', exact: true }).check();
    await activities.getByRole('button', { name: 'Проверить', exact: true }).click();
    await activities.getByRole('button', { name: 'Следующее задание', exact: true }).click();
    await activities.getByRole('radio', { name: 'print не возвращает площадь из функции', exact: true }).check();
    await activities.getByRole('button', { name: 'Проверить', exact: true }).click();
    await activities.getByRole('button', { name: 'Следующее задание', exact: true }).click();
    await expect(activities.locator('.monaco-editor')).toBeVisible();
    await expect.poll(() => activities.locator('.monaco-editor .view-lines').first().evaluate(element => getComputedStyle(element).fontSize)).toBe('18px');
    await activities.getByRole('button', { name: 'Проверить', exact: true }).click();
    await expect(activities.getByText('Программа работает, но возвращает другое значение', { exact: false })).toBeVisible();
    await activities.getByRole('button', { name: 'Да, подскажи', exact: true }).click();
    await expect.poll(() => contexts.some(input => input.intent === 'help' && input.exercise?.code.includes('width + height'))).toBe(true);
    await writePython(page, 'def solve(width, height):\n    area = height * width\n    return area\nprint(solve(3, 4))');
    await activities.getByRole('button', { name: 'Запустить', exact: true }).click();
    await expect(activities.getByRole('log', { name: 'Вывод задания', exact: true })).toContainText('12');
    await activities.getByRole('button', { name: 'Проверить', exact: true }).click();
    await expect(activities.getByRole('button', { name: 'Следующее задание', exact: true })).toBeVisible();
    await activities.getByRole('button', { name: 'Следующее задание', exact: true }).click();
    await activities.getByText('Выбрать строку для удаления', { exact: true }).click();
    await activities.getByRole('button', { name: /^Убрать строку 2\s*:/ }).click();
    await activities.getByRole('button', { name: 'Проверить', exact: true }).click();
    await expect(activities.getByRole('button', { name: 'Следующее задание', exact: true })).toBeVisible();
    await page.reload();
    await expect(activities.locator('.monaco-editor')).toContainText('return width * height');
    await expect(activities.locator('.monaco-editor')).not.toContainText('999');
    await activities.getByRole('button', { name: 'Следующее задание', exact: true }).click();
    await writePython(page, 'def solve(width, height):\n    return 12');
    await activities.getByRole('button', { name: 'Проверить', exact: true }).click();
    await expect(activities.getByText('Программа работает, но возвращает другое значение', { exact: false })).toBeVisible();
    await activities.getByText('Постепенные подсказки', { exact: true }).click();
    await activities.getByRole('button', { name: 'Показать решение', exact: true }).click();
    await writePython(page, 'def solve(width, height):\n    return height * width');
    await activities.getByRole('button', { name: 'Проверить', exact: true }).click();
    await expect(activities.getByRole('link', { name: 'Вернуться к программе', exact: true })).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: 'test-results/adaptive-activities-mobile.png', fullPage: true, animations: 'disabled' });
    await page.goto(programUrl);
    await expect(page.getByRole('link', { name: 'Продолжить обучение', exact: true })).toHaveCount(1);
    await page.getByRole('link', { name: 'Продолжить обучение', exact: true }).click();
    await expect(page).toHaveURL(/#\/studio\/saved-adaptive\/compound-area(?:[/?]|$)/);
    const prepare=page.getByRole('button', { name: 'Подготовить занятие', exact: true });
    await expect(prepare).toBeVisible();
    await expect(prepare).toBeEnabled();
    await prepare.focus();
    await expect(prepare).toBeFocused();
    await page.keyboard.press('Enter');
    await expect.poll(() => contexts.filter(input => input.intent === 'curriculum-material').length).toBe(1);
    const facts = contexts.filter(input => input.intent === 'curriculum-material').at(-1).studyFacts;
    expect(facts.topics[0].attempts).toBeGreaterThanOrEqual(5);
    expect(facts.topics[0].quizMistakes).toBeGreaterThanOrEqual(2);
    expect(facts.topics[0].assisted).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(facts)).not.toContain('def solve');
    const after = await readRecords(page);
    expect(after.profile.local.completed).toEqual(before.profile.local.completed);
    expect(after.profile.local.attempts).toEqual(before.profile.local.attempts);
  } finally { await close(); }
});

test('no model means no generation and reload does not send a hidden request', async ({ page }) => {
  await seedSyntheticProfile(page);
  let requests = 0;
  await page.route('**/api/tutor/status', route => route.fulfill({ json: { available: false, session: null, configured: false, state: 'not-configured' } }));
  await page.route('**/api/tutor/jobs/**', route => { requests++; return route.fulfill({ status: 403, json: { error: 'ИИ не подключён' } }); });
  await page.goto('/');
  await page.locator('.interest-home-card').getByRole('button',{name:'Продолжить обучение',exact:true}).click();
  const offline=page.locator('.interest-home-card').getByRole('status');
  await expect(offline).toContainText('Помощник не подключён');
  expect(requests).toBe(0);
  await offline.getByRole('link',{name:'Настройки ИИ',exact:true}).click();
  await expect(page).toHaveURL(/#\/settings\?section=ai$/);
  await expect(page.getByRole('heading',{name:'Настройки ИИ',exact:true})).toBeVisible();
  await expect(page.locator('.dynamic-form')).toHaveCount(0);
  await page.reload(); expect(requests).toBe(0);
});

test('an already-correct legacy repair starter is rejected by real Python before storage', async ({ page }) => {
 test.setTimeout(90000);
 await seedSyntheticProfile(page);const before=await readRecords(page);
 const broken=activityMaterial();broken.activitySet.items.find(item=>item.kind==='repair-code')!.starter=material.practice.reference;
 const error=await page.evaluate(async content=>{
  const {preflightMaterial}=await import('/src/learning/dynamic-runtime.ts');
  try{await preflightMaterial(content,true,{signal:AbortSignal.timeout(60000)});return null;}
  catch(problem){return (problem as Error).message;}
 },broken);
 expect(error).toBe('Начальный код уже решает задание. Материал не опубликован.');
 const after=await readRecords(page);expect(after.profile).toEqual(before.profile);expect(after.drafts).toEqual(before.drafts);
});

test('legacy material and drafts remain usable while an unsupported subject has only honest conceptual practice', async ({ page }) => {
  test.setTimeout(90000);
  await page.route('**/api/tutor/status*', route => route.fulfill({ json: { available:true, session:'legacy-lesson', providerKind:'cloud' } }));
  await seedSyntheticProfile(page);
  const before = await readRecords(page);
  await page.evaluate(async ({ material, curriculum, learningRequest, generated }) => {
    const { loadProfile, saveProfile } = await import('/src/storage/database.ts');
    const profile = (await loadProfile())!;
    const at = new Date().toISOString();
    const own = { ...learningRequest, subject: { kind: 'language' as const, key: 'cpp', title: 'C++' } };
    const theoretical = { ...generated, sections: generated.sections.map(section => ({ ...section, example: null })), practice: { kind: 'unavailable' as const, reason: 'Исполнитель C++ не зарегистрирован.' }, activitySet: { version: 1 as const, items: [...generated.activitySet.items.filter(item => item.options.length), ...generated.activitySet.items.filter(item => item.options.length).slice(0, 2).map(item => ({ ...item, id: item.id + '-again', title: item.title + ' — повторение' }))] } };
    const program = { id: 'legacy', createdAt: at, providerKind: 'cloud' as const, request: learningRequest, proposal: curriculum, accepted: { at, curriculum }, materials: { 'rectangle-area': 'old' }, progress: { 'rectangle-area': { hintLevel: 0, quizPassedAt: at, attempts: [] } } };
    const fresh = { id: 'theory', createdAt: at, providerKind: 'cloud' as const, request: own, proposal: curriculum, accepted: { at, curriculum }, materials: { 'rectangle-area': 'concepts' }, progress: { 'rectangle-area': { hintLevel: 0, attempts: [], activities: { version: 1 as const, currentId: 'read-return', entries: {} } } } };
    await saveProfile({ ...profile, dynamicLearning: { version: 1, programs: { legacy: program, theory: fresh }, materials: { old: { id: 'old', createdAt: at, providerKind: 'cloud', content: material, validation: { version: 1, at, referencePassed: true, negativeRejected: true } }, concepts: { id: 'concepts', createdAt: at, providerKind: 'cloud', content: theoretical } } } });
  }, { material, curriculum, learningRequest, generated: activityMaterial() });
  await page.goto('/#/studio/legacy/rectangle-area');
  await page.reload();
  await expect(page.locator('.dynamic-study-grid')).toBeVisible();
  await expect(page.locator('.monaco-editor')).toBeVisible();
  await writePython(page, 'def solve(width, height):\n    return height * width');
  await page.getByRole('button', { name: 'Проверить', exact: true }).click();
  await expect(page.locator('.test-success')).toBeVisible({timeout:60000});
  await page.goto('/#/studio/theory/rectangle-area/practice');
  await expect(page.getByText('Только теория и самопроверка', { exact: true })).toBeVisible();
  await expect(page.locator('.monaco-editor')).toHaveCount(0);
  await page.reload(); await expect(page.getByRole('radio', { name: 'Через return', exact: true })).toBeVisible();
  const after = await readRecords(page);
  expect(after.profile.local.completed).toEqual(before.profile.local.completed);
  expect(after.profile.local.attempts).toEqual(before.profile.local.attempts);
});

test('a previously accepted Python draft cannot advance a different failed submission', async ({ page }) => {
  test.setTimeout(90000);
  await page.route('**/api/tutor**', route => route.fulfill({ json: { available: true, providerKind: 'cloud', session: 'practice-fixture' } }));
  await seedSyntheticProfile(page);
  await savedProgram(page, activityMaterial());
  await page.evaluate(async () => {
    const { loadProfile, saveProfile } = await import('/src/storage/database.ts');
    const { applyDynamic } = await import('/src/learning/dynamic.ts');
    const profile = (await loadProfile())!;
    profile.aiSetup = { mode: 'api', modelId: 'qwen3-4b-q4km', api: { provider: 'cloudflare', model: 'auto', accountId: '', apiBase: '' } };
    await saveProfile(applyDynamic(profile, { kind: 'activity-select', programId: 'saved-adaptive', nodeId: 'rectangle-area', activityId: 'repair-area' }, '2026-10-29T12:00:00Z', 'select-repair'));
  });
  await page.goto('/#/studio/saved-adaptive/rectangle-area/practice');
  await page.reload();
  const activities = page.getByRole('region', { name: 'Задания персональной темы' });
  const button = activities.locator('[data-feedback="check"]');
  const correct = 'def solve(width, height):\n    return width * height';
  const wrong = 'def solve(width, height):\n    return 0';
  await writePython(page, correct);
  await button.click();
  await expect(button).toHaveText('Следующее задание');
  await writePython(page, wrong);
  await expect(button).toHaveText('Проверить');
  await button.click();
  await expect(activities.getByText('Программа работает, но возвращает другое значение', { exact: false })).toBeVisible();
  await expect(button).toHaveText('Проверить', { timeout: 3000 });
  await page.reload();
  await expect(activities.getByText('Программа работает, но возвращает другое значение', { exact: false })).toBeVisible();
  await expect(button).toHaveText('Проверить');
  await writePython(page, correct);
  await expect(button).toHaveText('Следующее задание');
  await button.click();
  await expect(activities.getByRole('heading', { name: 'Убери лишнее' })).toBeVisible();
  const progress = (await readStoredProfile(page)).dynamicLearning!.programs['saved-adaptive'].progress['rectangle-area'];
  expect(progress.activities!.entries['repair-area'].attempts.map(attempt => attempt.passed)).toEqual([true, false]);
});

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

test('goal, six generated activities, automatic opt-in help and factual next-topic adaptation use real Python without replacing old progress', async ({ page, context }) => {
  test.setTimeout(180000);
  const contexts: any[] = [];
  const close = await backend(context, async input => {
    contexts.push(input);
    return input.intent === 'curriculum-plan' ? curriculum : input.intent === 'curriculum-material' ? activityMaterial() : { text: 'Сравни действие функции с условием. Посмотри, какую операцию выполняет строка return, и попробуй исправить её самостоятельно.', recommendations: [] };
  });
  try {
    await seedSyntheticProfile(page); const before = await readRecords(page);
    await page.goto('/');
    await page.locator('.language-goal summary').click();
    await page.locator('.language-goal textarea').fill('Хочу рассчитывать размеры своих проектов');
    await page.getByRole('button', { name: 'Сохранить цель', exact: true }).click();
    await page.getByRole('link', { name: 'Составить программу по моей цели', exact: true }).click();
    await expect(page.getByRole('combobox', { name: 'Что изучать', exact: true })).toHaveValue('language:python');
    await expect(page.getByRole('textbox', { name: 'Зачем тебе это? Необязательно', exact: true })).toHaveValue(/рассчитывать размеры/);
    await page.getByRole('checkbox', { name: 'ИИ ведёт обучение: готовит уроки и закрепление автоматически', exact: true }).uncheck();
    await page.getByRole('button', { name: 'Создать программу с ИИ', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Принять программу', exact: true })).toBeVisible();
    await page.getByRole('checkbox', { name: 'Учитывать мои результаты при создании следующих тем', exact: true }).check();
    await page.getByRole('button', { name: 'Принять программу', exact: true }).click();
    const programUrl = page.url();
    await page.getByRole('link', { name: 'Открыть тему', exact: true }).first().click();
    await page.getByRole('button', { name: 'Создать материал с ИИ', exact: true }).click();
    const activities = page.getByRole('region', { name: 'Задания персональной темы', exact: true });
    await expect(activities.getByRole('heading', { name: 'Зачем return', exact: true })).toBeVisible({ timeout: 90000 });
    expect(contexts.filter(input => input.intent === 'curriculum-material')).toHaveLength(1);
    const content = Object.values((await readStoredProfile(page)).dynamicLearning!.materials)[0];
    expect(content.validation?.activitySetVersion).toBe(1); expect(content.content.activitySet!.items).toHaveLength(6);
    await activities.getByRole('radio', { name: 'Только через print', exact: true }).check();
    await activities.getByRole('button', { name: 'Проверить ответ', exact: true }).click();
    expect(contexts.filter(input => input.intent === 'help')).toHaveLength(0);
    await expect(activities.getByRole('heading', { name: 'Давай я помогу?', exact: true })).toBeVisible();
    await activities.getByRole('button', { name: 'Да, подскажи', exact: true }).click();
    await expect(activities.getByText('Сравни действие функции с условием.', { exact: false })).toBeVisible();
    await activities.getByRole('radio', { name: 'Через return', exact: true }).check();
    await activities.getByRole('button', { name: 'Проверить ответ', exact: true }).click();
    await activities.getByRole('button', { name: 'Следующее задание', exact: true }).click();
    await activities.getByRole('checkbox', { name: 'Функция может возвращать число', exact: true }).check();
    await activities.getByRole('button', { name: 'Проверить ответ', exact: true }).click();
    await expect(activities.getByText('Ответ пока не совпал с ключом.', { exact: false })).toBeVisible();
    await activities.getByRole('checkbox', { name: 'Аргументы могут изменяться при каждом вызове', exact: true }).check();
    await activities.getByRole('button', { name: 'Проверить ответ', exact: true }).click();
    await activities.getByRole('button', { name: 'Следующее задание', exact: true }).click();
    await activities.getByRole('radio', { name: 'print не возвращает площадь из функции', exact: true }).check();
    await activities.getByRole('button', { name: 'Проверить ответ', exact: true }).click();
    await activities.getByRole('button', { name: 'Следующее задание', exact: true }).click();
    await expect(activities.locator('.monaco-editor')).toBeVisible();
    await expect.poll(() => activities.locator('.monaco-editor .view-lines').first().evaluate(element => getComputedStyle(element).fontSize)).toBe('18px');
    await activities.getByRole('button', { name: 'Проверить', exact: true }).click();
    await expect(activities.getByText('Программа работает, но возвращает другое значение.', { exact: false })).toBeVisible();
    await activities.getByRole('button', { name: 'Да, подскажи', exact: true }).click();
    await expect.poll(() => contexts.some(input => input.intent === 'help' && input.exercise?.code.includes('width + height'))).toBe(true);
    await writePython(page, 'def solve(width, height):\n    area = height * width\n    return area\nprint(solve(3, 4))');
    await activities.getByRole('button', { name: 'Запустить', exact: true }).click();
    await expect(activities.getByRole('log', { name: 'Вывод задания', exact: true })).toContainText('12');
    await activities.getByRole('button', { name: 'Проверить', exact: true }).click();
    await expect(activities.getByRole('button', { name: 'Следующее задание', exact: true })).toBeVisible();
    await activities.getByRole('button', { name: 'Следующее задание', exact: true }).click();
    await activities.getByText('Выбрать строку для удаления', { exact: true }).click();
    await activities.getByRole('button', { name: /^Убрать строку 2:/ }).click();
    await activities.getByRole('button', { name: 'Проверить', exact: true }).click();
    await expect(activities.getByRole('button', { name: 'Следующее задание', exact: true })).toBeVisible();
    await page.reload();
    await expect(activities.locator('.monaco-editor')).toContainText('return width * height');
    await expect(activities.locator('.monaco-editor')).not.toContainText('999');
    await activities.getByRole('button', { name: 'Следующее задание', exact: true }).click();
    await writePython(page, 'def solve(width, height):\n    return 12');
    await activities.getByRole('button', { name: 'Проверить', exact: true }).click();
    await expect(activities.getByText('Программа работает, но возвращает другое значение.', { exact: false })).toBeVisible();
    await activities.getByText('Постепенные подсказки', { exact: true }).click();
    await activities.getByRole('button', { name: 'Показать решение', exact: true }).click();
    await writePython(page, 'def solve(width, height):\n    return height * width');
    await activities.getByRole('button', { name: 'Проверить', exact: true }).click();
    await expect(activities.getByRole('link', { name: 'Вернуться к программе', exact: true })).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: 'test-results/adaptive-activities-mobile.png', fullPage: true, animations: 'disabled' });
    await page.goto(programUrl);
    await expect(page.getByRole('link', { name: 'Открыть тему', exact: true })).toHaveCount(1);
    await page.getByRole('link', { name: 'Открыть тему', exact: true }).click();
    await page.getByRole('button', { name: 'Создать материал с ИИ', exact: true }).click();
    await expect.poll(() => contexts.filter(input => input.intent === 'curriculum-material').length).toBe(2);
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
  await page.goto('/#/studio?language=python');
  await page.getByRole('checkbox', { name: 'ИИ ведёт обучение: готовит уроки и закрепление автоматически', exact: true }).uncheck();
  await expect(page.getByRole('button', { name: 'Создать программу с ИИ', exact: true })).toBeDisabled();
  await page.reload(); expect(requests).toBe(0);
});

test('an AI exercise with an already-correct repair starter is rejected by real Python before publication', async ({ page, context }) => {
  test.setTimeout(90000);
  let calls = 0;
  const broken = activityMaterial();
  broken.activitySet.items.find(item => item.kind === 'repair-code')!.starter = material.practice.reference;
  const close = await backend(context, async input => { calls++; return input.intent === 'curriculum-plan' ? curriculum : broken; });
  try {
    await seedSyntheticProfile(page);
    await page.goto('/#/studio?language=python');
    await page.getByRole('checkbox', { name: 'ИИ ведёт обучение: готовит уроки и закрепление автоматически', exact: true }).uncheck();
    await page.getByRole('button', { name: 'Создать программу с ИИ', exact: true }).click();
    await page.getByRole('button', { name: 'Принять программу', exact: true }).click();
    await page.getByRole('link', { name: 'Открыть тему', exact: true }).first().click();
    await page.getByRole('button', { name: 'Создать материал с ИИ', exact: true }).click();
    await expect(page.getByText('Начальный код уже решает задание. Материал не опубликован.', { exact: true })).toBeVisible({ timeout: 60000 });
    expect(Object.keys((await readStoredProfile(page)).dynamicLearning!.materials)).toHaveLength(0);
    expect(calls).toBe(2);
    await page.reload();
    await expect(page.getByRole('button', { name: 'Создать материал с ИИ', exact: true })).toBeEnabled();
    expect(calls).toBe(2);
  } finally { await close(); }
});

test('legacy material and drafts remain usable while an unsupported subject has only honest conceptual practice', async ({ page }) => {
  test.setTimeout(90000);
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
  await page.goto('/#/studio/theory/rectangle-area');
  await expect(page.getByText('Только теория и самопроверка', { exact: true })).toBeVisible();
  await expect(page.locator('.monaco-editor')).toHaveCount(0);
  await page.reload(); await expect(page.getByRole('radio', { name: 'Через return', exact: true })).toBeVisible();
  const after = await readRecords(page);
  expect(after.profile.local.completed).toEqual(before.profile.local.completed);
  expect(after.profile.local.attempts).toEqual(before.profile.local.attempts);
});

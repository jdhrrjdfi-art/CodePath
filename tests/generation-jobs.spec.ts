import { expect, test } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';
import { createTutorServer } from '../server/app.mjs';
import { curriculum, material } from './dynamic-fixtures.mjs';
import { readRecords, seedSyntheticProfile } from './controls-helpers';
import { readStoredProfile } from './onboarding-helpers';

async function backend(context: BrowserContext, respond: (context: any, signal: AbortSignal) => Promise<unknown>) {
  const server = createTutorServer({ origin: 'http://127.0.0.1:5174', provider: { kind: 'local', respond }, generationTimeoutMs: 30000 });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + (server.address() as { port: number }).port;
  await context.route(/\/api\/tutor(?:\/status|\/jobs\/[a-f0-9-]+)?$/, async route => {
    try { const response = await route.fetch({ url: base + new URL(route.request().url()).pathname }); await route.fulfill({ response }); }
    catch { await route.abort().catch(() => {}); }
  });
  return async () => { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); };
}
async function begin(page: Page) {
  await page.goto('/#/studio');
  await page.getByRole('combobox', { name: 'Что изучать', exact: true }).selectOption('language:python');
  await page.getByRole('checkbox', { name: 'ИИ ведёт обучение: готовит уроки и закрепление автоматически', exact: true }).uncheck();
    await page.getByRole('button', { name: 'Создать программу с ИИ', exact: true }).click();
}
async function write(page: Page, source: string) {
  const editor = page.getByRole('textbox', { name: 'Редактор python', exact: true });
  await editor.focus(); await editor.press('ControlOrMeta+A');
  await editor.evaluate((element, text) => { const data = new DataTransfer(); data.setData('text/plain', text); element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); }, source);
  await expect.poll(async () => Object.values((await readRecords(page)).drafts).some((draft: any) => draft.source === source)).toBe(true);
}
test('server jobs survive routes, reload and browser tab switching; a real editor runs, rejects, saves and preserves old progress', async ({ page, context }) => {
  test.setTimeout(150000);
  let resolvePlan!: (value: unknown) => void, resolveMaterial!: (value: unknown) => void;
  let calls = 0, aborted = 0;
  const close = await backend(context, async (input, signal) => {
    calls++; signal.addEventListener('abort', () => aborted++);
    return new Promise(resolve => { if (input.intent === 'curriculum-plan') resolvePlan = resolve; else resolveMaterial = resolve; });
  });
  try {
    const before = await seedSyntheticProfile(page); await begin(page);
    await expect.poll(() => calls).toBe(1);
    await page.goto('/#/progress'); await page.reload();
    const other = await context.newPage(); await other.goto('about:blank'); await other.bringToFront();
    resolvePlan(curriculum); await page.waitForTimeout(1200);
    await expect(page).toHaveURL(/#\/progress$/); await expect(page.locator('main')).toHaveAttribute('data-page', 'progress');
    await page.bringToFront(); await page.goto('/#/studio');
    await page.getByRole('link', { name: 'Открыть программу', exact: true }).click();
    await page.getByRole('button', { name: 'Принять программу', exact: true }).click();
    await page.getByRole('link', { name: 'Открыть тему', exact: true }).first().click();
    const topicUrl = page.url();
    await page.getByRole('button', { name: 'Создать материал с ИИ', exact: true }).click();
    await expect.poll(() => calls).toBe(2);
    await page.goto('/#/settings'); resolveMaterial(material);
    await expect.poll(async () => Object.keys((await readStoredProfile(page)).dynamicLearning?.materials ?? {}).length, { timeout: 60000 }).toBe(1);
    await page.goto(topicUrl);
    await expect(page.getByRole('textbox', { name: 'Редактор python', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Открыть вопрос в теории', exact: true }).click();
    await page.getByRole('radio', { name: 'Возвращает значение', exact: true }).check();
    await page.getByRole('button', { name: 'Проверить понимание', exact: true }).click();
    await page.getByRole('button', { name: 'К практике', exact: true }).click();
    await expect(page.locator('.monaco-editor')).toBeVisible();
    await expect.poll(() => page.locator('.monaco-editor .view-lines').first().evaluate(element => getComputedStyle(element).fontSize)).toBe('18px');
    await write(page, 'def solve(width, height):\n    return height * width\nprint(solve(3, 4))');
    await page.getByRole('button', { name: 'Запустить', exact: true }).click();
    await expect(page.locator('.dynamic-result pre').first()).toHaveText('12\n');
    await write(page, 'def solve(width, height):\n    return 12');
    await page.getByRole('button', { name: 'Проверить', exact: true }).click();
    await expect(page.getByText('Функция вернула другое значение.', { exact: false })).toBeVisible();
    const correct = 'def solve(width, height):\n    return height * width'; await write(page, correct);
    await page.getByRole('button', { name: 'Проверить', exact: true }).click(); await expect(page.locator('.test-success')).toBeVisible();
    await page.goto('/#/playground/python');
    await write(page, 'print("ordinary Python works")');
    await page.getByRole('button', { name: 'Запустить', exact: true }).click();
    await expect(page.getByText('ordinary Python works', { exact: true })).toBeVisible();
    await page.goto(topicUrl); await page.reload(); await expect(page.locator('.monaco-editor')).toContainText('return height * width');
    const after = await readStoredProfile(page); expect(after.completed).toEqual(before.completed); expect(after.attempts).toEqual(before.attempts);
    expect(calls).toBe(2); expect(aborted).toBe(0); await other.close();
  } finally { await close(); }
});
test('two app tabs attach to one pending request, including after reload', async ({ page, context }) => {
  let finish!: (value: unknown) => void, calls = 0;
  const close = await backend(context, async () => { calls++; return new Promise(resolve => { finish = resolve; }); });
  try {
    await seedSyntheticProfile(page); await begin(page); await expect.poll(() => calls).toBe(1);
    const second = await context.newPage(); await second.goto('/#/studio');
    await expect(second.getByRole('button', { name: 'ИИ составляет программу…', exact: true })).toBeDisabled();
    await expect(second.getByRole('region', { name: 'Состояние генерации', exact: true })).toBeVisible();
    await second.reload();
    await expect(second.getByRole('button', { name: 'ИИ составляет программу…', exact: true })).toBeDisabled();
    expect(calls).toBe(1); finish(curriculum);
    await expect.poll(async () => Object.keys((await readStoredProfile(page)).dynamicLearning?.programs ?? {}).length).toBe(1);
    expect(calls).toBe(1); await second.close();
  } finally { await close(); }
});
test('explicit cancellation and consent revocation abort jobs without publishing; errors never receive a false completion', async ({ page, context }) => {
  let calls = 0, aborted = 0;
  const close = await backend(context, async (_input, signal) => { calls++; signal.addEventListener('abort', () => aborted++); return new Promise(() => {}); });
  try {
    const before = await seedSyntheticProfile(page); await begin(page); await expect.poll(() => calls).toBe(1);
    await page.getByRole('button', { name: 'Отменить генерацию', exact: true }).click();
    await expect.poll(() => aborted).toBe(1);
    await expect(page.getByRole('alert').filter({ hasText: 'остановлены' })).toBeVisible();
    await page.getByRole('checkbox', { name: 'ИИ ведёт обучение: готовит уроки и закрепление автоматически', exact: true }).uncheck();
    await page.getByRole('button', { name: 'Создать программу с ИИ', exact: true }).click(); await expect.poll(() => calls).toBe(2);
    await page.getByRole('checkbox', { name: /Разрешаю ИИ-обработку/ }).uncheck();
    await expect.poll(() => aborted).toBe(2); await page.reload();
    expect((await readStoredProfile(page)).dynamicLearning).toBeUndefined();
    expect((await readStoredProfile(page)).completed).toEqual(before.completed);
    expect(calls).toBe(2);
  } finally { await close(); }
});
test('model failure remains an error on reload and no automatic second generation occurs', async ({ page, context }) => {
  let calls = 0;
  const close = await backend(context, async () => { calls++; throw new Error('Controlled model unavailable'); });
  try {
    await seedSyntheticProfile(page); await begin(page);
    await expect(page.getByRole('alert').filter({ hasText: 'Модель не ответила' })).toBeVisible();
    await page.reload(); await expect(page.getByRole('alert').filter({ hasText: 'Модель не ответила' })).toBeVisible();
    expect(calls).toBe(1); expect((await readStoredProfile(page)).dynamicLearning).toBeUndefined();
  } finally { await close(); }
});

test('an unconfirmed cancellation cannot restart validation or publish a later model response', async ({ page, context }) => {
  let finish!: (value: unknown) => void;
  const close = await backend(context, async () => new Promise(resolve => { finish = resolve; }));
  try {
    await seedSyntheticProfile(page); await begin(page); await expect.poll(() => typeof finish).toBe('function');
    await context.route(/\/api\/tutor\/jobs\/[a-f0-9-]+$/, async route => {
      if (route.request().method() === 'DELETE') await route.abort(); else await route.fallback();
    });
    await page.getByRole('button', { name: 'Отменить генерацию', exact: true }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Сервер не подтвердил отмену' })).toBeVisible();
    finish(curriculum); await page.waitForTimeout(1600); await page.reload();
    await expect(page.getByText('Останавливаем задачу', { exact: true })).toBeVisible();
    expect((await readStoredProfile(page)).dynamicLearning).toBeUndefined();
  } finally { await close(); }
});

test('server restart is reported honestly and reload does not submit the old task to a new model instance', async ({ page, context }) => {
  let calls = 0;
  let close = await backend(context, async () => { calls++; return new Promise(() => {}); });
  try {
    await seedSyntheticProfile(page); await begin(page); await expect.poll(() => calls).toBe(1);
    await close();
    close = await backend(context, async () => { calls++; return curriculum; });
    await page.reload();
    await expect(page.getByRole('alert').filter({ hasText: 'Возможно, сервер перезапущен' })).toBeVisible();
    await page.waitForTimeout(1200); expect(calls).toBe(1);
    expect((await readStoredProfile(page)).dynamicLearning).toBeUndefined();
    await page.getByRole('combobox', { name: 'Что изучать', exact: true }).selectOption('language:python');
    await page.getByRole('checkbox', { name: 'ИИ ведёт обучение: готовит уроки и закрепление автоматически', exact: true }).uncheck();
    await page.getByRole('button', { name: 'Создать программу с ИИ', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Принять программу', exact: true })).toBeVisible(); expect(calls).toBe(2);
  } finally { await close(); }
});

test('revoking consent in another app tab cancels the model and prevents a stale tab from submitting again', async ({ page, context }) => {
  let calls = 0, aborted = 0;
  const close = await backend(context, async (_input, signal) => { calls++; signal.addEventListener('abort', () => aborted++); return new Promise(() => {}); });
  try {
    await seedSyntheticProfile(page); await begin(page); await expect.poll(() => calls).toBe(1);
    const other = await context.newPage(); await other.goto('/#/studio');
    await other.getByRole('checkbox', { name: /Разрешаю ИИ-обработку/ }).uncheck();
    await expect.poll(() => aborted).toBe(1);
    await expect(page.getByRole('checkbox', { name: /Разрешаю ИИ-обработку/ })).not.toBeChecked();
    await page.getByRole('checkbox', { name: 'ИИ ведёт обучение: готовит уроки и закрепление автоматически', exact: true }).uncheck();
  await expect(page.getByRole('button', { name: 'Создать программу с ИИ', exact: true })).toBeDisabled();
    await expect(page.getByRole('alert').filter({ hasText: 'согласие отозвано' })).toBeVisible();
    expect(calls).toBe(1); expect((await readStoredProfile(page)).dynamicLearning).toBeUndefined(); await other.close();
  } finally { await close(); }
});

test('a confirmed reset of a synthetic generating profile aborts the task and cannot resurrect job handles or code', async ({ page, context }) => {
  let aborted = 0, calls = 0;
  const close = await backend(context, async (_input, signal) => { calls++; signal.addEventListener('abort', () => aborted++); return new Promise(() => {}); });
  try {
    await seedSyntheticProfile(page); await begin(page); await expect.poll(() => calls).toBe(1);
    await page.goto('/#/settings'); await page.getByRole('button', { name: 'Сбросить все данные', exact: true }).click();
    await page.getByRole('textbox', { name: 'Введи СБРОС для подтверждения', exact: true }).fill('СБРОС');
    await page.getByRole('button', { name: 'Подтвердить полный сброс', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Что хочешь освоить?', exact: true })).toBeVisible();
    await expect.poll(() => aborted).toBe(1);
    await page.reload(); expect((await readRecords(page)).drafts).toEqual({});
    expect((await readRecords(page)).profile).toEqual({ __codepath_storage_epoch__: expect.any(String) }); expect(calls).toBe(1);
  } finally { await close(); }
});

test('reload during material preflight reconnects to the existing generated answer and does not call the model again', async ({ page, context }) => {
  test.setTimeout(90000); let calls = 0;
  const close = await backend(context, async input => { calls++; return input.intent === 'curriculum-plan' ? curriculum : material; });
  try {
    await seedSyntheticProfile(page); await begin(page);
    await page.getByRole('button', { name: 'Принять программу', exact: true }).click();
    await page.getByRole('link', { name: 'Открыть тему', exact: true }).first().click();
    const generated = page.waitForResponse(async response => response.request().method() === 'GET' && response.url().includes('/api/tutor/jobs/') && (await response.json().catch(() => ({}))).state === 'generated');
    await page.getByRole('button', { name: 'Создать материал с ИИ', exact: true }).click(); await generated;
    await page.goto('/#/progress'); await page.reload();
    await expect.poll(async () => Object.keys((await readStoredProfile(page)).dynamicLearning?.materials ?? {}).length, { timeout: 60000 }).toBe(1);
    await expect(page).toHaveURL(/#\/progress$/); expect(calls).toBe(2);
  } finally { await close(); }
});

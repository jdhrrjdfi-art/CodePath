import { expect, test } from '@playwright/test';
import { readRecords, seedSyntheticProfile, writePython } from './controls-helpers';

async function confirmReset(page: import('@playwright/test').Page) {
  await page.getByRole('button', { name: 'Сбросить все данные', exact: true }).click();
  await page.getByRole('textbox', { name: 'Введи СБРОС для подтверждения', exact: true }).fill('СБРОС');
  await page.getByRole('button', { name: 'Подтвердить полный сброс', exact: true }).click();
}

test.beforeEach(async({context})=>{
 await context.route('**/api/accounts/**',route=>route.fulfill({json:new URL(route.request().url()).pathname.endsWith('/config')?{configured:false}:{user:null,csrf:null}}));
});

test('standalone Android can reset its local profile while account endpoints are unavailable', async ({ page, context }) => {
  await page.setViewportSize({ width: 375, height: 780 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgent', { value: navigator.userAgent + ' CodePathAndroidApp/1' });
  });
  const accountPaths: string[] = [];
  await context.route('**/api/accounts/**', route => {
    accountPaths.push(new URL(route.request().url()).pathname);
    return route.fulfill({ status: 503, json: { error: 'ИИ в Android ещё не подключён' } });
  });
  await seedSyntheticProfile(page);
  await page.evaluate(async () => {
    const { saveSourceDraft } = await import('/src/storage/database.ts');
    await saveSourceDraft('python', 'android-reset-fixture', 'print(123)');
  });
  const before = await readRecords(page);
  await page.getByRole('button', { name: 'Сбросить все данные', exact: true }).click();
  await page.getByRole('textbox', { name: 'Введи СБРОС для подтверждения' }).fill('сброс');
  await page.getByRole('button', { name: 'Подтвердить полный сброс' }).click();
  await expect(page.getByRole('heading', { name: 'Что хочешь освоить?' })).toBeVisible();
  expect(accountPaths.some(path => /\/(me|logout)$/.test(path))).toBe(false);
  const after = await readRecords(page);
  expect(after.version).toBe(before.version + 1);
  expect(after.drafts).toEqual({});
});

test('synthetic profile: cancel keeps everything, confirmed reset removes all user records and survives reload', async ({ page }) => {
  await seedSyntheticProfile(page);
  await page.evaluate(async () => {
    const storage = await import('/src/storage/database.ts');
    const { createVariant } = await import('/src/learning/variants.ts');
    const { getPythonLesson } = await import('/src/content/catalog.ts');
    const { preparedSpecs } = await import('/src/content/exercise-templates.mjs');
    const profile = await storage.loadProfile();
    const lesson = getPythonLesson('python-first-program');
    const next = createVariant(profile, lesson, lesson.exercises[0].id, preparedSpecs('python.print')[0], 'prepared', 'alternate', 'reset-fixture', '2026-10-19T00:00:00Z');
    const { applyDynamic } = await import('/src/learning/dynamic.ts');
    const { curriculum, learningRequest } = await import('/tests/dynamic-fixtures.mjs');
    const dynamic = applyDynamic(next, { kind: 'propose', program: { id: 'dynamic-reset', request: learningRequest, proposal: curriculum, providerKind: 'local', createdAt: '2026-10-20T00:00:00Z', materials: {}, progress: {} } }, '2026-10-20T00:00:00Z', 'event');
    next.dynamicLearning = dynamic.dynamicLearning;
    await storage.saveSourceDraft('python', 'dynamic:dynamic-reset:rectangle-area:fixture', 'def solve(width, height): return width * height');
    next.settings.appearance = { version: 1, accent: 'violet', motion: false, sounds: { enabled: true, volume: 0.2 } };
    next.aiConsent = { enabled: true, at: '2026-10-21T00:00:00Z', automaticErrors: { enabled: true, at: '2026-10-21T00:00:00Z' } };
    await storage.saveProfile(next);
    await storage.saveSourceDraft('python', lesson.id + ':variant-v1:reset-fixture', 'print("Synthetic reset variant")');
  });
  await page.reload();
  const before = await readRecords(page);
  await page.getByRole('button', { name: 'Сбросить все данные', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Сбросить все данные?', exact: true });
  await expect(dialog).toContainText('Локальный прогресс, черновики и настройки будут удалены');
  await expect(dialog.locator('.sheet-content > p')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Подтвердить полный сброс', exact: true })).toBeDisabled();
  await expect.poll(() => readRecords(page)).toEqual(before);
  await dialog.getByRole('button', { name: 'Отмена', exact: true }).click();
  expect(await readRecords(page)).toEqual(before);
  await page.evaluate(() => localStorage.setItem('unrelated-synthetic-test', 'keep'));
  await confirmReset(page);
  await expect(page.getByRole('heading', { name: 'Что хочешь освоить?', exact: true })).toBeVisible();
  await expect(page.locator('input[type="checkbox"]:checked')).toHaveCount(0);
  const after = await readRecords(page);
  expect(after.version).toBe(before.version + 1);
  expect(after.profile).toEqual({ __codepath_storage_epoch__: expect.any(String) });
  expect(after.drafts).toEqual({});
  expect(await page.evaluate(() => localStorage.getItem('unrelated-synthetic-test'))).toBe('keep');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Что хочешь освоить?', exact: true })).toBeVisible();
  expect(await readRecords(page)).toEqual(after);
  await page.getByRole('button', { name: 'Выберу позже', exact: true }).click();
  await page.goto('/#/settings');
  await expect(page.getByRole('button', { name: 'Тёмная', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.goto('/#/playground/python');
  await expect(page.locator('.monaco-editor .view-lines').first()).toHaveCSS('font-size', '14px');
  await page.getByRole('button', { name: 'Шрифт и вид · настройки редактора', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Размер шрифта редактора', exact: true })).toHaveText('14 px');
  await page.getByText('Дополнительные настройки редактора', { exact: true }).click();
  await expect(page.getByRole('switch', { name: 'Перенос длинных строк', exact: true })).toHaveAttribute('aria-checked', 'true');
});

test('reset stops another synthetic tab and old version clients cannot resurrect drafts', async ({ page, context }) => {
  await seedSyntheticProfile(page);
  const other = await context.newPage();
  await other.goto('/#/playground/python');
  await writePython(other, 'print("Synthetic second-tab draft")');
  await confirmReset(page);
  for (const tab of [page, other]) await expect(tab.getByRole('heading', { name: 'Что хочешь освоить?', exact: true })).toBeVisible();
  await other.reload();
  const records = await readRecords(page);
  expect(records.drafts).toEqual({});
  expect(records.profile).toEqual({ __codepath_storage_epoch__: expect.any(String) });
  expect(await other.evaluate(() => new Promise<string>((resolve) => {
    const request = indexedDB.open('codepath-ai', 1);
    request.onerror = () => resolve(request.error?.name ?? 'error');
    request.onsuccess = () => { request.result.close(); resolve('unexpected success'); };
  }))).toBe('VersionError');
  expect(await readRecords(other)).toEqual(records);
});

test('blocked, denied and aborted synthetic resets report failure without later or partial deletion', async ({ page }) => {
  await seedSyntheticProfile(page);
  const before = await readRecords(page);
  await page.evaluate(() => {
    const original = indexedDB.open.bind(indexedDB);
    indexedDB.open = (name, version) => { if (version) throw new DOMException('Synthetic reset denial', 'SecurityError'); return original(name); };
  });
  await confirmReset(page);
  await expect(page.getByRole('alert')).toContainText('Сброс не выполнен');
  await page.reload();
  expect(await readRecords(page)).toEqual(before);
  await page.evaluate(() => new Promise<void>((resolve) => {
    const request = indexedDB.open('codepath-ai');
    request.onsuccess = () => { (window as unknown as { testBlocker: IDBDatabase }).testBlocker = request.result; resolve(); };
  }));
  await confirmReset(page);
  await expect(page.getByRole('alert')).toContainText('другая вкладка');
  await page.evaluate(() => (window as unknown as { testBlocker: IDBDatabase }).testBlocker.close());
  await page.reload();
  expect(await readRecords(page)).toEqual(before);
  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.clear;
    let clears = 0;
    IDBObjectStore.prototype.clear = function () { if (++clears === 2) throw new DOMException('Synthetic transaction abort', 'AbortError'); return original.call(this); };
  });
  await confirmReset(page);
  await expect(page.getByRole('alert')).toContainText('Сброс не выполнен');
  await page.reload();
  expect(await readRecords(page)).toEqual(before);
  await expect(page.getByRole('heading', { name: 'Ваше пространство', exact: true })).toBeVisible();
});

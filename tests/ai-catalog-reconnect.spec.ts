import { expect, test, type Page } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';
import { readStoredProfile } from './onboarding-helpers';

const catalog = {
  session: 'fixture-setup-session',
  mode: 'local',
  modelId: 'qwen3-4b-q4km',
  engine: 'embedded',
  download: null,
  models: [{ id: 'qwen3-4b-q4km', title: 'Qwen fixture', bytes: 100, installed: true }],
};
const unavailable = 'Не удалось связаться с ИИ. Проверь интернет или выбери другой способ подключения';
const actionFailed = 'Дождись завершения текущего запроса';

async function seedRemoteProfile(page: Page) {
  await page.addInitScript(() => Object.defineProperty(navigator, 'userAgent', {
    configurable: true, value: navigator.userAgent + ' CodePathAndroidRemote/1',
  }));
  await seedSyntheticProfile(page);
}

async function openRemoteAiSettings(page: Page) {
  await page.goto('/#/settings?section=ai');
  await expect(page.getByRole('radio', { name: /На сервере CodePath/ })).toBeVisible();
}

test('a stuck catalog request times out and can be retried without selecting a model', async ({ page }) => {
  // Chromium owns AbortSignal.timeout; keep the same browser implementation,
  // only shorten the known catalog deadline so the fixture is fast.
  await page.addInitScript(() => {
    const timeout = AbortSignal.timeout.bind(AbortSignal);
    AbortSignal.timeout = (ms: number) => timeout(ms === 10000 ? 200 : ms);
  });
  await seedRemoteProfile(page);
  let reads = 0, writes = 0, stalledNetwork = true;
  let release!: () => void;
  const stalled = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/tutor/setup', async route => {
    reads++;
    if (stalledNetwork) {
      await stalled;
      await route.fulfill({ json: catalog }).catch(() => {});
      return;
    }
    await route.fulfill({ json: catalog });
  });
  await page.route('**/api/tutor/setup/select', route => { writes++; return route.fulfill({ json: { mode: catalog.mode, modelId: catalog.modelId } }); });

  try {
    await openRemoteAiSettings(page);
    const warning = page.getByRole('alert').filter({ hasText: unavailable });
    await expect(warning).toBeVisible({ timeout: 4000 });
    const readsBeforeRetry = reads;
    expect(readsBeforeRetry).toBeGreaterThan(0);
    stalledNetwork = false;
    await page.getByRole('button', { name: 'Проверить снова', exact: true }).click();
    await expect.poll(() => reads).toBeGreaterThan(readsBeforeRetry);
    await expect(warning).toHaveCount(0);
    expect(writes).toBe(0);
    expect(new URL(page.url()).hash).toBe('#/settings?section=ai');
  } finally { release(); }
});

test('returning online clears only the catalog warning and does not repeat a failed model action', async ({ page }) => {
  await seedRemoteProfile(page);
  let offline = false;
  let reads = 0, writes = 0;
  await page.route('**/api/tutor/setup', route => {
    reads++;
    return offline ? route.fulfill({ status: 503, json: {} }) : route.fulfill({ json: catalog });
  });
  await page.route('**/api/tutor/setup/select', route => {
    writes++;
    return route.fulfill({ status: 409, json: {} });
  });

  await openRemoteAiSettings(page);
  await expect.poll(() => reads).toBeGreaterThan(0);
  await page.getByRole('radio', { name: /На сервере CodePath/ }).click();
  const warning = page.getByRole('alert').filter({ hasText: unavailable });
  const selectionError = page.getByRole('alert').filter({ hasText: actionFailed });
  await expect(selectionError).toBeVisible();
  expect(writes).toBe(1);

  offline = true;
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(warning).toBeVisible({ timeout: 4000 });
  await expect(selectionError).toBeVisible();
  offline = false;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(warning).toHaveCount(0, { timeout: 4000 });
  await expect(selectionError).toBeVisible();
  expect(writes).toBe(1);
});

test('a late background catalog cannot restore the previously selected model', async ({ page }) => {
  await seedRemoteProfile(page);
  const newModel = 'qwen3-06b-q8';
  const bothModels = [...catalog.models, { id: newModel, title: 'Second fixture', bytes: 200, installed: true }];
  let selectedId = catalog.modelId;
  let holdNext = false, held = false, served = 0;
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/tutor/setup', async route => {
    const captured = { ...catalog, serverSelection: true, models: bothModels, modelId: selectedId };
    if (holdNext) {
      holdNext = false;
      held = true;
      await pending;
      await route.fulfill({ json: captured, headers: { 'X-Fixture-Catalog': 'old' } }).catch(() => {});
    } else {
      await route.fulfill({ json: captured });
      served++;
    }
  });
  await page.route('**/api/tutor/setup/select', async route => {
    const body = route.request().postDataJSON();
    if (body.mode === 'server') {
      selectedId = newModel;
      await route.fulfill({ json: { mode: 'local', modelId: selectedId } });
      return;
    }
    await route.fulfill({ json: { mode: 'api' } });
  });

  try {
    await openRemoteAiSettings(page);
    await expect.poll(() => served).toBeGreaterThan(0);
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    holdNext = true;
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect.poll(() => held).toBe(true);

    await page.getByRole('radio', { name: /На сервере CodePath/ }).click();
    await expect(page.getByText('Подключение проверено', { exact: true })).toBeVisible();
    await expect.poll(async () => (await readStoredProfile(page)).aiSetup?.modelId).toBe(newModel);

    const oldResponse = page.waitForResponse(response => response.headers()['x-fixture-catalog'] === 'old');
    release();
    await (await oldResponse).finished();
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));

    // Selecting an API captures the installed model from the current catalog.
    // A late old snapshot must not put the obsolete model back in the profile.
    await page.getByRole('radio', { name: /Через API/ }).click();
    await page.getByLabel('API-ключ', { exact: true }).fill('synthetic-no-account-key');
    await page.getByRole('button', { name: 'Подключить', exact: true }).click();
    await expect.poll(async () => (await readStoredProfile(page)).aiSetup?.mode).toBe('api');
    const profile = await readStoredProfile(page);
    expect(profile.aiSetup?.modelId).toBe(newModel);
    expect(JSON.stringify(profile)).not.toContain('synthetic-no-account-key');
  } finally { release(); }
});

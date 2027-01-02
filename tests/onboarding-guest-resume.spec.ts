import { expect, test, type Page } from '@playwright/test';
import { finishAvailableGuestSetup, readStoredProfile } from './onboarding-helpers';

const start = (page: Page) => page.getByRole('button', { name: 'Начать настройку', exact: true });
const next = (page: Page) => page.getByRole('button', { name: 'Продолжить', exact: true });
const group = (page: Page) => page.getByRole('button', { name: 'Группа: ИИ и данные', exact: true });
const python = (page: Page) => page.getByRole('button', { name: 'Python', exact: true });
const closeSettings = (page: Page) => page.getByRole('link', { name: 'Закрыть', exact: true });
const draftSaved = (page: Page) => page.getByRole('status').filter({ hasText: 'Все изменения сохранены' });

async function holdSyntheticProfileWrites(page: Page) {
  // A normal IndexedDB transaction, not an app/storage mock. The sentinel
  // is only read; this emulates a slow write and never changes test data.
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const scope = window as Window & { releaseFixtureProfile?: () => void };
    const request = indexedDB.open('codepath-ai');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const transaction = db.transaction('profile', 'readwrite');
      transaction.oncomplete = transaction.onabort = () => db.close();
      transaction.onerror = () => reject(transaction.error);
      let released = false;
      scope.releaseFixtureProfile = () => { released = true; delete scope.releaseFixtureProfile; };
      const deadline = performance.now() + 8_000;
      const keepOpen = () => {
        const read = transaction.objectStore('profile').get('onboarding-e2e-lock');
        read.onsuccess = () => {
          if (!released && performance.now() < deadline) keepOpen();
          resolve();
        };
      };
      keepOpen();
    };
  }));
  return () => page.evaluate(() => (window as Window & { releaseFixtureProfile?: () => void }).releaseFixtureProfile?.());
}

test.use({ serviceWorkers: 'block' });

test.beforeEach(async ({ context, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await context.route('**/*', route => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin !== origin) return route.abort('blockedbyclient');
    if (!url.pathname.startsWith('/api/')) return route.continue();
    if (request.method() !== 'GET') return route.fulfill({ status: 405, json: { error: 'No API writes in the onboarding guest fixture' } });
    if (url.pathname === '/api/accounts/config' || url.pathname === '/api/accounts/me') {
      return route.fulfill({ json: { configured: false, user: null, csrf: null } });
    }
    if (url.pathname === '/api/tutor/status' && url.searchParams.get('model') === 'auto') {
      return route.fulfill({ json: { available: true, configured: true, providerKind: 'local', engine: 'cloudflare', model: 'auto', state: 'configured', session: 'synthetic-guest-tutor' } });
    }
    return route.fulfill({ status: 404, json: { error: 'Unmodeled request in the onboarding guest fixture' } });
  });
});

test('local home preview preserves unfinished onboarding when the tutor is unavailable', async ({ page }) => {
  await page.route('**/api/tutor/status*', route => route.fulfill({ status: 502 }));
  await page.goto('/');
  await start(page).click();
  await group(page).click();
  await next(page).click();
  await python(page).click();
  await next(page).click();
  await expect(page.getByRole('button', { name: 'Проверить снова' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Завершить настройку' })).toBeDisabled();
  await expect(page.locator('.setup-main a[href^="#/settings"]')).toHaveCount(0);
  const before = await readStoredProfile(page);
  await page.goto('/?preview=home#/');
  await expect(page.locator('main[data-page="home"] .interest-home-card h2')).toHaveText('Python');
  await expect(page.locator('.topbar-settings')).toBeVisible();
  await page.reload();
  await expect(page.locator('.interest-home')).toBeVisible();
  const after = await readStoredProfile(page);
  expect(after.onboardingDraft).toEqual(before.onboardingDraft);
  expect(after.learningPreferences.onboarding).toBeNull();
  expect(after.aiSetup).toEqual(before.aiSetup);
  expect(after.aiConsent).toEqual(before.aiConsent);
  await page.goto('/#/');
  await expect(page.locator('.setup-main')).toHaveAttribute('data-step', 'ai');
});

test('first-time guest can visit settings and reopen the tab without losing onboarding choices', async ({ page, context }) => {
  await page.goto('/');
  await start(page).click();
  await expect(group(page)).toBeVisible();
  const release = await holdSyntheticProfileWrites(page);
  try {
    await group(page).click();
    await expect(page.getByRole('status').filter({ hasText: 'Сохраняем…' })).toBeVisible();
    await expect(next(page)).toBeDisabled();
  } finally {
    await release();
  }
  await expect(draftSaved(page)).toBeVisible();
  await page.reload();
  await expect(group(page)).toHaveAttribute('aria-pressed', 'true');
  await next(page).click();
  await python(page).click();
  await page.getByRole('button', { name: 'Любой язык', exact: true }).click();
  await page.getByRole('textbox', { name: 'Название', exact: true }).fill('Zig fixture');
  await page.getByRole('button', { name: 'Добавить', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Настройки', exact: true })).toHaveCount(0);
  await page.goto('/#/settings?from=onboarding');
  await expect(page.getByRole('heading', { name: 'Ваше пространство', exact: true })).toBeVisible();
  await closeSettings(page).click();
  await expect(page.getByRole('heading', { name: 'Какие языки изучать?', exact: true })).toBeVisible();
  await expect(python(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Zig fixture', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(draftSaved(page)).toBeVisible();
  const releaseStep = await holdSyntheticProfileWrites(page);
  try {
    await next(page).click();
    await expect(page.getByRole('status').filter({ hasText: 'Сохраняем…' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Как подключим помощника?', exact: true })).toHaveCount(0);
  } finally {
    await releaseStep();
  }
  await expect(page.getByRole('heading', { name: 'Как подключим помощника?', exact: true })).toBeVisible();
  await expect(draftSaved(page)).toBeVisible();
  await page.close();

  const reopened = await context.newPage();
  await reopened.goto('/');
  await expect(reopened.getByRole('heading', { name: 'Как подключим помощника?', exact: true })).toBeVisible();
  const unfinished = await readStoredProfile(reopened);
  expect(unfinished.onboardingDraft?.interests).toEqual(expect.arrayContaining([
    { kind: 'language', languageId: 'python' }, expect.objectContaining({ kind: 'custom', title: 'Zig fixture' }),
  ]));
  expect(unfinished.learningPreferences?.onboarding).toBeNull();
  expect(unfinished.learningPreferences?.interests).toEqual([]);
  expect(unfinished.selectedCourseId).toBeNull();

  await finishAvailableGuestSetup(reopened);
  await expect(reopened.locator('main[data-page="home"]')).toBeVisible();
  await expect.poll(async () => (await readStoredProfile(reopened)).learningPreferences?.onboarding?.status).toBe('completed');
  await reopened.reload();
  await expect(reopened.locator('main[data-page="home"]')).toBeVisible();
  const complete = await readStoredProfile(reopened);
  expect(complete.onboardingDraft).toBeUndefined();
  expect(complete.learningPreferences?.interests).toEqual(unfinished.onboardingDraft?.interests);
  expect(complete.selectedCourseId).toBe('python-basics');
});

test('first-time guest reset requires confirmation and intentionally discards the onboarding draft', async ({ page }) => {
  await page.goto('/');
  await start(page).click();
  await group(page).click();
  await next(page).click();
  await python(page).click();
  await expect(page.getByRole('link', { name: 'Настройки', exact: true })).toHaveCount(0);
  const reset = page.getByRole('button', { name: 'Сбросить все данные', exact: true });
  const dialog = page.getByRole('dialog', { name: 'Сбросить все данные?', exact: true });
  const confirm = dialog.getByRole('button', { name: 'Подтвердить полный сброс', exact: true });
  await page.goto('/#/settings?from=onboarding');
  await reset.click();
  await expect(confirm).toBeDisabled();
  await dialog.getByRole('button', { name: 'Отмена', exact: true }).click();
  await closeSettings(page).click();
  await expect(python(page)).toHaveAttribute('aria-pressed', 'true');

  await page.goto('/#/settings?from=onboarding');
  await reset.click();
  await dialog.getByRole('textbox', { name: 'Введи СБРОС для подтверждения', exact: true }).fill('СБРОС');
  await confirm.click();
  await expect(start(page)).toBeVisible();
  await page.reload();
  await start(page).click();
  await expect(page.locator('.language-group-card[aria-pressed="true"]')).toHaveCount(0);
  await group(page).click();
  await next(page).click();
  await expect(python(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(next(page)).toBeDisabled();
});

test('first-time guest can continue in memory without a false saved indication', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'indexedDB', { get() { throw new DOMException('Synthetic storage denial', 'SecurityError'); } });
  });
  await page.goto('/');
  await start(page).click();
  await group(page).click();
  await next(page).click();
  await python(page).click();
  await next(page).click();
  await expect(page.getByRole('heading', { name: 'Как подключим помощника?', exact: true })).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: 'Не удалось сохранить данные' })).toBeVisible();
  await expect(draftSaved(page)).not.toBeVisible();
  await finishAvailableGuestSetup(page);
  await expect(page.locator('main[data-page="home"]')).toBeVisible();
  await page.reload();
  await expect(start(page)).toBeVisible();
});

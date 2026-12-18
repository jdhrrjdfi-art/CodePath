import { expect, test } from '@playwright/test';
import { mockAiSetup, readStoredProfile } from './onboarding-helpers';

test.use({ serviceWorkers: 'block', reducedMotion: 'reduce' });

test('Back while the final AI choice saves leaves setup editable instead of completing the old choice', async ({ page, context, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { configured: false, user: null, csrf: null } });
    return route.continue();
  });
  await mockAiSetup(page);
  await page.goto('/');
  const next = page.locator('.setup-actions-inner button');
  await page.locator('.welcome-copy button').click();
  await page.locator('.language-group-card').first().click();
  await next.click();
  await page.getByRole('button', {name:'Python', exact:true}).click();
  await next.click();
  await expect(page.locator('[data-step="ai"]').first()).toBeVisible();
  await expect(next).toBeEnabled();

  // Hold one normal read/write transaction open in this throwaway browser profile.
  // The user's final click then waits for IndexedDB exactly as on a busy device.
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const r = indexedDB.open('codepath-ai');
    r.onerror = () => reject(r.error);
    r.onsuccess = () => {
      const db = r.result;
      const tx = db.transaction('profile', 'readwrite');
      tx.oncomplete = tx.onabort = () => db.close();
      let held = true;
      (window as Window & { releaseSetupWrite?: () => void }).releaseSetupWrite = () => { held = false; };
      const limit = performance.now() + 12000;
      const tick = () => {
        const read = tx.objectStore('profile').get('setup-test-sentinel');
        read.onsuccess = () => { resolve(); if (held && performance.now() < limit) tick(); };
      };
      tick();
    };
  }));
  try {
    await next.click();
    await expect(next).toBeDisabled();
    await page.goBack();
    await expect(page.locator('main[data-step="interests"]')).toBeVisible();
  } finally {
    await page.evaluate(() => (window as Window & { releaseSetupWrite?: () => void }).releaseSetupWrite?.());
  }
  // A subsequent committed step waits for the prior writes, not a guessed delay.
  await expect.poll(async () => (await readStoredProfile(page)).onboardingDraft?.step).toBe('interests');
  await expect(next).toBeEnabled();
  const js = page.getByRole('button', { name: 'JavaScript', exact: true });
  await js.click({timeout:3000});
  await expect(js).toHaveAttribute('aria-pressed', 'true');
  await next.click();
  await next.click();
  await expect(page.locator('main[data-page="home"]')).toBeVisible();
  const stored = await readStoredProfile(page);
  expect(stored.learningPreferences?.interests).toEqual(expect.arrayContaining([{kind:'language',languageId:'javascript'}]));
});
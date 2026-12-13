import { expect, test } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';

test.use({ video: 'on' });

test('startup preview completes the CodePath sequence and honors reduced motion', async ({ page }) => {
  await seedSyntheticProfile(page);
  await page.goto('/?preview=startup#/settings');
  const intro = page.getByRole('dialog', { name: 'Добро пожаловать в CodePath' });
  await expect(intro).toBeVisible();
  await expect(intro.locator('.startup-mark .codepath-emblem')).toBeVisible();
  await expect(intro.locator('.startup-arc')).toBeVisible();
  await expect(intro.locator('.startup-particles i')).toHaveCount(4);
  const duration=await intro.locator('.startup-arc').evaluate(element=>getComputedStyle(element).animationDuration);
  expect(Number.parseFloat(duration)).toBeGreaterThanOrEqual(5.4);
  await expect(intro.getByRole('button', { name: 'Пропустить заставку' })).toHaveCount(0);
  await expect.poll(async () => Number.parseFloat(await intro.locator('.startup-mark .codepath-emblem path').first().evaluate(path => getComputedStyle(path).strokeDashoffset))).toBe(0);
  await page.screenshot({ path: 'test-results/startup-preview-full-composition.png' });
  await expect(intro).toHaveAttribute('data-phase', 'leaving', { timeout: 7000 });
  await expect(intro).toHaveCount(0, { timeout: 8000 });
  await expect(page.locator('.settings-page')).toBeVisible();
  await page.screenshot({ path: 'test-results/startup-preview-after-transition.png' });

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await expect(page.getByRole('dialog', { name: 'Добро пожаловать в CodePath' })).toHaveCount(0);
});

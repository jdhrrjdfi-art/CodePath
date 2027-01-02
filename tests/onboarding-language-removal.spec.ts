import { test, expect } from '@playwright/test';
import { mockAiSetup, readStoredProfile } from './onboarding-helpers';

test('quick keyboard selection during custom-language removal survives reloading onboarding', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await mockAiSetup(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Начать настройку', exact: true }).press('Enter');
  await page.getByRole('button', { name: 'Продолжить', exact: true }).press('Enter');
  await page.getByRole('button', { name: 'Любой язык', exact: true }).press('Enter');
  const name = page.getByRole('textbox', { name: 'Название' });
  await name.fill('TestLang');
  await name.press('Enter');
  const custom = page.getByRole('button', { name: 'TestLang', exact: true });
  await expect(custom).toBeVisible();
  // Pause only the outgoing animation to exercise the two real keyboard actions
  // deterministically, regardless of frame rate.
  await page.evaluate(() => {
    const original = Element.prototype.animate;
    Element.prototype.animate = function (...args) {
      const animation = original.apply(this, args);
      if (this instanceof HTMLElement && this.dataset.removing === 'true') {
        animation.pause();
        Object.assign(window, { finishChoiceExit: () => animation.finish() });
      }
      return animation;
    };
  });
  await custom.press('Enter');
  await expect(page.getByRole('button', { name: 'Любой язык', exact: true })).toBeFocused();
  const python = page.getByRole('button', { name: 'Python', exact: true });
  await python.press('Enter');
  await page.evaluate(() => (window as Window & { finishChoiceExit: () => void }).finishChoiceExit());
  await expect(custom).toHaveCount(0);
  await expect(python).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await readStoredProfile(page)).onboardingDraft?.interests).toEqual([{ kind: 'language', languageId: 'python' }]);
  await page.reload();
  await expect(python).toHaveAttribute('aria-pressed', 'true');
  await expect(custom).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Продолжить', exact: true })).toBeEnabled();
});

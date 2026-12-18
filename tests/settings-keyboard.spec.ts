import { expect, test } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';
import { readStoredProfile } from './onboarding-helpers';

test('typing a multi-digit lesson duration in a closed Select keeps the full prefix', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSyntheticProfile(page);
  await page.goto('/#/settings?section=lesson-length');
  const duration = page.getByRole('combobox', { name: 'Время на одно занятие', exact: true });
  await expect(duration).toHaveAttribute('aria-expanded', 'false');
  await duration.focus();

  await page.keyboard.type('15');
  await expect(duration).toHaveAttribute('aria-expanded', 'true');
  const fifteen = page.getByRole('option', { name: '15 мин', exact: true });
  await expect(fifteen).toHaveAttribute('data-highlighted', 'true');
  await page.keyboard.press('Enter');

  await expect(duration).toHaveText('15 мин');
  await expect(duration).toBeFocused();
  await expect.poll(async () => (await readStoredProfile(page)).settings.lessonMinutes).toBe(15);
  await page.reload();
  await expect(duration).toHaveText('15 мин');
});

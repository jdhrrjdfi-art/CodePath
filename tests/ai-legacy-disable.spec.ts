import { expect, test } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';
import { readStoredProfile } from './onboarding-helpers';

test('a learner with legacy AI consent can turn off the tutor and explicitly reconnect', async ({ page }) => {
  let prompts = 0;
  await page.context().route('**/api/tutor/status*', route => route.fulfill({ json: {
    available: true, session: 'fixture-session', providerKind: 'cloud', engine: 'cloudflare', model: 'auto', budgetApplies: true,
  } }));
  await page.context().route('**/api/tutor', route => { prompts++; return route.fulfill({ status: 500, json: {} }); });
  await seedSyntheticProfile(page);
  await page.goto('/#/settings?section=ai');
  const ai = page.locator('#ai-settings');
  expect((await readStoredProfile(page)).aiSetup).toBeUndefined();
  await ai.getByRole('button', { name: 'Отключить ИИ', exact: true }).click();
  await expect.poll(async () => (await readStoredProfile(page)).aiConsent?.enabled, { timeout: 4000 }).toBe(false);
  await page.reload();
  await expect(ai.getByRole('button', { name: 'Отключить ИИ', exact: true })).toHaveCount(0);
  await ai.getByRole('button', { name: 'Подключить', exact: true }).click();
  await expect(ai.getByText('Подключено', { exact: true })).toBeVisible();
  const saved = await readStoredProfile(page);
  expect(saved.aiConsent?.enabled).toBe(true);
  expect(saved.aiSetup?.mode).toBe('api');
  expect(prompts).toBe(0);
});

import { expect, test } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';

test('Cloudflare mode reports connection and handles quota without fallback', async ({ page }) => {
  let requests = 0;
  await page.route('**/api/tutor/status', route => route.fulfill({ json: { available: true, configured: true, providerKind: 'cloud', engine: 'cloudflare', model: '@cf/qwen/qwen3-30b-a3b-fp8', state: 'configured', session: 'synthetic-session' } }));
  await page.route('**/api/tutor', route => { requests++; return route.fulfill({ status: 429, json: { error: 'Квота провайдера недоступна. Подготовленные задания и проверки работают без ИИ.' } }); });
  await page.route('**/api/tutor/setup',route=>route.fulfill({json:{models:[],mode:'local',modelId:null,session:'synthetic-setup'}}));
  await seedSyntheticProfile(page); await page.goto('/#/settings?section=ai');
  const serverMode = page.getByRole('radio', { name: /На сервере/ });
  await serverMode.check();
  await expect(serverMode).toBeChecked();
  await page.getByRole('button', { name: 'Подключить', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Подключено', exact: true })).toBeEnabled();
  await page.goto('/#/skills/python');
  await page.getByRole('textbox', { name: 'Твой вопрос', exact: true }).fill('Объясни переменные');
  await expect(page.getByRole('button', { name: 'Отправить наставнику', exact: true })).toBeEnabled();
  expect(requests).toBe(0);
  await page.getByRole('button', { name: 'Отправить наставнику', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Квота провайдера недоступна');
  expect(requests).toBe(1);
  await expect(page.locator('.tutor-answer')).toHaveCount(0);
});

test('Cloudflare without credentials remains disconnected on mobile and starts no inference', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let requests = 0;
  await page.route('**/api/tutor/status', route => route.fulfill({ json: { available: false, configured: false, providerKind: 'cloud', engine: 'cloudflare', state: 'not-configured', session: null } }));
  await page.route('**/api/tutor', route => { requests++; return route.abort(); });
  await page.route('**/api/tutor/setup',route=>route.fulfill({json:{models:[],mode:'local',modelId:null,session:'synthetic-setup'}}));
  await seedSyntheticProfile(page); await page.goto('/#/settings?section=ai');
  const serverMode = page.getByRole('radio', { name: /На сервере/ });
  await serverMode.check();
  await expect(serverMode).toBeChecked();
  await expect(page.getByRole('button', { name: 'Подключить', exact: true })).toBeDisabled();
  await page.goto('/#/skills/python');
  await expect(page.getByRole('textbox', { name: 'Твой вопрос', exact: true })).toHaveCount(0);
  await expect(page.locator('.ai-connection')).toHaveCount(0);
  expect(requests).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

import { expect, test } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';

test('Cloudflare is labelled honestly, requires consent and handles quota without fallback', async ({ page }) => {
  let requests = 0;
  await page.route('**/api/tutor/status', route => route.fulfill({ json: { available: true, configured: true, providerKind: 'cloud', engine: 'cloudflare', model: '@cf/qwen/qwen3-30b-a3b-fp8', state: 'configured', session: 'synthetic-session' } }));
  await page.route('**/api/tutor', route => { requests++; return route.fulfill({ status: 429, json: { error: 'Квота провайдера недоступна. Подготовленные задания и проверки работают без ИИ.' } }); });
  await page.route('**/api/tutor/setup',route=>route.fulfill({json:{models:[],mode:'local',modelId:null,session:'synthetic-setup'}}));
  await seedSyntheticProfile(page); await page.goto('/#/settings?section=ai');
  await expect(page.locator('.ai-connection [role="status"]')).toHaveText('Настроено: облачная модель · Cloudflare Workers AI');
  await expect(page.getByText(/действительность ключа, доступность и квота проверяются при отправке/)).toBeVisible();
  await page.getByRole('checkbox', { name: /Разрешаю ИИ-обработку/ }).uncheck();
  await page.goto('/#/skills/python');
  await expect(page.locator('.ai-connection')).toHaveCount(0);
  await page.getByRole('textbox', { name: 'Твой вопрос', exact: true }).fill('Объясни переменные');
  await expect(page.getByRole('button', { name: 'Отправить наставнику', exact: true })).toBeDisabled();
  expect(requests).toBe(0);
  await page.goto('/#/settings?section=ai');
  await page.getByRole('checkbox', { name: /Разрешаю ИИ-обработку/ }).check();
  await page.goto('/#/skills/python');
  await page.getByRole('textbox', { name: 'Твой вопрос', exact: true }).fill('Объясни переменные');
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
  await expect(page.getByText('ИИ-наставник пока не подключён', { exact: true })).toBeVisible();
  await expect(page.getByText(/Проверь CLOUDFLARE_API_TOKEN/)).toBeVisible();
  await page.goto('/#/skills/python');
  await expect(page.getByRole('textbox', { name: 'Твой вопрос', exact: true })).toHaveCount(0);
  await expect(page.locator('.ai-connection')).toHaveCount(0);
  expect(requests).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

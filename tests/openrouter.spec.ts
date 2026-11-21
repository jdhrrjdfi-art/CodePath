import { expect, test } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';

test('OpenRouter uses an honest configured label, consent and manual submission; quota does not replace learning', async ({ page }) => {
  const requests: Record<string, unknown>[] = [];
  await page.route('**/api/tutor/status', route => route.fulfill({ json: { available: true, configured: true, providerKind: 'cloud', engine: 'openrouter', model: 'google/gemma-4-31b-it:free', state: 'configured', session: 'synthetic-session' } }));
  await page.route('**/api/tutor', route => {
    requests.push(route.request().postDataJSON());
    return route.fulfill({ status: 429, json: { error: 'Квота провайдера недоступна. Подготовленные задания и проверки работают без ИИ.' } });
  });
  await seedSyntheticProfile(page);
  await page.goto('/#/settings?section=ai');
  await expect(page.locator('.ai-connection [role="status"]')).toHaveText('Настроено: облачная модель · OpenRouter');
  await expect(page.getByText(/действительность ключа, доступность и квота проверяются при отправке/)).toBeVisible();
  await page.getByRole('checkbox', { name: /Разрешаю ИИ-обработку/ }).uncheck();
  await page.goto('/#/skills/python');
  await expect(page.locator('.ai-connection')).toHaveCount(0);
  await page.getByRole('textbox', { name: 'Твой вопрос', exact: true }).fill('Объясни переменные');
  await expect(page.getByRole('button', { name: 'Отправить наставнику', exact: true })).toBeDisabled();
  expect(requests).toHaveLength(0);
  await page.goto('/#/settings?section=ai');
  await page.getByRole('checkbox', { name: /Разрешаю ИИ-обработку/ }).check();
  await page.goto('/#/skills/python');
  await page.getByRole('textbox', { name: 'Твой вопрос', exact: true }).fill('Объясни переменные');
  await page.getByRole('button', { name: 'Отправить наставнику', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Квота провайдера недоступна');
  expect(requests).toHaveLength(1);
  expect(requests[0].facts).toEqual([]); expect(requests[0].goal).toBeUndefined();
  await expect(page.locator('.tutor-answer')).toHaveCount(0);
  await expect(page.getByRole('article', { name: 'Сохранять значения в переменных', exact: true }).getByRole('button')).toBeEnabled();
});

test('missing OpenRouter key is not presented as an OpenAI connection or working model', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/api/tutor/status', route => route.fulfill({ json: { available: false, configured: false, providerKind: 'cloud', engine: 'openrouter', state: 'not-configured', session: null } }));
  await seedSyntheticProfile(page); await page.goto('/#/skills/python');
  await expect(page.locator('.tutor-panel [role="status"]')).toContainText('Помощник не подключён');
  await expect(page.getByRole('textbox', { name: 'Твой вопрос', exact: true })).toHaveCount(0);
  await page.getByRole('link', { name: 'Настройки ИИ', exact: true }).click();
  await expect(page.locator('.ai-connection [role="status"]')).toHaveText('ИИ-наставник пока не подключён');
  await expect(page.getByText(/Вставь ключ в OPENROUTER_API_KEY/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

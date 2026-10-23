import { test, expect } from '@playwright/test';
import { seedSyntheticProfile, writePython } from './controls-helpers';
import { readStoredProfile } from './onboarding-helpers';

test('settings shows the embedded model becoming ready without sending a prompt', async ({ page }) => {
  let checks = 0;
  let prompts = 0;
  await page.route('**/api/tutor/status', route => route.fulfill({ json: ++checks === 1
    ? { available: false, configured: true, providerKind: 'local', engine: 'embedded', state: 'model-loading', session: null }
    : { available: true, configured: true, providerKind: 'local', engine: 'embedded', state: 'model-visible', session: 'synthetic-session' } }));
  await page.route('**/api/tutor', route => { prompts++; return route.fulfill({ status: 500, json: { error: 'Unexpected request' } }); });
  await seedSyntheticProfile(page);
  const connection = page.locator('.settings-page .ai-connection');
  await expect(connection).toContainText('Подключение: локальная модель');
  expect(checks).toBeGreaterThanOrEqual(2);
  expect(prompts).toBe(0);
});

test('local model UI contract: explicit error context, source label, no authority to pass tests and no auto-send', async ({ page }) => {
  const sent: Record<string, any>[] = [];
  await page.route('**/api/tutor/status', route => route.fulfill({ json: { available: true, configured: true, providerKind: 'local', state: 'model-visible', session: 'synthetic-session' } }));
  await page.route('**/api/tutor', route => {
    sent.push(route.request().postDataJSON());
    return route.fulfill({ json: { source: 'external-model', providerKind: 'local', text: 'Ответ тестового контракта локального адаптера. Не живая модель.', recommendations: [] } });
  });
  await seedSyntheticProfile(page);
  await page.goto('/#/learn/python-first-program/practice');
  await writePython(page, 'print(1 + )');
  await page.getByRole('button', { name: 'Проверить', exact: true }).click();
  await expect(page.getByRole('alert', { name: 'Ошибка выполнения Python', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Объясни ошибку · ИИ', exact: true }).click();
  await expect(page.locator('.ai-connection [role="status"]')).toContainText('локальная модель');
  expect(sent).toHaveLength(0);
  await page.getByRole('checkbox', { name: /Разрешаю ИИ-обработку/ }).uncheck();
  await page.getByRole('checkbox', { name: /Отправить условие, текущий код/ }).check();
  await expect(page.getByRole('button', { name: 'Отправить наставнику', exact: true })).toBeDisabled();
  await page.getByRole('checkbox', { name: /Разрешаю ИИ-обработку/ }).check();
  await page.getByRole('button', { name: 'Отправить наставнику', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Ответ ИИ · локальная модель', exact: true })).toBeVisible();
  expect(sent[0].exercise.code).toBe('print(1 + )');
  expect(sent[0].exercise.error).toContain('SyntaxError');
  expect(sent[0].goal).toBeUndefined(); expect(sent[0].facts).toEqual([]);
  expect((await readStoredProfile(page)).attempts.at(-1)!.passed).toBe(false);
  await page.getByRole('checkbox', { name: /Разрешаю ИИ-обработку/ }).uncheck();
  await expect(page.getByRole('heading', { name: 'Ответ ИИ · локальная модель', exact: true })).toHaveCount(0);
});

test('missing local model offers a real status retry without generation or a fake answer', async ({ page }) => {
  let ready = false;
  let generations = 0;
  await page.route('**/api/tutor/status', route => route.fulfill({ json: { available: ready, configured: true, providerKind: 'local', state: ready ? 'model-visible' : 'model-missing', session: ready ? 'synthetic-session' : null } }));
  await page.route('**/api/tutor', route => { generations++; return route.fulfill({ status: 502, json: { error: 'Не подключено' } }); });
  await seedSyntheticProfile(page); await page.goto('/#/skills/python');
  await expect(page.getByText('ИИ-наставник пока не подключён', { exact: true })).toBeVisible();
  await expect(page.getByText(/Выбранная в настройках сервера модель не найдена/)).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Твой вопрос', exact: true })).toHaveCount(0);
  ready = true;
  await page.getByRole('button', { name: 'Проверить подключение', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Твой вопрос', exact: true })).toBeVisible();
  expect(generations).toBe(0);
  await expect(page.getByRole('article', { name: 'Сохранять значения в переменных', exact: true }).getByRole('button')).toBeEnabled();
});

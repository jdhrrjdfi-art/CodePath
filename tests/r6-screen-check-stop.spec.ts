import { expect, test } from '@playwright/test';
import { executionLanguages } from '../src/content/execution-contract.mjs';
import { seedSyntheticProfile } from './controls-helpers';

test('stopping a screen code check does not mark the answer wrong and the check can be retried', async ({ page }) => {
  const id = '00000000-0000-4000-8000-000000000011';
  let mode: 'running' | 'wrong' | 'right' = 'running';
  let polls = 0;
  await page.route('**/api/**', route => route.fulfill({status: 503, json: {}}));
  await page.route('**/api/tutor/status*', route => route.fulfill({json: {available: true, session: 'synthetic-session', providerKind: 'cloud'}}));
  await page.route('**/api/tutor/executions', route => route.fulfill({json: route.request().method() === 'POST'
    ? { id, receipt: id + id }
    : { session: 'synthetic-screen-check', languages: executionLanguages.map(item => ({ ...item, available: item.id === 'python' })) }}));
  await page.route('**/api/tutor/executions/' + id, route => {
    if (route.request().method() === 'DELETE') return route.fulfill({json: {}});
    polls++;
    return route.fulfill({json: mode === 'running' ? {state: 'running'} : {
      state: 'completed', result: { status: 'success', stdout: mode === 'right' ? 'Привет, мир!\n' : 'Привет!\n', stderr: '', exitCode: 0 },
    }});
  });
  await seedSyntheticProfile(page);
  await page.goto('/#/screens');
  await page.getByRole('button', { name: 'Открыть пример без ИИ', exact: true }).click();
  const code = page.locator('[data-screen-block="code"]'), check = page.locator('[data-screen-block="check"]');
  const submit = check.getByRole('button', { name: 'Проверить код', exact: true });
  await expect(code.getByRole('button', { name: 'Запустить', exact: true })).toBeEnabled();
  await submit.click();
  await expect.poll(() => polls).toBeGreaterThan(0);
  await code.getByRole('button', { name: 'Остановить', exact: true }).click();
  await expect(submit).toBeEnabled();
  await expect(page.locator('[data-screen-block="output"]').getByRole('log')).toContainText('Выполнение остановлено');
  await expect(check.getByRole('status')).toHaveCount(0, {timeout: 2500});
  await expect(page.locator('.screen-facts')).toContainText('Реальные проверки: 0');

  mode = 'wrong'; await submit.click();
  await expect(check.getByRole('status')).toContainText('Проверка не пройдена');
  await expect(page.locator('.screen-facts')).toContainText('с ошибкой: 1');
  mode = 'right'; await submit.click();
  await expect(check.getByRole('status')).toContainText('Вывод совпал с условием');
  await expect(page.locator('.screen-facts')).toContainText('Реальные проверки: 2 · пройдено: 1 · с ошибкой: 1');
});
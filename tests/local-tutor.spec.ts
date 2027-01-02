import { test, expect } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';
import { readStoredProfile } from './onboarding-helpers';

test('the tutor becomes usable once the embedded model loads, without sending a question', async ({ page }) => {
  await seedSyntheticProfile(page);
  let ready = false, checks = 0, prompts = 0;
  await page.route('**/api/tutor/status', route => {
    checks++;
    return route.fulfill({ json: { available: ready, configured: true, providerKind: 'local', engine: 'embedded',
      state: ready ? 'model-visible' : 'model-loading', session: ready ? 'synthetic-session' : null } });
  });
  await page.route('**/api/tutor', route => { prompts++; return route.fulfill({ status: 500, json: {} }); });
  await page.goto('/#/skills/python');
  const tutor = page.locator('.tutor-panel');
  await expect.poll(() => checks).toBeGreaterThan(0);
  await expect(tutor.getByRole('textbox', { name: 'Твой вопрос' })).toHaveCount(0);
  const previous = checks;
  ready = true;
  await expect(tutor.getByRole('textbox', { name: 'Твой вопрос' })).toBeVisible();
  expect(checks).toBeGreaterThan(previous);
  expect(prompts).toBe(0);
});

test('local model UI contract: explicit error context, source label, no authority to pass tests and no auto-send', async ({ page }) => {
  const sent: Record<string, any>[] = [];
  await page.context().route('**/api/tutor/status', route => route.fulfill({ json: { available: true, configured: true, providerKind: 'local', state: 'model-visible', session: 'synthetic-session' } }));
  await page.route('**/api/tutor', route => {
    sent.push(route.request().postDataJSON());
    return route.fulfill({ json: { source: 'external-model', providerKind: 'local', text: 'Ответ тестового контракта локального адаптера. Не живая модель.', recommendations: [] } });
  });
  await seedSyntheticProfile(page);
  await page.goto('/#/learn/python-first-program/practice');
  const editor = page.locator('.monaco-editor');
  await editor.locator('.view-lines').first().click();
  await page.keyboard.press('Control+a');
  await page.keyboard.insertText('print(1 + )');
  await expect(editor.locator('.view-line')).toHaveText('print(1 + )');
  await page.getByRole('button', { name: 'Проверить', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Давай я помогу?', exact: true })).toBeVisible();
  expect(sent).toHaveLength(0);
  await page.getByRole('button', { name: 'Да, подскажи', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Ответ ИИ · локальная модель', exact: true })).toBeVisible();
  expect(sent).toHaveLength(1);
  expect(sent[0].exercise.code).toBe('print(1 + )');
  expect(sent[0].exercise.error).toContain('SyntaxError');
  expect(sent[0].goal).toBeUndefined(); expect(sent[0].facts).toEqual([]);
  expect((await readStoredProfile(page)).attempts.at(-1)!.passed).toBe(false);
  const other = await page.context().newPage();
  await other.goto('/#/settings?section=ai');
  await other.getByRole('button', { name: 'Отключить ИИ', exact: true }).click();
  await expect.poll(async () => (await readStoredProfile(other)).aiConsent?.enabled).toBe(false);
  await other.close();
  await expect(page.getByRole('heading', { name: 'Ответ ИИ · локальная модель', exact: true })).toHaveCount(0);
});

test('missing local model offers a real status retry without generating an answer', async ({ page }) => {
  await seedSyntheticProfile(page);
  let ready = false, reads = 0, generations = 0;
  await page.route('**/api/tutor/status', route => {
    reads++;
    return route.fulfill({ json: { available: ready, configured: true, providerKind: 'local', state: ready ? 'model-visible' : 'model-missing', session: ready ? 'synthetic-session' : null } });
  });
  await page.route('**/api/tutor', route => { generations++; return route.fulfill({ status: 502, json: {} }); });
  await page.goto('/#/skills/python');
  const tutor = page.locator('.tutor-panel');
  const gate = page.getByRole('heading', { name: 'Подключи ИИ, чтобы начать занятие', exact: true });
  await expect(gate).toBeVisible();
  await expect.poll(() => reads).toBeGreaterThan(0);
  await expect(tutor.getByRole('textbox', { name: 'Твой вопрос' })).toHaveCount(0);
  const retry = page.getByRole('button', { name: 'Проверить снова', exact: true });
  await expect(retry).toBeVisible();
  const previous = reads;
  ready = true;
  await retry.click();
  await expect(tutor.getByRole('textbox', { name: 'Твой вопрос' })).toBeVisible();
  expect(reads).toBeGreaterThan(previous);
  expect(generations).toBe(0);
  await expect(tutor.locator('.tutor-answer')).toHaveCount(0);
  await expect(page.getByRole('article', { name: 'Сохранять значения в переменных', exact: true }).getByRole('button')).toBeEnabled();
});

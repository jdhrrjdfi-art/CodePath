import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readRecords, seedSyntheticProfile } from './controls-helpers';
import { readStoredProfile,mockAiSetup } from './onboarding-helpers';
test.beforeEach(async({page})=>{await mockAiSetup(page);await page.route('**/api/accounts/config',route=>route.fulfill({json:{configured:false}}));});

const proposal = { summary: 'Предложение контролируемого UI-контракта. Не живая модель.', explanationStyle: 'step-by-step', targetSkillId: 'python.files',
  steps: [{ skillId: 'python.print', action: 'review', practiceCount: 2, difficulty: 'basic', reason: 'Есть историческое завершение; оно не доказывает самостоятельность новых решений.', evidenceIds: ['completed:python-first-program'] },
    { skillId: 'python.variables', action: 'learn', practiceCount: 3, difficulty: 'intro', reason: 'Подготовка для выбранной цели. Материал про файлы пока недоступен.', evidenceIds: [] }] };

test('program proposals require explicit consent and acceptance, persist revisions and never change branches or old code automatically', async ({ page }) => {
  const requests: Record<string, any>[] = [];
  await page.route('**/api/tutor/status', route => route.fulfill({ json: { available: true, providerKind: 'local', state: 'model-visible', session: 'synthetic' } }));
  await page.route('**/api/tutor', route => { requests.push(route.request().postDataJSON()); return route.fulfill({ json: { source: 'external-model', providerKind: 'local', proposal } }); });
  const original = await seedSyntheticProfile(page);
  await page.goto('/#/skills/python');
  await page.getByRole('link', { name: 'Моя программа', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Моя программа · Python', exact: true })).toBeVisible();
  expect(requests).toHaveLength(0);
  await page.getByRole('checkbox', { name: /Разрешаю ИИ-обработку/ }).uncheck();
  await expect(page.getByRole('button', { name: 'Запросить программу у ИИ', exact: true })).toBeDisabled();
  await page.getByRole('checkbox', { name: /Разрешаю ИИ-обработку/ }).check();
  await page.getByRole('checkbox', { name: 'Отправить сводку подтверждённых проверок и исторических результатов', exact: true }).check();
  await page.getByRole('button', { name: 'Запросить программу у ИИ', exact: true }).click();
  const pending = page.getByRole('region', { name: 'Предложение программы', exact: true });
  await expect(pending).toBeVisible();
  expect(requests[0].goal).toBeUndefined(); expect(requests[0].previousProgram).toBeUndefined(); expect(requests[0].exercise).toBeUndefined();
  let stored = await readStoredProfile(page);
  expect(stored.languageLearning!.python.program!.activeId).toBeUndefined();
  expect(stored.languageLearning!.python.path).toEqual(original.languageLearning!.python.path);
  await page.reload(); await expect(pending).toBeVisible();
  await page.getByRole('button', { name: 'Принять программу', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Принятая программа', exact: true })).toBeVisible();
  stored = await readStoredProfile(page);
  expect(stored.languageLearning!.python.program!.revisions).toHaveLength(1);
  expect(stored.languageLearning!.python.path).toEqual(original.languageLearning!.python.path);
  expect(stored.completed).toEqual(original.completed);
  expect(stored.learningPreferences!.interests).toEqual([{ kind: 'language', languageId: 'python' }]);
  await expect(page.getByText(/Материал пока готовится. Готового урока/)).toBeVisible();
  for (const [width, theme] of [[1440, 'dark'], [390, 'light']] as const) {
    await page.goto('/#/settings');
    await page.getByRole('button', { name: theme === 'dark' ? 'Тёмная' : 'Светлая', exact: true }).click();
    await page.goto('/#/program/python');
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: 'test-results/program-' + theme + '-' + width + '.png', fullPage: true, animations: 'disabled' });
    expect((await new AxeBuilder({ page }).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze()).violations.map(item => item.id)).toEqual([]);
  }
  await page.reload(); await expect(page.getByRole('heading', { name: 'Твоя программа · версия 1', exact: true })).toBeVisible();
  expect(requests).toHaveLength(1);
  await page.goto('/#/settings');
  const beforeReset = await readRecords(page);
  await page.getByRole('button', { name: 'Сбросить все данные', exact: true }).click();
  await page.getByRole('button', { name: 'Отмена', exact: true }).click();
  expect(await readRecords(page)).toEqual(beforeReset);
  await page.getByRole('button', { name: 'Сбросить все данные', exact: true }).click();
  await page.getByRole('textbox', { name: 'Введи СБРОС для подтверждения', exact: true }).fill('СБРОС');
  await page.getByRole('button', { name: 'Подтвердить полный сброс', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Что хочешь освоить?', exact: true })).toBeVisible();
  const reset = await readRecords(page);
  expect(reset.profile).toEqual({ __codepath_storage_epoch__: expect.any(String) });
  expect(reset.drafts).toEqual({});
  await page.reload();
  expect(await readRecords(page)).toEqual(reset);
});

test('program unavailable mode remains honest and a changed goal cannot silently accept an old proposal', async ({ page }) => {
  let ready = false;
  await page.route('**/api/tutor/status', route => route.fulfill({ json: { available: ready, providerKind: ready ? 'cloud' : null, session: ready ? 'synthetic' : null } }));
  await page.route('**/api/tutor', route => route.fulfill({ json: { source: 'external-model', providerKind: 'cloud', proposal } }));
  await seedSyntheticProfile(page); await page.goto('/#/program/python');
  await expect(page.getByRole('status').filter({hasText:'Помощник не подключён'})).toBeVisible();
  await expect(page.getByRole('button', { name: 'Запросить программу у ИИ', exact: true })).toBeDisabled();
  ready = true;
  await page.getByRole('link',{name:'Настройки ИИ',exact:true}).click();
  await page.getByRole('button', { name: 'Проверить подключение', exact: true }).click();
  await page.goto('/#/program/python');
  await page.getByRole('checkbox', { name: 'Отправить сводку подтверждённых проверок и исторических результатов', exact: true }).check();
  await page.getByRole('button', { name: 'Запросить программу у ИИ', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Принять программу', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Изменить цель', exact: true }).click();
  await page.getByRole('textbox', { name: 'Подробнее, если хочешь', exact: true }).fill('Новая цель после генерации');
  await page.getByRole('button', { name: 'Сохранить цель', exact: true }).click();
  await page.getByRole('button', { name: 'Принять программу', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('устарело');
  expect((await readStoredProfile(page)).languageLearning!.python.program!.activeId).toBeUndefined();
  await page.getByRole('button', { name: 'Оставить без изменений', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Принять программу', exact: true })).toHaveCount(0);
});

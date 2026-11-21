import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readRecords, seedSyntheticProfile, writePython } from './controls-helpers';

test('practice layout preserves code and learning history while giving the editor real usable width', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  await seedSyntheticProfile(page);
  await page.goto('/#/learn/python-first-program/practice');
  await writePython(page, 'print("Мой сохранённый код")');
  const before = await readRecords(page);
  const workspace = page.locator('.python-workspace');
  await expect(workspace).toHaveAttribute('data-workbench-layout', 'study');
  const task = await workspace.locator('.task-panel').boundingBox();
  const editor = await workspace.locator('.code-panel').boundingBox();
  const result = await workspace.locator('.result-panel').boundingBox();
  expect(editor!.width).toBeGreaterThan(600);
  expect(result!.y).toBeGreaterThanOrEqual(editor!.y + editor!.height - 1);
  expect(result!.y - editor!.y - editor!.height).toBeLessThan(25);
  expect(editor!.x).toBeGreaterThan(task!.x);
  await page.getByRole('button', { name: 'Запустить', exact: true }).click();
  await expect(page.getByRole('log', { name: 'Вывод программы Python', exact: true })).toContainText('Мой сохранённый код');
  await expect(workspace.locator('.practice-mentor-panel')).toBeVisible();
  await expect(workspace.getByRole('heading', { name: 'ИИ-наставник', exact: true })).toBeVisible();
  const mentor = await workspace.locator('.practice-mentor-panel').boundingBox();
  expect(mentor!.x).toBeGreaterThan(editor!.x + editor!.width);
  await page.reload();
  await expect(workspace.locator('.monaco-editor')).toContainText('Мой сохранённый код');
  const after = await readRecords(page);
  expect(after.drafts).toEqual(before.drafts);
  expect(after.profile.local).toEqual(before.profile.local);
  await page.screenshot({ path: 'test-results/workbench-study-desktop.png', fullPage: true, animations: 'disabled' });
});

test('mobile practice keeps task, editor, results and AI reachable without overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSyntheticProfile(page);
  await page.goto('/#/learn/python-first-program/practice');
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await page.getByRole('button', { name: 'Задание', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Твоя цель', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Перейти к моему коду', exact: true }).click();
    await writePython(page, 'print("Мобильная практика")');
    await page.getByRole('button', { name: 'Запустить', exact: true }).click();
    await expect(page.getByRole('log', { name: 'Вывод программы Python', exact: true })).toContainText('Мобильная практика');
    await page.getByRole('button', { name: 'Вернуться к коду', exact: true }).click();
    await expect(page.locator('.python-workspace .monaco-editor')).toBeVisible();
    // Monaco's native EditContext caret may have zero width; exercise actual keyboard input.
    await page.keyboard.press('ControlOrMeta+End');
    await page.keyboard.insertText('\nprint("После возврата")');
    await page.getByRole('button', { name: 'Запустить', exact: true }).click();
    await expect(page.getByRole('log', { name: 'Вывод программы Python', exact: true })).toContainText('Мобильная практика\nПосле возврата');
    await page.getByRole('button', { name: 'ИИ', exact: true }).click();
    await expect(page.locator('.practice-mentor-panel')).toBeVisible();
    await expect(page.locator('.practice-grid > .code-panel')).toBeHidden();
    await expect(page.locator('.practice-grid > .task-panel')).toBeHidden();
    await expect(page.getByRole('heading', { name: 'ИИ-наставник', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map(item => item.id)).toEqual([]);
    await page.getByRole('button', { name: 'Мой код', exact: true }).click();
  }
  await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({ path: 'test-results/workbench-study-mobile.png', fullPage: true, animations: 'disabled' });
});

test('web learning desk retains a real isolated preview, independent files and visible AI', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  await seedSyntheticProfile(page);
  await page.goto('/#/playground/web');
  const preview = page.frameLocator('iframe[title="Изолированный результат программы"]');
  await expect(preview.getByRole('heading', { name: 'Synthetic web draft', exact: true })).toBeVisible();
  const before = await readRecords(page);
  await expect(page.locator('.practice-mentor-panel')).toBeVisible();
  await page.getByRole('tab', { name: 'script.js', exact: true }).click();
  const editor = page.getByRole('textbox', { name: 'Редактор javascript', exact: true });
  await editor.focus();
  await page.keyboard.insertText('console.log("Реальная веб-практика");');
  await expect.poll(async () => (await readRecords(page)).drafts.playground).toMatchObject({html:'<h1>Synthetic web draft</h1>',css:'',javascript:'console.log("Реальная веб-практика");'});
  await page.getByRole('button', { name: 'Запустить', exact: true }).click();
  await expect(page.getByRole('log', { name: 'Консоль программы', exact: true })).toContainText('Реальная веб-практика');
  await expect(preview.getByRole('heading', { name: 'Synthetic web draft', exact: true })).toBeVisible();
  const after = await readRecords(page);
  expect(after.drafts['source:python:python-first-program:exercise-v2:change-greeting']).toEqual(before.drafts['source:python:python-first-program:exercise-v2:change-greeting']);
  await page.reload();
  await expect(page.locator('.practice-mentor-panel')).toBeVisible();
  await expect(page.getByRole('log', { name: 'Консоль программы', exact: true })).toContainText('Реальная веб-практика');
});


test('AI is available before an error and manual requests attach code only after an explicit choice', async ({ page }) => {
  const sent: any[] = [];
  await page.route('**/api/tutor/status', route => route.fulfill({ json: { available: true, configured: true, providerKind: 'local', engine: 'embedded', state: 'model-visible', session: 'synthetic-manual-desk' } }));
  await page.route('**/api/tutor', route => { sent.push(route.request().postDataJSON()); return route.fulfill({ json: { source: 'external-model', providerKind: 'local', text: 'Ответ контролируемого адаптера. Не живая модель.', recommendations: [] } }); });
  await seedSyntheticProfile(page); await page.goto('/#/learn/python-first-program/practice');
  const assistant = page.locator('.tutor-workbench');
  await expect(assistant.getByRole('heading', { name: 'ИИ-наставник', exact: true })).toBeVisible();
  await expect(assistant.getByRole('checkbox',{name:/Отправить условие,/})).not.toBeChecked();
  await writePython(page, 'print("PRIVATE_MANUAL_DRAFT")');
  await assistant.getByRole('textbox',{name:'Твой вопрос',exact:true}).fill('Объясни задание без готового решения');
  expect(sent).toHaveLength(0);
  await expect(assistant.getByRole('textbox', { name: 'Твой вопрос', exact: true })).not.toHaveValue(/PRIVATE_MANUAL_DRAFT/);
  await assistant.getByRole('button', { name: 'Отправить наставнику', exact: true }).click();
  await expect(assistant.locator('.tutor-answer')).toBeVisible();
  expect(sent).toHaveLength(1); expect(sent[0].exercise).toBeUndefined(); expect(JSON.stringify(sent[0])).not.toContain('PRIVATE_MANUAL_DRAFT');
  await assistant.getByRole('checkbox', { name: /Отправить условие,/ }).check();
  await assistant.getByRole('textbox', { name: 'Твой вопрос', exact: true }).fill('Посмотри мой код и дай подсказку');
  await assistant.getByRole('button', { name: 'Отправить наставнику', exact: true }).click();
  await expect.poll(() => sent.length).toBe(2);
  expect(sent[1].exercise.code).toBe('print("PRIVATE_MANUAL_DRAFT")');
  await page.reload(); await expect(page.locator('.monaco-editor')).toContainText('PRIVATE_MANUAL_DRAFT');
  await expect(assistant.getByRole('checkbox', { name: /Отправить условие,/ })).not.toBeChecked();
});

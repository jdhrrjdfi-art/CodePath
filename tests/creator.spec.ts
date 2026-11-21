import AxeBuilder from '@axe-core/playwright';
import { pythonBranchFlows } from '../src/content/python-branches';
import { test, expect } from '@playwright/test';
import { creatorPreparedSpecs } from '../src/content/creator-templates.mjs';
import { readRecords, seedSyntheticProfile, writePython } from './controls-helpers';
import { readStoredProfile } from './onboarding-helpers';

test('all six creator forms run reference, alternative and negative programs in the real isolated Python before publication', async ({ page }) => {
  test.setTimeout(150000);
  await page.goto('/#/playground/python');
  const receipts = await page.evaluate(async () => {
    const { creatorPreparedSpecs } = await import('/src/content/creator-templates.mjs');
    const { preflightVariant } = await import('/src/learning/variant-preflight.ts');
    const entries = ['python.print','python.variables','python.arithmetic'].flatMap(skill => creatorPreparedSpecs(skill));
    const change = entries.find(spec => spec.templateId === 'arithmetic.change')!;
    entries.push({ ...change, parameters: { ...change.parameters, a: 2, b: 2, c: 10 } });
    const results = [];
    for (const spec of entries) {
      const receipt = await preflightVariant(spec, { signal: new AbortController().signal });
      results.push({ templateId: spec.templateId, cases: receipt.cases.map(test => ({ expected: test.expected, actual: test.actualPassed, valid: test.protocolValid, status: test.executionStatus, checks: test.checks })), source: receipt.runtime });
    }
    return results;
  });
  expect(receipts).toHaveLength(7);
  expect(receipts.at(-1)!.cases[2].checks.map(check => check.passed)).toEqual([true,false]);
  expect(receipts.find(receipt => receipt.templateId === 'print.repair')!.cases[2].status).toBe('error');
  expect(receipts.every(receipt => receipt.source === 'pyodide' && receipt.cases.length === 3 && receipt.cases.every(entry => entry.valid && entry.expected === entry.actual))).toBe(true);
});

test('cancelled preflight publishes nothing; a new local form keeps the old draft and does not count references as learning', async ({ page }) => {
  await page.route('**/api/accounts/**',route=>route.fulfill({json:new URL(route.request().url()).pathname.endsWith('/config')?{configured:false}:{user:null,csrf:null}}));
  await seedSyntheticProfile(page); await page.goto('/#/learn/python-first-program/practice');
  await writePython(page, 'print("Моя прежняя программа")');
  const before = await readStoredProfile(page);
  await page.getByRole('button', { name: 'Другое задание', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Другое задание', exact: true });
  await dialog.getByRole('combobox', { name: 'Форма задания', exact: true }).selectOption('print.postcard');
  await dialog.getByRole('button', { name: 'Открыть подготовленный вариант', exact: true }).click();
  await expect(dialog.getByRole('status').filter({ hasText: 'Проверяю задание в Python' })).toBeVisible();
  expect((await readStoredProfile(page)).exerciseVariants).toBeUndefined();
  await dialog.getByRole('button', { name: 'Отменить запрос', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('отменена');
  expect((await readStoredProfile(page)).exerciseVariants).toBeUndefined();
  await dialog.getByRole('button', { name: 'Открыть подготовленный вариант', exact: true }).click();
  await expect(dialog).not.toBeVisible({ timeout: 30000 });
  const stored = await readStoredProfile(page), id = stored.exerciseVariants!.activeByLesson['python-first-program']!;
  const entry = stored.exerciseVariants!.items[id];
  expect(entry.spec.templateVersion).toBe(2); expect(entry.preflight!.cases).toHaveLength(3);
  expect(stored.attempts).toEqual(before.attempts);
  await expect(page.locator('.monaco-editor')).not.toContainText('Моя прежняя программа');
  await expect(page.getByRole('button', { name: /^Помощь:/ })).toHaveCount(0);
  await expect(page.locator('.revealed-solution, .similar-example')).toHaveCount(0);
  await expect(page.locator('.monaco-editor')).not.toContainText('Сегодня нашёл интересную идею');
  await writePython(page, 'print("Одна маленькая история")\nprint("Моя собственная фраза")\nprint("Записано.")');
  await page.getByRole('button', { name: 'Проверить', exact: true }).click();
  await expect(page.locator('.test-success')).toBeVisible();
  expect((await readStoredProfile(page)).exerciseVariants!.items[id].attempts[0].help).toEqual({hintLevel:0});
  await page.reload();
  await expect(page.locator('.monaco-editor')).toContainText('Моя собственная фраза');
  expect((await readStoredProfile(page)).exerciseVariants!.items[id].preflight).toEqual(entry.preflight);
  await page.getByRole('button', { name: 'К основному упражнению', exact: true }).click();
  await expect(page.locator('.monaco-editor')).toContainText('Моя прежняя программа');
  await page.goto('/#/settings');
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

test('AI creator UI contract validates the chosen form and real checks reject equal output from unrelated states', async ({ page }) => {
  test.setTimeout(90000);
  let invalid = true;
  const sent: Record<string, any>[] = [], spec = creatorPreparedSpecs('python.variables').find(spec => spec.templateId === 'variable.timeline')!;
  await page.route('**/api/tutor/status', route => route.fulfill({ json: { available: true, providerKind: 'local', state: 'model-visible', session: 'synthetic' } }));
  await page.route('**/api/tutor', route => { sent.push(route.request().postDataJSON()); return route.fulfill({ json: { source: 'external-model', providerKind: 'local', spec: invalid ? { ...spec, parameters: { ...spec.parameters, b: spec.parameters.a } } : spec } }); });
  await seedSyntheticProfile(page);
  await page.goto('/#/learn/python-variables/theory');
  const flow = pythonBranchFlows.find(flow => flow.lessonId === 'python-variables')!;
  for (let index = 0; index < flow.steps.length - 1; index++) await page.getByRole('button', { name: 'Далее', exact: true }).click();
  await page.getByRole('button', { name: 'Проверить понимание', exact: true }).click();
  await page.getByRole('radio', { name: flow.question.options.find(option => option.id === flow.question.correctOptionId)!.text, exact: true }).check();
  await page.getByRole('button', { name: 'Ответить', exact: true }).click();
  await page.getByRole('button', { name: 'Перейти к практике', exact: true }).click();
  const skip = page.getByRole('button', { name: 'Пропустить', exact: true });
  if (await skip.isVisible()) await skip.click();
  await writePython(page, 'value = "Незавершённый основной код"');
  const before = await readStoredProfile(page);
  await page.getByRole('button', { name: 'Другое задание', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Другое задание', exact: true });
  await dialog.getByRole('combobox', { name: 'Форма задания', exact: true }).selectOption('variable.timeline');
  await dialog.getByRole('button', { name: 'Запросить вариант у ИИ', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('измениться');
  expect((await readStoredProfile(page)).exerciseVariants).toBeUndefined();
  invalid = false;
  await dialog.getByRole('button', { name: 'Запросить вариант у ИИ', exact: true }).click();
  await expect(dialog).not.toBeVisible({ timeout: 30000 });
  await expect(page.locator('.reinforcement-banner')).toContainText('локальная модель, проверка программная');
  expect(sent[0].templateId).toBe('variable.timeline'); expect(sent[0].recentTemplateIds).toEqual([]);
  expect(sent[0].goal).toBeUndefined(); expect(sent[0].exercise).toBeUndefined();
  const stored = await readStoredProfile(page), id = stored.exerciseVariants!.activeByLesson['python-variables']!;
  expect(stored.attempts).toEqual(before.attempts);
  await writePython(page, 'first = 4\nsecond = 11\nprint(first)\nprint(second)');
  await page.getByRole('button', { name: 'Проверить', exact: true }).click();
  await expect(page.locator('.test-feedback')).toContainText('Выводы пока не связаны с одной изменённой переменной');
  await expect(page.getByLabel('Строка для проверки')).toHaveCount(0);
  expect((await readStoredProfile(page)).attempts.at(-1)!.passed).toBe(false);
  await writePython(page, 'count = 4\nprint(count)\ncount = 11\nprint(count)');
  await page.getByRole('button', { name: 'Проверить', exact: true }).click();
  await expect(page.locator('.test-success')).toBeVisible();
  await expect.poll(async () => (await readStoredProfile(page)).exerciseVariants!.items[id].attempts.length).toBe(2);
  await page.goto('/#/knowledge');
  await page.locator('.learning-overview-topics summary').click();
  await expect(page.locator('.learning-overview-topics li').filter({hasText:'Сохранять значения в переменных'})).toContainText('В работе');
  const evidence=await page.evaluate(async()=>{
    const {loadProfile}=await import('/src/storage/database.ts');const {languageSkills,skillReport,goalCount}=await import('/src/learning/skills.ts');
    const profile=(await loadProfile())!,report=skillReport(profile,languageSkills('python').find(skill=>skill.id==='python.variables')!);
    return {passed:report.passed,independent:report.independent,today:goalCount(profile,'python','day'),target:profile.languageLearning!.python.activityGoals![0].target};
  });
  expect(evidence).toEqual({passed:1,independent:1,today:1,target:2});
  await page.goto('/#/learn/python-variables/practice');
  await page.reload();
  await expect(page.locator('.monaco-editor')).toContainText('count = 11');
  await page.getByRole('button', { name: 'К основному упражнению', exact: true }).click();
  await expect(page.locator('.monaco-editor')).toContainText('Незавершённый основной код');
});

test('new form selector is accessible in both themes and mobile, without overflow or concurrent preflight during a user run', async ({ page }) => {
  await seedSyntheticProfile(page);
  for (const [width, theme] of [[1440, 'dark'], [390, 'light']] as const) {
    await page.goto('/#/settings');
    await page.getByRole('button', { name: theme === 'dark' ? 'Тёмная' : 'Светлая', exact: true }).click();
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/#/learn/python-first-program/practice');
    await page.getByRole('button', { name: 'Другое задание', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Другое задание', exact: true });
    await dialog.getByRole('combobox', { name: 'Форма задания', exact: true }).selectOption('print.repair');
    await page.screenshot({ path: 'test-results/creator-' + theme + '-' + width + '.png', fullPage: true, animations: 'disabled' });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect((await new AxeBuilder({ page }).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze()).violations.map(item => item.id)).toEqual([]);
    await dialog.getByRole('button', { name: 'Закрыть: Другое задание', exact: true }).click();
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await writePython(page, 'while True:\n    pass');
  await page.getByRole('button', { name: 'Запустить', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Остановить', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Другое задание', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Остановить', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Другое задание', exact: true })).toBeEnabled();
});

test('a frozen v0.3.2 arithmetic variant uses the upgraded real checker without rewriting its saved condition', async ({ page }) => {
  await seedSyntheticProfile(page);
  await page.evaluate(async () => {
    const storage = await import('/src/storage/database.ts'), { createVariant } = await import('/src/learning/variants.ts');
    const { getPythonLesson } = await import('/src/content/catalog.ts'), { preparedSpecs } = await import('/src/content/exercise-templates.mjs');
    const profile = await storage.loadProfile(), lesson = getPythonLesson('python-arithmetic')!;
    profile!.completed[lesson.id] = 'synthetic historical completion';
    const next = createVariant(profile!, lesson, lesson.exercises[0].id, preparedSpecs('python.arithmetic')[0], 'prepared', 'alternate', 'legacy-frozen-0001', '2026-10-19');
    delete (next.exerciseVariants!.items['legacy-frozen-0001'].exercise.rule as { contract?: unknown }).contract;
    await storage.saveProfile(next);
  });
  await page.reload();
  await page.goto('/#/learn/python-arithmetic/practice');
  await writePython(page, 'print(1 + 14)');
  await page.getByRole('button', { name: 'Проверить', exact: true }).click();
  await expect(page.locator('.test-feedback')).toContainText('Исходные числа выведенного расчёта отличаются от условия');
  expect((await readStoredProfile(page)).attempts.at(-1)!.failedCriteria).toContain('inputs');
  await writePython(page, 'first = 8\nsecond = 7\nprint(first + second)');
  await page.getByRole('button', { name: 'Проверить', exact: true }).click();
  await expect(page.locator('.test-success')).toBeVisible();
  const profile = await readStoredProfile(page);
  expect(profile.completed['python-arithmetic']).toBe('synthetic historical completion');
  expect((profile.exerciseVariants!.items['legacy-frozen-0001'].exercise.rule as { contract?: unknown }).contract).toBeUndefined();
});

test('revoking AI consent during preflight cancels publication, even after the controlled model already replied', async ({ page }) => {
  const spec = creatorPreparedSpecs('python.print').find(spec => spec.templateId === 'print.postcard')!;
  await page.route('**/api/tutor/status', route => route.fulfill({ json: { available: true, providerKind: 'local', session: 'synthetic' } }));
  await page.route('**/api/tutor', route => route.fulfill({ json: { source: 'external-model', providerKind: 'local', spec } }));
  await seedSyntheticProfile(page); await page.goto('/#/learn/python-first-program/practice');
  await page.getByRole('button', { name: 'Другое задание', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Другое задание', exact: true });
  await dialog.getByRole('button', { name: 'Запросить вариант у ИИ', exact: true }).click();
  await expect(dialog.getByRole('status').filter({ hasText: 'Проверяю задание в Python' })).toBeVisible();
  await dialog.getByRole('checkbox', { name: /Разрешаю ИИ-обработку/ }).uncheck();
  await expect(dialog.getByRole('alert')).toContainText('отменены');
  expect((await readStoredProfile(page)).exerciseVariants).toBeUndefined();
  await expect(dialog.getByRole('button', { name: 'Запросить вариант у ИИ', exact: true })).toBeDisabled();
});

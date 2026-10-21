import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { firstPythonFlow, firstPythonLesson } from '../src/content/python-course';
import { firstPythonPractice, readRecords, seedSyntheticProfile, writePython } from './controls-helpers';
import { readStoredProfile } from './onboarding-helpers';

test('all three help buttons lead to explained solutions and genuinely checked separate reinforcement', async ({ page }) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 1440, height: 960 });
  await firstPythonPractice(page);
  const sources = ['print("Привет, мир!")', 'print("Мой ник 007")', 'print("Первая фраза")\nprint("Вторая фраза")'];
  const variantSources = ['print("До встречи!")', 'print("Мой персонаж")', 'print("Началась история")\nprint("Появился кот")'];
  for (const [index, exercise] of firstPythonLesson.exercises.entries()) {
    await writePython(page, sources[index]);
    await page.getByRole('button', { name: 'Проверить', exact: true }).click();
    await expect(page.locator('.test-success')).toBeVisible();
    const before = await readStoredProfile(page);
    const beforeDrafts = (await readRecords(page)).drafts;
    await page.getByRole('button', { name: 'Теория урока', exact: true }).click();
    const theory = page.getByRole('dialog', { name: 'Теория урока', exact: true });
    await expect(theory.locator('.reference-topic')).toHaveCount(4);
    for (const step of firstPythonFlow.steps) for (const paragraph of step.paragraphs) await expect(theory).toContainText(paragraph);
    await theory.getByRole('button', { name: 'print() — показать результат', exact: true }).click();
    await expect(theory.getByRole('heading', { name: 'print() — показать результат', exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    expect(await readStoredProfile(page)).toEqual(before);
    await expect(page.locator('.test-success')).toBeVisible();
    await page.getByRole('button', { name: 'Помощь: ' + exercise.title, exact: true }).click();
    const help = page.getByRole('dialog', { name: 'Помощь: ' + exercise.title, exact: true });
    await expect(help.locator('.revealed-solution')).toHaveCount(0);
    await expect(help).toContainText(exercise.prompt);
    await help.getByRole('button', { name: 'Посмотреть похожий пример', exact: true }).click();
    await expect(help.locator('.similar-example')).toContainText(exercise.similarExample!);
    await expect(help.locator('.revealed-solution')).toHaveCount(0);
    await help.getByRole('button', { name: 'Показать решение', exact: true }).click();
    await help.getByRole('button', { name: 'Да, показать решение', exact: true }).click();
    await expect(help).toContainText(exercise.solutionExplanation!);
    expect((await readRecords(page)).drafts).toEqual(beforeDrafts);
    await help.getByRole('button', { name: 'Закрепить самому', exact: true }).click();
    const variant = firstPythonLesson.reinforcements![exercise.id];
    await expect(page.getByRole('heading', { name: variant.title, exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Проверить', exact: true }).click();
    await expect(page.locator('.test-feedback')).toContainText('Пока ничего не выведено');
    await writePython(page, variantSources[index]);
    await page.getByRole('button', { name: 'Проверить', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Закрепление пройдено', exact: true })).toBeVisible();
    const checked = await readStoredProfile(page);
    const progress = checked.lessonPractice!['python-first-program'].versions['2'];
    expect(progress.exercises[exercise.id].passedAt).toBe(before.lessonPractice!['python-first-program'].versions['2'].exercises[exercise.id].passedAt);
    expect(progress.exercises[exercise.id].reinforcement?.passedAt).toBeTruthy();
    expect(checked.completed).toEqual(before.completed);
    expect(checked.attempts.at(-1)?.assistance?.relatedSolutionViewedAt).toBeTruthy();
    expect(checked.attempts.at(-1)?.reinforcementOf).toBe(exercise.id);
    await page.getByRole('button', { name: 'Вернуться к основному упражнению', exact: true }).click();
    const records = await readRecords(page);
    expect(records.drafts['source:python:python-first-program:exercise-v2:' + exercise.id]).toEqual(beforeDrafts['source:python:python-first-program:exercise-v2:' + exercise.id]);
    await page.getByRole('button', { name: 'Запустить', exact: true }).click();
    await expect(page.getByRole('log', { name: 'Вывод программы Python' })).toContainText(index === 0 ? 'Привет, мир!' : index === 1 ? '007' : 'Вторая фраза');
    if (index < 2) await page.getByRole('button', { name: 'К упражнению ' + (index + 2), exact: true }).click();
  }
  await page.reload();
  await expect(page.getByRole('progressbar', { name: 'Упражнения текущей версии' })).toHaveAttribute('aria-valuenow', '100');
  await page.getByRole('button', { name: 'Помощь: Две строки о чём угодно', exact: true }).click();
  await expect(page.locator('.revealed-solution')).toHaveCount(0);
  await expect(page.getByRole('dialog')).toContainText('не подтверждает самостоятельное освоение');
});

test('compact preferences can be cancelled or saved without onboarding or lost learning data', async ({ page }) => {
  const profile = await seedSyntheticProfile(page);
  const records = await readRecords(page);
  await expect(page.locator('.preferences-settings').getByRole('checkbox')).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: 'Изменить предпочтения', exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Настроить заново', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Изменить предпочтения', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Изменить предпочтения', exact: true });
  await dialog.getByRole('checkbox', { name: 'Python', exact: true }).uncheck();
  await dialog.getByRole('button', { name: 'Отмена', exact: true }).click();
  expect(await readRecords(page)).toEqual(records);
  await page.getByRole('button', { name: 'Изменить предпочтения', exact: true }).click();
  await dialog.getByRole('checkbox', { name: 'Python', exact: true }).uncheck();
  await dialog.getByRole('checkbox', { name: 'C++', exact: true }).check();
  await dialog.getByRole('checkbox', { name: 'Основы информатики', exact: true }).check();
  await dialog.getByRole('radio', { name: 'Свой вариант', exact: true }).check();
  await dialog.getByRole('spinbutton', { name: 'Свой вариант, минут', exact: true }).fill('17');
  await dialog.getByRole('button', { name: 'Сохранить предпочтения', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const saved = await readStoredProfile(page);
  expect(saved.learningPreferences?.interests).toEqual([{ kind: 'language', languageId: 'cpp' }, { kind: 'direction', directionId: 'computer-science' }]);
  expect(saved.learningPreferences?.dailyGoal).toEqual({ kind: 'custom', minutes: 17 });
  expect(saved.learningPreferences?.onboarding).toEqual(profile.learningPreferences?.onboarding);
  expect({ ...saved, learningPreferences: undefined }).toEqual({ ...profile, learningPreferences: undefined });
  expect((await readRecords(page)).drafts).toEqual(records.drafts);
  await page.reload();
  await expect(page.locator('.preferences-summary')).toContainText('C++');
  await expect(page.locator('.preferences-settings').getByRole('checkbox')).toHaveCount(0);
  await page.getByRole('button', { name: 'Изменить предпочтения', exact: true }).click();
  await expect(dialog.getByRole('checkbox', { name: 'C++', exact: true })).toBeChecked();
  await expect(dialog.getByRole('spinbutton', { name: 'Свой вариант, минут', exact: true })).toHaveValue('17');
});

test('theory, help, preferences, reset warning and mobile panel actions work in both themes', async ({ page }) => {
  test.setTimeout(120000);
  await seedSyntheticProfile(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const theme of ['dark', 'light']) {
    await page.goto('/#/settings');
    await page.getByRole('button', { name: theme === 'dark' ? 'Тёмная' : 'Светлая', exact: true }).click();
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 960 });
      await page.goto('/#/learn/python-first-program/practice');
      for (const name of ['Теория урока', 'Помощь: Измени приветствие']) {
        await page.getByRole('button', { name, exact: true }).click();
        await expect(page.getByRole('dialog', { name, exact: true })).toBeVisible();
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations).toEqual([]);
        await page.screenshot({ path: 'test-results/controls-' + theme + '-' + width + '-' + (name === 'Теория урока' ? 'theory' : 'help') + '.png', fullPage: true });
        await page.getByRole('button', { name: 'Закрыть: ' + name, exact: true }).click();
      }
      if (width < 760) {
        await page.getByRole('button', { name: 'Задание', exact: true }).click();
        await page.getByRole('button', { name: 'Перейти к моему коду', exact: true }).click();
        await expect(page.getByRole('button', { name: 'Мой код', exact: true })).toHaveAttribute('aria-pressed', 'true');
        await writePython(page, 'print("Привет мир!")');
        await page.getByRole('button', { name: 'Проверить', exact: true }).click();
        await expect(page.getByRole('button', { name: 'Результат', exact: true })).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('.test-feedback')).toContainText('запятой');
        await page.getByRole('button', { name: 'Исправить код', exact: true }).click();
        await writePython(page, 'print("Привет, мир!")');
        await page.getByRole('button', { name: 'Запустить', exact: true }).click();
        await expect(page.getByRole('log', { name: 'Вывод программы Python' })).toContainText('Привет, мир!');
        await page.getByRole('button', { name: 'Проверить решение', exact: true }).click();
        await expect(page.getByRole('button', { name: 'Следующее упражнение', exact: true })).toBeVisible();
        await page.getByRole('button', { name: 'Вернуться к коду', exact: true }).click();
        await page.goto('/#/learn/make-space');
        await page.getByRole('button', { name: 'Задание', exact: true }).click();
        await page.getByRole('button', { name: 'Перейти к моему коду', exact: true }).click();
        await expect(page.getByRole('button', { name: 'Код', exact: true })).toHaveAttribute('aria-pressed', 'true');
        await page.getByRole('button', { name: /^Запустить/ }).click();
        await expect(page.getByRole('button', { name: 'Результат', exact: true })).toHaveAttribute('aria-pressed', 'true');
        await page.getByRole('button', { name: 'Вернуться к коду', exact: true }).click();
        await page.getByRole('button', { name: 'Теория урока', exact: true }).click();
        await expect(page.getByRole('dialog').getByRole('heading', { name: 'Основные понятия', exact: true })).toBeVisible();
        await page.getByRole('button', { name: 'Вернуться к практике', exact: true }).click();
      } else {
        await expect(page.getByRole('region', { name: 'Редактор кода' })).toBeVisible();
        await expect(page.getByRole('region', { name: 'Результат выполнения Python' })).toBeVisible();
      }
      await page.goto('/#/settings');
      for (const name of ['Изменить предпочтения', 'Сбросить все данные']) {
        await page.getByRole('button', { name, exact: true }).click();
        expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations).toEqual([]);
        await page.screenshot({ path: 'test-results/controls-' + theme + '-' + width + '-' + (name === 'Изменить предпочтения' ? 'preferences' : 'reset') + '.png', fullPage: true });
        await page.getByRole('button', { name: 'Отмена', exact: true }).click();
      }
    }
  }
});

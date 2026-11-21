import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { firstPythonLesson } from '../src/content/python-course';
import { firstPythonPractice, readRecords, seedSyntheticProfile, writePython } from './controls-helpers';
import { readStoredProfile } from './onboarding-helpers';

test('all three prepared exercises retain factual grading, readonly theory and independent progress without ready solutions', async ({ page }) => {
  test.setTimeout(120000);
  await page.setViewportSize({width:1440,height:960});
  await firstPythonPractice(page);
  const sources=['print("Привет, мир!")','print("Мой ник 007")','print("Первая фраза")\nprint("Вторая фраза")'];
  for(const [index,exercise] of firstPythonLesson.exercises.entries()){
    await expect(page.getByRole('button',{name:/^Помощь:/})).toHaveCount(0);
    await expect(page.locator('.revealed-solution, .similar-example')).toHaveCount(0);
    await writePython(page,'print()');
    await page.getByRole('button',{name:'Проверить',exact:true}).click();
    await expect(page.locator('.test-feedback')).not.toHaveClass(/test-success/);
    expect((await readStoredProfile(page)).attempts.at(-1)!.passed).toBe(false);
    await writePython(page,sources[index]);
    await page.getByRole('button',{name:'Проверить',exact:true}).click();
    await expect(page.locator('.test-success')).toBeVisible();
    const before=await readStoredProfile(page),drafts=(await readRecords(page)).drafts;
    const progress=before.lessonPractice!['python-first-program'].versions['2'].exercises[exercise.id];
    expect(progress.passedAt).toBeTruthy();expect(progress.help.hintLevel).toBe(0);expect(progress.help.solutionViewedAt).toBeUndefined();
    expect(progress.reinforcement?.passedAt).toBeUndefined();
    await page.getByRole('button',{name:'Теория урока',exact:true}).click();
    const theory=page.getByRole('dialog',{name:'Теория урока',exact:true});
    await expect(theory.locator('.reference-topic')).toHaveCount(4);
    await expect(theory).toContainText('print(');
    await page.keyboard.press('Escape');
    expect((await readRecords(page)).drafts).toEqual(drafts);
    expect((await readStoredProfile(page)).attempts).toEqual(before.attempts);
    if(index<2)await page.getByRole('button',{name:'Следующее упражнение',exact:true}).click();
  }
  await page.reload();
  await expect(page.getByRole('progressbar',{name:'Упражнения текущей версии'})).toHaveAttribute('aria-valuenow','100');
  await expect(page.locator('.monaco-editor')).toContainText('Вторая фраза');
});

test('mobile preferences dialog is compact and centered', async ({ page }) => {
  await page.setViewportSize({ width: 363, height: 792 });
  await seedSyntheticProfile(page);
  await page.getByRole('button', { name: 'Изменить предпочтения', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Изменить предпочтения' });
  const box = await dialog.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeCloseTo((363 - box!.width) / 2);
  expect(box!.y).toBeCloseTo((792 - box!.height) / 2);
  expect(box!.width).toBeLessThanOrEqual(327);
  expect(box!.height).toBeLessThan(610);
  await expect(dialog.getByRole('button', { name: 'Сохранить предпочтения' })).toBeInViewport();
});

test('compact preferences can be cancelled or saved without onboarding or lost learning data', async ({ page }) => {
  const profile = await seedSyntheticProfile(page);
  const records = await readRecords(page);
  await expect(page.locator('.preferences-settings').getByRole('checkbox')).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: 'Изменить предпочтения', exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Настроить заново', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Изменить предпочтения', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Изменить предпочтения', exact: true });
  await dialog.locator('.preferences-step').filter({hasText:'Языки'}).click();
  while(await dialog.getByRole('button',{name:/Ещё языки/}).count())await dialog.getByRole('button',{name:/Ещё языки/}).click();
  await dialog.getByRole('checkbox', { name: 'Python', exact: true }).uncheck();
  await dialog.getByRole('button', { name: 'Отмена', exact: true }).click();
  expect(await readRecords(page)).toEqual(records);
  await page.getByRole('button', { name: 'Изменить предпочтения', exact: true }).click();
  await dialog.locator('.preferences-step').filter({hasText:'Языки'}).click();
  while(await dialog.getByRole('button',{name:/Ещё языки/}).count())await dialog.getByRole('button',{name:/Ещё языки/}).click();
  await dialog.getByRole('checkbox', { name: 'Python', exact: true }).uncheck();
  await dialog.getByRole('checkbox', { name: 'C++', exact: true }).check();
  await dialog.getByRole('textbox',{name:'Название',exact:true}).fill('Основы информатики');
  await dialog.getByRole('button',{name:'Добавить',exact:true}).click();
  await dialog.locator('.preferences-step').filter({hasText:'Цель и ритм'}).click();
  await dialog.getByRole('radio', { name: 'Свой вариант', exact: true }).check();
  await dialog.getByRole('spinbutton', { name: 'Свой вариант, минут', exact: true }).fill('17');
  await dialog.getByRole('button', { name: 'Сохранить предпочтения', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const saved = await readStoredProfile(page);
  expect(saved.learningPreferences?.interests).toEqual([{ kind: 'language', languageId: 'cpp' }, expect.objectContaining({kind:'custom',title:'Основы информатики'})]);
  expect(saved.learningPreferences?.dailyGoal).toEqual({ kind: 'custom', minutes: 17 });
  expect(saved.learningPreferences?.onboarding).toEqual(profile.learningPreferences?.onboarding);
  expect(saved.completed).toEqual(profile.completed);expect(saved.attempts).toEqual(profile.attempts);
  expect(saved.lessonLearning).toEqual(profile.lessonLearning);expect(saved.lessonPractice).toEqual(profile.lessonPractice);
  expect(saved.selectedCourseId).toBeNull();
  expect((await readRecords(page)).drafts).toEqual(records.drafts);
  await page.reload();
  await expect(page.locator('.preferences-summary')).toContainText('C++');
  await expect(page.locator('.preferences-settings').getByRole('checkbox')).toHaveCount(0);
  await page.getByRole('button', { name: 'Изменить предпочтения', exact: true }).click();
  await dialog.locator('.preferences-step').filter({hasText:'Языки'}).click();
  while(await dialog.getByRole('button',{name:/Ещё языки/}).count())await dialog.getByRole('button',{name:/Ещё языки/}).click();
  await expect(dialog.getByRole('checkbox', { name: 'C++', exact: true })).toBeChecked();
  await dialog.locator('.preferences-step').filter({hasText:'Цель и ритм'}).click();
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
      for (const name of ['Теория урока']) {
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
        await writePython(page, 'print()');
        await page.getByRole('button', { name: 'Проверить', exact: true }).click();
        await expect(page.getByRole('button', { name: 'Результат', exact: true })).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('.test-feedback')).toContainText('Проверка пока не пройдена');
        await page.getByRole('button', { name: 'Мой код', exact: true }).click();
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

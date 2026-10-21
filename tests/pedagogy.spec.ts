import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readStoredProfile } from './onboarding-helpers';

async function openPractice(page: Page, skip = true) {
  await page.goto('/#/learn/python-first-program/theory');
  for (let step = 0; step < 3; step++) await page.getByRole('button', { name: 'Далее', exact: true }).click();
  await page.getByRole('button', { name: 'Проверить понимание', exact: true }).click();
  await page.getByRole('radio', { name: 'Привет! в первой строке, 5 во второй', exact: true }).check();
  await page.getByRole('button', { name: 'Ответить', exact: true }).click();
  await page.getByRole('button', { name: 'Перейти к практике', exact: true }).click();
  if (skip) await page.getByRole('button', { name: 'Пропустить', exact: true }).click();
}

async function writeCode(page: Page, source: string) {
  const editor = page.getByRole('textbox', { name: 'Редактор python', exact: true });
  await editor.focus();
  await editor.press('ControlOrMeta+A');
  await page.keyboard.insertText(source);
  await expect(page.getByRole('status').filter({ hasText: 'Все изменения сохранены' })).toBeVisible();
}

test('actual syntax errors, progressive help and explicit solution disclosure preserve assistance', async ({ page }) => {
  await openPractice(page);
  await writeCode(page, 'print("Привет, мир!")');
  const editor = page.getByRole('textbox', { name: 'Редактор python', exact: true });
  await editor.press('End');
  await editor.press('ArrowLeft');
  await editor.press('Backspace');
  await page.getByRole('button', { name: 'Проверить', exact: true }).click();
  const error = page.getByRole('alert', { name: 'Ошибка выполнения Python' });
  await expect(error).toContainText('кавыч');
  await expect(error).toContainText('SyntaxError');
  await expect(page.getByLabel('Строка с ошибкой')).toContainText('строка 1');
  await expect(error.locator('details')).not.toHaveAttribute('open');
  await expect(error.locator('summary')).toHaveText('Подробности Python');
  await expect(page.locator('.hint-text')).toHaveCount(0);
  await page.getByRole('button', { name: /Нужна подсказка/ }).click();
  await expect(page.locator('.hint-text')).toHaveCount(1);
  await expect(page.locator('.hint-text')).toContainText('кавыч');
  await page.getByRole('button', { name: /Следующая подсказка/ }).click();
  await expect(page.locator('.hint-text')).toHaveCount(2);
  await page.getByRole('button', { name: /Следующая подсказка/ }).click();
  await expect(page.locator('.hint-text')).toHaveCount(3);
  await expect(page.getByRole('button', { name: /Следующая подсказка/ })).toBeDisabled();
  await page.getByRole('button', { name: 'Помощь и пример решения', exact: true }).click();
  await page.getByRole('button', { name: 'Показать решение', exact: true }).click();
  await expect(page.locator('.revealed-solution')).toHaveCount(0);
  expect((await readStoredProfile(page)).lessonPractice?.['python-first-program'].versions['2'].exercises['change-greeting'].help.solutionViewedAt).toBeUndefined();
  await page.getByRole('button', { name: 'Пока попробую сам', exact: true }).click();
  await page.getByRole('button', { name: 'Закрыть: Помощь: Измени приветствие', exact: true }).click();
  await page.getByRole('button', { name: 'Помощь и пример решения', exact: true }).click();
  await page.getByRole('button', { name: 'Показать решение', exact: true }).click();
  await page.getByRole('button', { name: 'Да, показать решение', exact: true }).click();
  await expect(page.locator('.revealed-solution')).toContainText('print("Привет, мир!")');
  await page.screenshot({ path: 'test-results/python-contextual-help.png', fullPage: true });
  await expect(page.locator('.monaco-editor')).toContainText('print("Привет, мир!)');
  const audit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(audit.violations).toEqual([]);
  await page.getByRole('button', { name: 'Закрыть пример', exact: true }).click();
  await page.getByRole('button', { name: 'Закрыть: Помощь: Измени приветствие', exact: true }).click();
  await writeCode(page, 'print("Привет, мир!")');
  await page.getByRole('button', { name: 'Проверить', exact: true }).click();
  await expect(page.locator('.exercise-assistance')).toContainText('самостоятельный навык пока не подтверждён');
  await expect.poll(async () => (await readStoredProfile(page)).attempts.length).toBe(2);
  const profile = await readStoredProfile(page);
  expect(profile.completed).toEqual({});
  expect(profile.attempts[1].assistance).toMatchObject({ hintLevel: 3, solutionViewedAt: expect.any(String) });
  await page.reload();
  await expect(page.locator('.help-disclosure')).toBeVisible();
  await expect(page.locator('.hint-text')).toHaveCount(3);
  await expect(page.locator('.revealed-solution')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'К упражнению 2', exact: true })).toBeEnabled();
});

test('v0.2.4 completion, history, preferences and drafts remain intact beside new practice', async ({ page }) => {
  await page.goto('/#/learn/python-first-program/theory');
  await expect(page.getByRole('region', { name: 'Материал урока', exact: true })).toBeVisible();
  await expect.poll(() => readStoredProfile(page).then(profile => profile?.version)).toBe(1);
  const stored = await readStoredProfile(page);
  const legacy = { ...stored, completed: { 'python-first-program': '2026-10-18T10:00:00Z', 'hello-web': '2026-10-18T09:00:00Z' },
    attempts: [{ lessonId: 'python-first-program', at: '2026-10-18T10:00:00Z', passed: true, failedTests: [] }],
    selectedCourseId: 'web-workshop', settings: { theme: 'light', fontSize: 16, wordWrap: false } };
  await page.evaluate(async (profile) => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('codepath-ai', 1);
    request.onsuccess = () => {
      const db = request.result;
      const transaction = db.transaction(['profile', 'drafts'], 'readwrite');
      transaction.objectStore('profile').put(profile, 'local');
      transaction.objectStore('drafts').put({ version: 1, languageId: 'python', source: 'print("Мой прежний код")' }, 'source:python:python-first-program');
      transaction.objectStore('drafts').put({ html: '<h1>Старый веб</h1>', css: '', javascript: '' }, 'hello-web');
      transaction.oncomplete = () => { db.close(); resolve(); };
      transaction.onerror = () => reject(transaction.error);
    };
    request.onerror = () => reject(request.error);
  }), legacy);
  await page.reload();
  await page.goto('/#/learn/python-first-program/practice');
  await expect(page.getByLabel('Предыдущий результат')).toContainText('пока 0 из 3');
  await expect(page.getByRole('progressbar', { name: 'Упражнения текущей версии' })).toHaveAttribute('aria-valuenow', '0');
  await page.getByText('Код предыдущей версии урока', { exact: true }).click();
  await expect(page.locator('.legacy-draft')).toContainText('Мой прежний код');
  await writeCode(page, 'print("Привет, мир!")');
  await page.getByRole('button', { name: 'Проверить', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Следующее упражнение', exact: true })).toBeVisible();
  const profile = await readStoredProfile(page);
  expect(profile.completed).toEqual(legacy.completed);
  expect(profile.attempts[0]).toEqual(legacy.attempts[0]);
  expect(profile.settings).toEqual(legacy.settings);
  expect(profile.learningPreferences).toEqual(legacy.learningPreferences);
  expect(profile.selectedCourseId).toBe('python-basics');
  await page.getByRole('button', { name: 'Следующее упражнение', exact: true }).click();
  await writeCode(page, 'print("Свой черновик имени")');
  await page.getByRole('button', { name: 'К упражнению 1', exact: true }).click();
  await page.getByRole('button', { name: 'К упражнению 2', exact: true }).click();
  await page.getByRole('button', { name: 'Запустить', exact: true }).click();
  await expect(page.getByRole('log', { name: 'Вывод программы Python' })).toContainText('Свой черновик имени');
  await page.goto('/#/learn/hello-web');
  await expect(page.getByRole('region', { name: 'Редактор кода', exact: true })).toBeVisible();
  await expect(page.locator('.monaco-editor')).toContainText('Старый веб');
  await page.goto('/#/learn/python-first-program/practice');
  await page.getByText('Код предыдущей версии урока', { exact: true }).click();
  await expect(page.locator('.legacy-draft')).toContainText('Мой прежний код');
});

test('mobile guide follows real tabs, stays in flow and can be skipped or reopened', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openPractice(page, false);
  const guide = page.getByRole('complementary', { name: 'Знакомство с редактором', exact: true });
  for (const [target, panel] of [['files', 'Мой код'], ['editor', 'Мой код'], ['run', 'Мой код'], ['preview', 'Результат'], ['check', 'Результат']]) {
    await expect(guide).toHaveAttribute('data-guide-step', target);
    await expect(page.getByRole('button', { name: panel, exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(guide).not.toHaveCSS('position', 'fixed');
    await expect(guide).not.toHaveCSS('position', 'absolute');
    if (target === 'files' || target === 'preview') await page.screenshot({ path: 'test-results/python-mobile-guide-' + target + '.png', fullPage: true });
    const box = await guide.boundingBox();
    const content = await page.locator(target === 'preview' ? '.python-output' : '.monaco-container').boundingBox();
    if (box && content && target !== 'check') expect(box.y + box.height).toBeLessThanOrEqual(content.y + 2);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (target !== 'check') await guide.getByRole('button', { name: 'Дальше', exact: true }).click();
  }
  await guide.getByRole('button', { name: 'Пропустить', exact: true }).click();
  await expect(guide).toHaveCount(0);
  await page.reload();
  await expect(guide).toHaveCount(0);
  await page.getByRole('button', { name: 'Как пользоваться редактором', exact: true }).click();
  await expect(guide).toHaveAttribute('data-guide-step', 'files');
  await page.keyboard.press('Escape');
  await expect(guide).toHaveCount(0);
  await page.getByRole('button', { name: 'Задание', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Твоя цель', exact: true })).toBeVisible();
});

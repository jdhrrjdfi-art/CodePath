import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { openFirstPractice, readFirstTheory } from './learning-helpers';
import { solutions } from './solutions';

async function readStoredProfile(page: import('@playwright/test').Page) {
  return page.evaluate(async () => new Promise<import('../src/domain/types').Profile>((resolve, reject) => {
    const request = indexedDB.open('codepath-ai', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const read = db.transaction('profile').objectStore('profile').get('local');
      read.onsuccess = () => { resolve(read.result); db.close(); };
      read.onerror = () => { reject(read.error); db.close(); };
    };
  }));
}

test('theory gates direct practice, renders real HTML and resumes after reload', async ({ page }) => {
  await page.goto('/#/learn/hello-web/practice');
  await expect(page.getByRole('heading', { name: 'Страница начинается с текста', exact: true })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Редактор html' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Ссылка: текст и адрес/ })).toBeDisabled();
  await page.getByRole('button', { name: 'Далее', exact: true }).click();
  const example = page.frameLocator('iframe[title="Живой пример HTML"]');
  await expect(example.getByRole('heading', { name: 'Моя страница', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Абзац p', exact: true }).click();
  await expect(example.locator('p')).toHaveText('Моя страница');
  await expect(example.getByRole('heading')).toHaveCount(0);
  await expect.poll(async () => (await readStoredProfile(page)).lessonLearning?.['hello-web'].currentStepId).toBe('tags');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Как браузер узнаёт заголовок?', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Далее', exact: true }).click();
  await page.getByRole('button', { name: 'Далее', exact: true }).click();
  await page.getByRole('button', { name: 'Проверить понимание', exact: true }).click();
  await page.getByRole('radio', { name: 'Ссылку на другую страницу', exact: true }).check();
  await page.getByRole('button', { name: 'Ответить', exact: true }).click();
  await expect(page.getByText('Разберём ещё раз.', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Перейти к практике', exact: true })).toHaveCount(0);
  await expect.poll(async () => (await readStoredProfile(page)).lessonLearning?.['hello-web'].lastAnswer).toBe('link');
  await page.reload();
  await expect(page.getByText('Разберём ещё раз.', { exact: true })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Редактор html' })).toHaveCount(0);
  await page.getByRole('radio', { name: 'Главный заголовок «Моя страница»', exact: true }).check();
  await page.getByRole('button', { name: 'Ответить', exact: true }).click();
  await page.getByRole('button', { name: 'Перейти к практике', exact: true }).click();
  await page.getByRole('button', { name: 'Пропустить', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Редактор html' })).toBeVisible();
  await expect.poll(async () => (await readStoredProfile(page)).lessonLearning?.['hello-web'].editorGuide?.status).toBe('skipped');
  await page.goto('/#/learn/hello-web');
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'Редактор html' })).toBeVisible();
  const profile = await readStoredProfile(page);
  expect(profile.completed).toEqual({});
  expect(profile.attempts).toEqual([]);
});

test('mobile guide highlights real controls, changes panels and can be reopened', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/learn/hello-web');
  await readFirstTheory(page);
  await page.getByRole('radio', { name: 'Главный заголовок «Моя страница»', exact: true }).check();
  await page.getByRole('button', { name: 'Ответить', exact: true }).click();
  await page.getByRole('button', { name: 'Перейти к практике', exact: true }).click();
  const guide = page.getByRole('complementary', { name: 'Знакомство с редактором' });
  await expect(guide).toBeVisible();
  await expect(page.locator('[data-guide-target="editor"]')).toHaveClass(/guide-highlight/);
  await guide.getByRole('button', { name: 'Дальше', exact: true }).click();
  await expect(page.locator('[data-guide-target="files"]')).toHaveClass(/guide-highlight/);
  await guide.getByRole('button', { name: 'Дальше', exact: true }).click();
  const run = page.getByRole('button', { name: /^Запустить/ });
  await expect(run).toHaveClass(/guide-highlight/);
  await run.click();
  await guide.getByRole('button', { name: 'Дальше', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Результат', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-guide-target="preview"]')).toHaveClass(/guide-highlight/);
  await expect(page.frameLocator('iframe').getByRole('heading', { name: 'Привет, мир.' })).toBeVisible();
  const guideBounds = await guide.boundingBox();
  const resultBounds = await page.frameLocator('iframe').getByRole('heading', { name: 'Привет, мир.' }).boundingBox();
  expect(guideBounds && resultBounds && guideBounds.y + guideBounds.height <= resultBounds.y).toBe(true);
  const guideAudit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(guideAudit.violations.map(({ id }) => id)).toEqual([]);
  await page.screenshot({ path: 'test-results/lesson-guide-mobile.png', fullPage: true });
  await guide.getByRole('button', { name: 'Дальше', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Проверить', exact: true })).toHaveClass(/guide-highlight/);
  await guide.getByRole('button', { name: 'Начать практику', exact: true }).click();
  await expect(guide).toHaveCount(0);
  await expect(page.locator('.guide-highlight')).toHaveCount(0);
  await expect.poll(async () => (await readStoredProfile(page)).lessonLearning?.['hello-web'].editorGuide?.status).toBe('completed');
  await page.reload();
  await expect(guide).toHaveCount(0);
  await page.getByRole('button', { name: 'Как пользоваться редактором', exact: true }).click();
  await expect(guide).toBeVisible();
  await expect(page.getByRole('button', { name: 'Код', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(guide).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('repeating theory preserves completed practice and the actual Monaco draft', async ({ page }) => {
  await page.goto('/#/learn/hello-web');
  await openFirstPractice(page);
  const editor = page.getByRole('textbox', { name: 'Редактор html', exact: true });
  await editor.focus();
  await editor.press('ControlOrMeta+A');
  await page.keyboard.insertText(solutions[0].html);
  await page.getByRole('button', { name: 'Проверить', exact: true }).click();
  await expect(page.getByText('Получилось. Отличная работа!', { exact: true })).toBeVisible();
  await expect.poll(async () => Boolean((await readStoredProfile(page)).completed['hello-web'])).toBe(true);
  const before = await readStoredProfile(page);
  await page.getByRole('button', { name: 'Повторить теорию', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Страница начинается с текста', exact: true })).toBeVisible();
  await expect(editor).toHaveCount(0);
  await page.getByRole('button', { name: 'Вернуться к доступной практике', exact: true }).click();
  await expect(page.frameLocator('iframe').getByRole('heading', { name: 'Привет, я разработчик', exact: true })).toBeVisible();
  const after = await readStoredProfile(page);
  expect(after.completed).toEqual(before.completed);
  expect(after.attempts).toEqual(before.attempts);
});

test('theory and question remain accessible without overflow in both themes', async ({ page }) => {
  test.setTimeout(60000);
  for (const theme of ['dark', 'light']) {
    await page.goto('/#/settings');
    await page.getByRole('button', { name: theme === 'dark' ? 'Тёмная' : 'Светлая', exact: true }).click();
    await page.goto('/#/learn/hello-web/theory');
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 960 });
      await expect(page.getByRole('heading', { name: 'Страница начинается с текста', exact: true })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const audit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
      expect(audit.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) }))).toEqual([]);
      await page.screenshot({ path: 'test-results/theory-' + theme + '-' + width + '.png', fullPage: true });
    }
    await readFirstTheory(page);
    await page.getByRole('radio', { name: 'Ссылку на другую страницу', exact: true }).check();
    await page.getByRole('button', { name: 'Ответить', exact: true }).click();
    for (const width of [320, 1440]) {
      await page.setViewportSize({ width, height: 960 });
      const audit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
      expect(audit.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) }))).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    await page.getByRole('button', { name: 'Вернуться к примеру с тегами', exact: true }).click();
    await page.getByRole('button', { name: /Страница начинается с текста/ }).click();
  }
});

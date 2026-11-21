import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mockAiSetup, readStoredProfile } from './onboarding-helpers';
import { solutions } from './solutions';
import type { Profile } from '../src/domain/types';

async function allLanguages(page: Page) {
  await page.getByRole('button', {name:'Все языки',exact:true}).click();
  await page.getByRole('button', {name:'Продолжить',exact:true}).click();
  await expandLanguages(page);
}
async function expandLanguages(page: Page) {
  while(await page.getByRole('button',{name:/Ещё языки/}).count()) await page.getByRole('button',{name:/Ещё языки/}).click();
}
async function finishSetup(page: Page) {
  await page.getByRole('button',{name:'Продолжить',exact:true}).click();
  await page.getByRole('radio',{name:/Пока без ИИ/}).check();
  await page.getByRole('button',{name:'Продолжить без ИИ',exact:true}).click();
  await page.getByRole('button',{name:'Завершить настройку',exact:true}).click();
}
test.beforeEach(async ({page}) => mockAiSetup(page));

test('first screen has no defaults; multiple interests persist and Python selects its program', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Что хочешь освоить?', exact: true })).toBeVisible();
  await expect(page.getByRole('checkbox',{name:'Основы информатики',exact:true})).not.toBeChecked();
  await expect(page.locator('input[type=checkbox]:checked')).toHaveCount(0);
  await allLanguages(page);
  await expect(page.locator('input[type="checkbox"]:checked')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Продолжить', exact: true })).toBeDisabled();
  await expect(page.locator('.interest-option').filter({ hasText: 'JavaScript' }).filter({ hasText: 'Есть веб-практика' })).toHaveCount(1);
  await page.getByRole('checkbox', { name: 'Python', exact: true }).check();
  await page.getByRole('checkbox', { name: 'TypeScript', exact: true }).check();
  await page.getByRole('textbox',{name:'Название',exact:true}).fill('Основы информатики');
  await page.getByRole('button',{name:'Добавить',exact:true}).click();
  await expect(page.getByRole('checkbox', { name: 'Веб-практикум', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await page.getByRole('button', { name: 'К языкам', exact: true }).click();
  await expandLanguages(page);
  await expect(page.getByRole('checkbox', { name: 'TypeScript', exact: true })).toBeChecked();
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await page.getByRole('radio', { name: 'Свой вариант', exact: true }).check();
  await page.getByRole('spinbutton', { name: 'Свой вариант, минут', exact: true }).fill('0');
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Сколько времени тебе удобно уделять?', exact: true })).toBeVisible();
  expect(await page.getByRole('spinbutton', { name: 'Свой вариант, минут', exact: true }).evaluate((input: HTMLInputElement) => input.validity.rangeUnderflow)).toBe(true);
  await page.getByRole('spinbutton', { name: 'Свой вариант, минут', exact: true }).fill('17');
  await finishSetup(page);
  await expect(page.getByRole('heading', { name: 'Ваши направления', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Начать занятие', exact: true })).toHaveCount(0);
  await expect.poll(async () => (await readStoredProfile(page)).learningPreferences?.interests.length).toBe(3);
  await page.reload();
  const stored = await readStoredProfile(page);
  expect(stored.learningPreferences?.interests).toEqual([
    { kind: 'language', languageId: 'python' }, { kind: 'language', languageId: 'typescript' }, expect.objectContaining({ kind: 'custom', title: 'Основы информатики' }),
  ]);
  expect(stored.learningPreferences?.dailyGoal).toEqual({ kind: 'custom', minutes: 17 });
  expect(stored.selectedCourseId).toBe('python-basics');
  expect(stored.completed).toEqual({});
  expect(stored.attempts).toEqual([]);
  await page.goto('/#/progress');
  await expect(page.getByRole('progressbar',{name:'Прогресс программы',exact:true})).toHaveAttribute('aria-valuenow','0');
  await expect(page.locator('.learning-overview-card')).toHaveCount(3);
  await expect(page.getByRole('button',{name:'Продолжить обучение',exact:true})).toHaveCount(3);
});

test('skip goes to an unassigned home and settings can add, change or remove interests', async ({ page }) => {
  await page.goto('/');
  await allLanguages(page);
  await page.getByRole('checkbox', { name: 'Python', exact: true }).check();
  await page.getByRole('button', { name: 'Выберу позже', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Выберите, что хотите изучать', exact: true })).toBeVisible();
  await expect.poll(async () => (await readStoredProfile(page)).learningPreferences?.onboarding?.status).toBe('skipped');
  await page.reload();
  expect((await readStoredProfile(page)).learningPreferences?.interests).toEqual([]);
  expect((await readStoredProfile(page)).selectedCourseId).toBeNull();
  await page.getByRole('link', { name: 'Выбрать направления', exact: true }).click();
  await page.getByRole('button', { name: 'Изменить предпочтения', exact: true }).click();
  await page.getByRole('button',{name:'Все языки',exact:true}).click();
  await expandLanguages(page);
  await page.getByRole('checkbox', { name: 'Python', exact: true }).check();
  await page.getByRole('checkbox', { name: 'JavaScript', exact: true }).check();
  await expect(page.getByRole('checkbox', { name: 'Основы информатики', exact: true })).not.toBeChecked();
  await page.locator('.preferences-step').filter({hasText:'Цель и ритм'}).click();
  await page.getByRole('radio', { name: '10–15 минут', exact: true }).check();
  await page.getByRole('button', { name: 'Сохранить предпочтения', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Предпочтения сохранены' })).toBeVisible();
  await expect(page.getByLabel('Активный курс', { exact: true })).toHaveCount(0);
  await page.reload();
  await page.getByRole('button', { name: 'Изменить предпочтения', exact: true }).click();
  await page.locator('.preferences-step').filter({hasText:'Языки'}).click();
  await expandLanguages(page);
  await expect(page.getByRole('checkbox', { name: 'Python', exact: true })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'JavaScript', exact: true })).toBeChecked();
  await page.getByRole('checkbox', { name: 'Python', exact: true }).uncheck();
  await page.getByRole('checkbox', { name: 'JavaScript', exact: true }).uncheck();
  await page.getByRole('button', { name: 'Сохранить предпочтения', exact: true }).click();
  await expect.poll(async () => (await readStoredProfile(page)).learningPreferences?.interests.length).toBe(0);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Выберите, что хотите изучать', exact: true })).toBeVisible();
  expect((await readStoredProfile(page)).learningPreferences?.dailyGoal).toEqual({ kind: 'preset', id: 'ten-fifteen' });
});

test('legacy v0.2.1 data survives preference changes, planned courses and clearing the active course', async ({ page }) => {
  const at = '2026-10-18T18:00:00.000Z';
  const legacy: Profile = {
    version: 1, selectedCourseId: 'web-workshop',
    completed: { 'hello-web': at, unknown: at },
    attempts: [{ lessonId: 'hello-web', courseId: 'web-workshop', at, passed: true, failedTests: [] }],
    lessonLearning: { 'hello-web': { contentVersion: 1, completedStepIds: ['page', 'tags', 'attributes', 'files'], currentStepId: 'files', phase: 'understanding', lastAnswer: 'heading', understandingPassedAt: at, editorGuide: { status: 'completed', at } } },
    settings: { theme: 'light', fontSize: 18, wordWrap: false },
  };
  await page.goto('/');
  await page.getByRole('heading', { name: 'Что хочешь освоить?', exact: true }).waitFor();
  await page.evaluate(async ({ legacy, draft }) => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('codepath-ai', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const transaction = db.transaction(['profile', 'drafts'], 'readwrite');
      transaction.objectStore('profile').put(legacy, 'local');
      transaction.objectStore('drafts').put(draft, 'hello-web');
      transaction.oncomplete = () => { db.close(); resolve(); };
      transaction.onerror = () => { reject(transaction.error); db.close(); };
    };
  }), { legacy, draft: solutions[0] });
  await page.reload();
  await expect(page.locator('main[data-page="home"]')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Что хочешь освоить?', exact: true })).toHaveCount(0);
  await page.goto('/#/settings');
  await expect(page.locator('.preferences-settings input[type="checkbox"]:checked')).toHaveCount(0);
  await page.getByRole('button', { name: 'Изменить предпочтения', exact: true }).click();
  await page.getByRole('button',{name:'Все языки',exact:true}).click();
  await expandLanguages(page);
  await page.getByRole('checkbox', { name: 'Python', exact: true }).check();
  await page.getByRole('checkbox', { name: 'C++', exact: true }).check();
  await page.getByRole('button', { name: 'Сохранить предпочтения', exact: true }).click();
  await expect.poll(async () => (await readStoredProfile(page)).learningPreferences?.interests.length).toBe(2);
  await expect(page.getByLabel('Активный курс', { exact: true })).toHaveCount(0);
  await expect.poll(async () => (await readStoredProfile(page)).selectedCourseId).toBe('python-basics');
  await page.reload();
  const stored = await readStoredProfile(page);
  expect(stored.completed).toEqual(legacy.completed);
  expect(stored.attempts).toEqual(legacy.attempts);
  expect(stored.lessonLearning).toEqual(legacy.lessonLearning);
  expect(stored.settings).toMatchObject(legacy.settings);
  expect(stored.learningPreferences?.interests).toHaveLength(2);
  await page.goto('/#/learn/hello-web/practice');
  await expect(page.frameLocator('iframe').getByRole('heading', { name: 'Привет, я разработчик', exact: true })).toBeVisible();
  expect((await readStoredProfile(page)).learningPreferences?.interests).toEqual(stored.learningPreferences?.interests);
});

test('storage failure is honest and onboarding remains usable in memory', async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(window, 'indexedDB', { get() { throw new DOMException('Storage denied', 'SecurityError'); } }); });
  await page.goto('/');
  await allLanguages(page);
  await page.getByRole('checkbox', { name: 'Python', exact: true }).check();
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await finishSetup(page);
  await expect(page.getByRole('heading', { name: 'Python', level: 1, exact: true })).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: 'Не удалось сохранить данные' })).toBeVisible();
  await expect(page.locator('.daily-card')).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Что хочешь освоить?', exact: true })).toBeVisible();
});

test('onboarding, empty home and preferences are responsive and accessible in both themes', async ({ page }) => {
  test.setTimeout(90000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const theme of ['dark', 'light']) {
    await page.goto('/#/settings');
    await page.getByRole('button', { name: theme === 'dark' ? 'Тёмная' : 'Светлая', exact: true }).click();
    await page.goto('/#/onboarding');
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 960 });
      await expect(page.getByRole('heading', { name: 'Что хочешь освоить?', exact: true })).toBeVisible();
      await expect(page.locator('.sidebar, .mobile-nav, .topbar')).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Выберу позже', exact: true })).toBeInViewport();
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const audit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
      expect(audit.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) }))).toEqual([]);
      await page.screenshot({ path: 'test-results/onboarding-' + theme + '-' + width + '.png', fullPage: true });
    }
    await allLanguages(page);
    await page.getByRole('checkbox', { name: 'Python', exact: true }).check();
    await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
    await page.getByRole('radio', { name: 'Свой вариант', exact: true }).check();
    for (const width of [320, 1440]) {
      await page.setViewportSize({ width, height: 960 });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const audit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
      expect(audit.violations.map(({ id }) => id)).toEqual([]);
    }
    await page.getByRole('button', { name: 'К языкам', exact: true }).click();
    await page.getByRole('button', { name: 'Выберу позже', exact: true }).click();
    for (const route of ['/', '/#/settings']) {
      await page.goto(route);
      for (const width of [320, 1440]) {
        await page.setViewportSize({ width, height: 960 });
        await expect(page.locator('main h1')).toBeVisible();
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        const audit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
        expect(audit.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) }))).toEqual([]);
        if (route === '/') await page.screenshot({ path: 'test-results/empty-home-' + theme + '-' + width + '.png', fullPage: true });
      }
    }
  }
});

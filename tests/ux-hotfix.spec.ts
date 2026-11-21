import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { configureLanguageHome, readStoredProfile } from './onboarding-helpers';
import { solutions } from './solutions';
import type { Profile } from '../src/domain/types';

const at = '2026-10-18T20:00:00.000Z';
const oldWebProfile: Profile = {
  version: 1, selectedCourseId: 'web-workshop',
  learningPreferences: { version: 1, interests: [{ kind: 'course', courseId: 'web-workshop' }], dailyGoal: null, onboarding: { status: 'completed', at } },
  completed: { 'hello-web': at, 'unknown-preserved': at },
  attempts: [{ lessonId: 'hello-web', courseId: 'web-workshop', at, passed: true, failedTests: [] }],
  lessonLearning: { 'hello-web': { contentVersion: 1, completedStepIds: ['page', 'tags', 'attributes', 'files'], currentStepId: 'files', phase: 'understanding', understandingPassedAt: at, editorGuide: { status: 'completed', at } } },
  settings: { theme: 'dark', fontSize: 16, wordWrap: false },
};

async function seedProfile(page: Page, profile: Profile) {
  await page.goto('/');
  await page.getByRole('heading', { name: 'Что хочешь освоить?', exact: true }).waitFor();
  await page.evaluate(async ({ profile, draft }) => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('codepath-ai', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const transaction = db.transaction(['profile', 'drafts'], 'readwrite');
      transaction.objectStore('profile').put(profile, 'local');
      transaction.objectStore('drafts').put(draft, 'hello-web');
      transaction.oncomplete = () => { db.close(); resolve(); };
      transaction.onerror = () => { reject(transaction.error); db.close(); };
    };
  }), { profile, draft: solutions[0] });
  await page.reload();
}

async function completePythonChoice(page: Page) {
  await configureLanguageHome(page,'Python',false);
  await expect(page.getByRole('heading', { name: 'Python', level: 1, exact: true })).toBeVisible();
  await expect(page.getByRole('article', { name: 'Направление Python', exact: true }).getByText('Готовый курс', { exact: true })).toBeVisible();
  await expect(page.locator('.daily-card, .hero-art')).toHaveCount(0);
  await expect(page.locator('main')).not.toContainText('HTML');
}

test('only Python stays selected after reload and returning from settings or the web sandbox', async ({ page }) => {
  await page.goto('/');
  await completePythonChoice(page);
  await expect(page).toHaveTitle('Главная — CodePath');
  await expect(page.getByRole('link', { name: 'CodePath, главная', exact: true })).toBeVisible();
  await expect(page.locator('.sidebar-version')).toHaveCount(0);
  await expect(page.locator('.brand-ai')).toHaveCount(0);
  await expect.poll(async () => (await readStoredProfile(page)).learningPreferences?.interests).toEqual([{ kind: 'language', languageId: 'python' }]);
  expect((await readStoredProfile(page)).selectedCourseId).toBe('python-basics');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Python', level: 1, exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Изменить выбор', exact: true }).click();
  await page.getByRole('button', { name: 'Изменить предпочтения', exact: true }).click();
  await page.locator('.preferences-step').filter({hasText:'Языки'}).click();
  await expect(page.getByRole('checkbox', { name: 'Python', exact: true })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Веб-практикум', exact: true })).toHaveCount(0);
  await page.goto('/#/playground/web');
  await expect(page.getByRole('heading', { name: 'Веб-песочница', exact: true })).toBeVisible();
  await expect(page.getByText('Эта песочница выполняет только HTML, CSS и JavaScript. Python доступен отдельно в выборе среды', { exact: true })).toBeVisible();
  await expect(page.frameLocator('iframe').locator('body')).toBeVisible();
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Python', level: 1, exact: true })).toBeVisible();
  await expect(page.locator('.daily-card')).toHaveCount(0);
});

test('old web learner repeats onboarding with only Python without losing any practice data', async ({ page }) => {
  await seedProfile(page, oldWebProfile);
  await expect(page.locator('main[data-page="home"]')).toBeVisible();
  await page.goto('/#/settings');
  await page.getByRole('button',{name:'Изменить предпочтения',exact:true}).click();
  await page.locator('.preferences-step').filter({hasText:'Языки'}).click();await page.getByRole('button',{name:'Убрать Веб-практикум',exact:true}).click();
  await page.getByRole('checkbox',{name:'Python',exact:true}).check();
  await page.getByRole('button',{name:'Сохранить предпочтения',exact:true}).click();
  await expect.poll(async()=>(await readStoredProfile(page)).selectedCourseId).toBe('python-basics');
  await page.goto('/');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Python', level: 1, exact: true })).toBeVisible();
  const stored = await readStoredProfile(page);
  expect(stored.completed).toEqual(oldWebProfile.completed);
  expect(stored.attempts).toEqual(oldWebProfile.attempts);
  expect(stored.lessonLearning).toEqual(oldWebProfile.lessonLearning);
  expect(stored.settings).toMatchObject(oldWebProfile.settings);
  await page.goto('/#/learn/courses/web-workshop');
  await expect(page.getByText('1 из 6 занятий завершено', { exact: true })).toBeVisible();
  await expect(page.locator('.chapter-row')).toHaveCount(6);
  await page.goto('/#/learn/hello-web');
  await expect(page.frameLocator('iframe').getByRole('heading', { name: 'Привет, я разработчик', exact: true })).toBeVisible();
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Python', level: 1, exact: true })).toBeVisible();
  await expect(page.locator('.daily-card')).toHaveCount(0);
});

test('cached conflicting v0.2.2 profile, multiple languages and an explicit skip never promote web practice', async ({ page }) => {
  const cached: Profile = { ...oldWebProfile, learningPreferences: { ...oldWebProfile.learningPreferences!, interests: [{ kind: 'language', languageId: 'python' }] } };
  await seedProfile(page, cached);
  await expect(page.getByRole('heading', { name: 'Python', level: 1, exact: true })).toBeVisible();
  await expect(page.locator('.daily-card')).toHaveCount(0);
  await page.goto('/#/settings');
  await page.getByRole('button', { name: 'Изменить предпочтения', exact: true }).click();
  await page.locator('.preferences-step').filter({hasText:'Языки'}).click();
  while(await page.getByRole('button',{name:/Ещё языки/}).count())await page.getByRole('button',{name:/Ещё языки/}).click();
  await page.getByRole('checkbox', { name: 'TypeScript', exact: true }).check();
  await page.getByRole('button', { name: 'Сохранить предпочтения', exact: true }).click();
  await expect.poll(async () => (await readStoredProfile(page)).learningPreferences?.interests.length).toBe(2);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Ваши направления', exact: true })).toBeVisible();
  await expect(page.getByRole('article', { name: 'Направление Python', exact: true })).toBeVisible();
  await expect(page.getByRole('article', { name: 'Направление TypeScript', exact: true })).toBeVisible();
  await expect(page.locator('.daily-card')).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Ваши направления', exact: true })).toBeVisible();
  const beforeSkip=await readStoredProfile(page);
  await page.goto('/#/onboarding');
  await page.getByRole('button',{name:'Выберу позже',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Выберите, что хотите изучать',exact:true})).toBeVisible();
  const skipped=await readStoredProfile(page);
  expect(skipped.learningPreferences?.interests).toEqual([]);expect(skipped.selectedCourseId).toBeNull();
  expect(skipped.completed).toEqual(beforeSkip.completed);expect(skipped.attempts).toEqual(beforeSkip.attempts);
  await page.reload();
  await expect(page.getByRole('heading',{name:'Выберите, что хотите изучать',exact:true})).toBeVisible();
});

test('selected language home is accessible on desktop and mobile in both themes', async ({ page }) => {
  test.setTimeout(60000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await completePythonChoice(page);
  for (const theme of ['dark', 'light']) {
    await page.goto('/#/settings');
    await page.getByRole('button', { name: theme === 'dark' ? 'Тёмная' : 'Светлая', exact: true }).click();
    await page.goto('/');
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 960 });
      await expect(page.getByRole('heading', { name: 'Python', level: 1, exact: true })).toBeVisible();
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const audit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
      expect(audit.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) }))).toEqual([]);
      await page.screenshot({ path: 'test-results/interest-home-' + theme + '-' + width + '.png', fullPage: true });
    }
  }
});

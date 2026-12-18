import { expect, test, type Page } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';
import { tenLessonCurriculum } from './dynamic-fixtures.mjs';

const lesson = '/#/prepared/python-foundations-v1/greetings/practice';
const readyHeading = 'Текст и строки';

async function savedAttemptResults(page: Page) {
  return page.evaluate(async () => {
    const {loadProfile} = await import('/src/storage/database.ts');
    const saved = await loadProfile();
    const entry = saved?.dynamicLearning?.programs['prepared-python-foundations-v1']?.progress.greetings.activities?.entries['greetings-read'];
    return { attempts: entry?.attempts.map(attempt => attempt.passed) ?? [], theme: saved?.settings.theme };
  });
}

test('an older browser tab cannot overwrite the newer saved lesson or lose it while changing a setting', async ({ page, context }) => {
  await context.route('**/api/accounts/**', route => route.fulfill({
    json: new URL(route.request().url()).pathname.endsWith('/config') ? { configured: false } : { user: null, csrf: null }
  }));
  await context.route('**/api/tutor/status*', route => route.fulfill({ json: { available: true, session: 'synthetic-session', providerKind: 'cloud' } }));
  await seedSyntheticProfile(page, { theme: 'dark' });
  await page.goto(lesson);
  await expect(page.getByRole('heading', { name: readyHeading, exact: true })).toBeVisible();
  const staleLesson = await context.newPage();
  await staleLesson.goto(lesson);
  await expect(staleLesson.locator('.dynamic-practice-page').getByRole('radio').first()).toBeVisible();
  const staleSettings = await context.newPage();
  await staleSettings.goto('/#/settings');
  await expect(staleSettings.locator('.theme-option').filter({ hasText: 'Светлая' })).toBeVisible();

  await page.locator('.dynamic-practice-page').getByRole('radio').nth(1).check();
  await page.getByRole('button', { name: 'Проверить', exact: true }).click();
  await expect.poll(() => savedAttemptResults(page)).toEqual({ attempts: [false], theme: 'dark' });

  await staleSettings.locator('.theme-option').filter({ hasText: 'Светлая' }).click();
  await expect.poll(() => savedAttemptResults(page)).toEqual({ attempts: [false], theme: 'light' });

  await staleLesson.locator('.dynamic-practice-page').getByRole('radio').first().check();
  await staleLesson.getByRole('button', { name: 'Проверить', exact: true }).click();
  await expect(staleLesson.getByText(/История обучения изменилась в другой вкладке/)).toBeVisible();
  expect(await savedAttemptResults(page)).toEqual({ attempts: [false], theme: 'light' });

  await staleLesson.getByRole('button', { name: 'Обновить приложение', exact: true }).click();
  await staleLesson.locator('.dynamic-practice-page').getByRole('radio').first().check();
  await staleLesson.getByRole('button', { name: 'Проверить', exact: true }).click();
  await expect.poll(() => savedAttemptResults(page)).toEqual({ attempts: [false, true], theme: 'light' });
  await staleLesson.reload();
  await expect(staleLesson.getByRole('button', { name: 'Следующее задание', exact: true })).toBeVisible();
});


test('a failed IndexedDB publication keeps the generated job failed and leaves no phantom course', async ({ page, context }) => {
  await context.route('**/api/accounts/**', route => route.fulfill({
    json: new URL(route.request().url()).pathname.endsWith('/config') ? { configured: false } : { user: null, csrf: null }
  }));
  await context.route('**/api/tutor/status*', route => route.fulfill({ json: { available: true, session: 'synthetic-session', providerKind: 'local' } }));
  let admissions = 0;
  await context.route('**/api/tutor/jobs/*', route => {
    const id = new URL(route.request().url()).pathname.split('/').at(-1)!;
    if (route.request().method() === 'POST') {
      admissions++;
      return route.fulfill({ json: { id, state: 'generating' } });
    }
    return route.fulfill({ json: {
      id, state: 'generated', result: { source: 'external-model', providerKind: 'local', content: tenLessonCurriculum }
    } });
  });

  await seedSyntheticProfile(page);
  await page.goto('/#/studio');
  await page.evaluate(title => {
    const original = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      if (this.name === 'profile' && key === 'local' &&
          Object.values(value?.dynamicLearning?.programs ?? {}).some((program: any) => program.proposal.title === title)) {
        throw new DOMException('Synthetic study publication quota failure', 'QuotaExceededError');
      }
      return original.call(this, value, key);
    };
  }, tenLessonCurriculum.title);
  await page.getByRole('combobox', { name: 'Что изучать', exact: true }).selectOption('language:python');
  await page.getByRole('button', { name: 'Продолжить обучение', exact: true }).click();
  await expect.poll(() => page.evaluate(async () => {
    const { readGenerationRegistry } = await import('/src/ai/generation-jobs.ts');
    const job = (await readGenerationRegistry()).jobs.find(item => item.input.intent === 'curriculum-plan');
    return { phase: job?.phase, reason: job?.error };
  })).toEqual({ phase: 'failed', reason: 'Synthetic study publication quota failure' });
  await expect(page).toHaveURL(/#\/studio$/);
  await expect(page.getByRole('region', { name: 'Состояние генерации' }).getByRole('alert')).toBeVisible();
  expect(admissions).toBe(1);
  const persisted = await page.evaluate(async () => {
    const {loadProfile} = await import('/src/storage/database.ts');
    const profile = await loadProfile();
    return { courses: Object.keys(profile?.dynamicLearning?.programs ?? {}), legacy: Boolean(profile?.completed['hello-web']) };
  });
  expect(persisted).toEqual({ courses: [], legacy: true });
});

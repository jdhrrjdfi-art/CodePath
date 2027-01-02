import { expect, test, type Locator, type Page } from '@playwright/test';
import { readStoredProfile } from './onboarding-helpers';
import { compactMaterial } from './compact-lesson-fixture.mjs';
import { learningRequest, tenLessonCurriculum } from './dynamic-fixtures.mjs';

test.use({ locale: 'ru-RU', reducedMotion: 'reduce', serviceWorkers: 'block' });

const id = 'ru-generated-course';
const nodeId = 'rectangle-area';
const overviewPath = '/#/studio/' + id;
const theoryPath = overviewPath + '/' + nodeId;
const practicePath = theoryPath + '/practice';
const original = '?original=1';
const activities = compactMaterial.content.activitySet.items;
const effectiveLanguage = (locator: Locator) => locator.evaluate(node => node.closest('[lang]')?.getAttribute('lang'));

async function openFixture(page: Page, finished: boolean) {
  const origin = new URL(test.info().project.use.baseURL!).origin;
  const unexpected: string[] = [];
  await page.context().route('**/*', route => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin !== origin || url.pathname.startsWith('/api/tutor/jobs') || request.method() !== 'GET') {
      unexpected.push(request.method() + ' ' + url.pathname);
      return route.abort('blockedbyclient');
    }
    if (url.pathname.startsWith('/api/accounts/')) return route.fulfill({ json: { configured: false, user: null, csrf: null } });
    if (url.pathname === '/api/tutor/status') return route.fulfill({ json: { available: true, configured: true, state: 'configured', providerKind: 'local', session: 'fixture' } });
    if (url.pathname === '/api/feedback/config') return route.fulfill({ json: { configured: false, enabled: false } });
    if (url.pathname.startsWith('/api/')) return route.abort('blockedbyclient');
    return route.continue();
  });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Начать настройку', exact: true })).toBeVisible();
  await page.evaluate(async ({ id, nodeId, compactMaterial, tenLessonCurriculum, learningRequest, finished }) => {
    const { createProfile, saveProfile } = await import('/src/storage/database.ts');
    const { applyDynamic } = await import('/src/learning/dynamic.ts');
    let profile = createProfile();
    const at = '2026-12-17T18:00:00.000Z';
    profile.selectedCourseId = 'python-basics';
    profile.learningPreferences = { version: 1, interests: [{ kind: 'language', languageId: 'python' }], dailyGoal: null, onboarding: { status: 'completed', at } };
    profile.settings.interfaceLanguage = 'en';
    profile.aiSetup = { mode: 'local', modelId: 'qwen3-4b-q4km' };
    profile.aiConsent = { enabled: true, at };
    const dispatch = (action: Parameters<typeof applyDynamic>[1]) => { profile = applyDynamic(profile, action, at, crypto.randomUUID()); };
    dispatch({ kind: 'propose', program: { id, createdAt: at, providerKind: 'local', request: learningRequest, proposal: tenLessonCurriculum, progress: {}, materials: {} } });
    dispatch({ kind: 'accept', programId: id, curriculum: tenLessonCurriculum });
    // The finished variant uses conceptual questions so no real inference or
    // code execution is needed to reach the course-return link.
    const conceptual = Array.from({ length: 5 }, (_, index) => ({
      id: 'concept-' + (index + 1), kind: index === 4 ? 'multiple-choice' : 'single-choice', title: 'Понятие ' + (index + 1),
      prompt: 'Укажи проверочный вариант для вопроса ' + (index + 1),
      options: ['Вариант A', 'Вариант B', 'Вариант C'], answers: index === 4 ? [0, 1] : [0],
      explanation: 'Синтетическое пояснение', starter: null,
    }));
    const fixture = finished ? {
      ...compactMaterial, content: { ...compactMaterial.content,
        sections: compactMaterial.content.sections.map(section => ({ ...section, example: null })),
        practice: { kind: 'unavailable', reason: 'Синтетическая самопроверка' },
        activitySet: { version: 1, items: conceptual },
      },
    } : compactMaterial;
    // A fully completed synthetic course has no pending next lesson, so the
    // normal connected-study gate can remain available without admitting jobs.
    for (const target of finished ? tenLessonCurriculum.nodes.map(node => node.id) : [nodeId]) {
      dispatch({ kind: 'material', programId: id, nodeId: target, material: fixture });
      for (const activity of finished ? conceptual : compactMaterial.content.activitySet.items.slice(0, 1)) {
        dispatch({ kind: 'activity-answer', programId: id, nodeId: target, activityId: activity.id, answers: activity.answers });
      }
      dispatch({ kind: 'activity-select', programId: id, nodeId: target, activityId: finished ? conceptual.at(-1)!.id : compactMaterial.content.activitySet.items[1].id });
    }
    await saveProfile(profile);
  }, { id, nodeId, compactMaterial, tenLessonCurriculum, learningRequest, finished });
  await page.goto(practicePath);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Lesson language', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Read original', exact: true }).click();
  await expect(page).toHaveURL(origin + practicePath + original);
  return { origin, unexpected, region: page.getByRole('region', { name: 'Personalized topic exercises', exact: true }) };
}

test('Read original stays in one generated course across program, lesson, practice and reload', async ({ page }) => {
  const { origin, unexpected, region } = await openFixture(page, false);
  const activeExercise = activities[1].title;
  const exercise = region.getByRole('heading', { name: activeExercise, exact: true });
  await expect(exercise).toBeVisible();
  expect(await effectiveLanguage(exercise)).toBe('ru');
  expect(await effectiveLanguage(region.locator('.dynamic-task .lesson-prose').first())).toBe('ru');
  expect(await effectiveLanguage(region.getByRole('button', { name: 'Check', exact: true }))).toBe('en');
  // The top Back button and the program's Continue link should carry the
  // original-language choice for this program, not ask again at each route.
  await page.getByRole('link', { name: 'Back to program', exact: true }).click();
  await expect(page).toHaveURL(origin + overviewPath + original);
  const program = page.locator('.study-program-card');
  await expect(program.getByRole('heading', { name: tenLessonCurriculum.title, exact: true })).toBeVisible();
  await page.reload();
  await expect(program.getByRole('heading', { name: tenLessonCurriculum.title, exact: true })).toBeVisible();
  await program.getByRole('link', { name: 'Continue learning', exact: true }).click();
  await expect(page).toHaveURL(origin + theoryPath + original);
  const theory = page.getByRole('article', { name: 'Personalized topic theory', exact: true });
  await expect(theory).toBeVisible();
  expect(await effectiveLanguage(theory.locator('.study-chapter-copy').first())).toBe('ru');
  const continueTheory = theory.getByRole('button', { name: 'Continue', exact: true });
  expect(await effectiveLanguage(continueTheory)).toBe('en');
  await continueTheory.click();
  await theory.getByRole('link', { name: 'Go to exercises', exact: true }).click();
  await expect(page).toHaveURL(origin + practicePath + original);
  await expect(region.getByRole('heading', { name: activeExercise, exact: true })).toBeVisible();
  await expect(region.locator('.dynamic-lesson-progress > span')).toHaveText(/1\D+5/);
  await page.getByRole('button', { name: 'RU - Russian', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await expect.poll(async () => (await readStoredProfile(page)).settings.interfaceLanguage).toBe('ru');
  await page.reload();
  await expect(page).toHaveURL(origin + practicePath + original);
  const russianRegion = page.getByRole('region', { name: 'Задания персональной темы', exact: true });
  await expect(russianRegion.getByRole('heading', { name: activeExercise, exact: true })).toBeVisible();
  expect(await effectiveLanguage(russianRegion.getByRole('button', { name: 'Проверить', exact: true }))).toBe('ru');
  await expect(russianRegion.locator('.dynamic-lesson-progress > span')).toHaveText('Выполнено 1 из 5');
  expect(unexpected).toEqual([]);
});

test('the final exercise can return directly to the same original-language program', async ({ page }) => {
  const { origin, unexpected, region } = await openFixture(page, true);
  await expect(region.getByRole('heading', { name: 'Понятие 5', exact: true })).toBeVisible();
  await region.getByRole('link', { name: 'Back to program', exact: true }).click();
  await expect(page).toHaveURL(origin + overviewPath + original);
  await expect(page.locator('.study-program-card').getByRole('heading', { name: tenLessonCurriculum.title, exact: true })).toBeVisible();
  expect(unexpected).toEqual([]);
});

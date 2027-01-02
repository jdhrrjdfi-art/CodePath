import { expect, test } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';
import { activityMaterial, curriculum, learningRequest } from './dynamic-fixtures.mjs';

test.use({ viewport: { width: 390, height: 844 }, timezoneId: 'Europe/Moscow', serviceWorkers: 'block', reducedMotion: 'reduce' });

test('progress includes both saved formats of the same topic in the selected period', async ({ page, context, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { configured: false, available: false, user: null, csrf: null, session: null } });
    return route.continue();
  });
  await page.clock.setFixedTime(new Date('2026-12-18T12:00:00Z'));
  await seedSyntheticProfile(page, { theme: 'dark', interfaceLanguage: 'en' });
  const createdAt = '2026-12-01T10:00:00Z';
  const failed = (id: string, at: string) => ({ id, at, assisted: false, code: 'def solve(): pass',
    check: { passed: false, error: 'Synthetic incorrect solution', rows: [] } });
  const dynamic = {
    version: 1,
    materials: { geometry: { id: 'geometry', createdAt, providerKind: 'cloud', content: activityMaterial(),
      validation: { version: 1, at: createdAt, referencePassed: true, negativeRejected: true, activitySetVersion: 1 } } },
    programs: { geometry: { id: 'geometry', createdAt, providerKind: 'cloud', request: learningRequest, proposal: curriculum,
      accepted: { at: createdAt, curriculum }, materials: { 'rectangle-area': 'geometry' },
      progress: { 'rectangle-area': { hintLevel: 0, quizPassedAt: createdAt,
        attempts: [failed('old', createdAt), failed('retry', '2026-12-15T11:00:00Z')],
        activities: { version: 1, currentId: 'read-return', entries: { 'read-return': { hintLevel: 0, attempts: [
          { id: 'answer', at: '2026-12-17T10:00:00Z', assisted: false, passed: true, answers: [0] },
        ] } } },
      } },
    } },
  };
  await page.evaluate(async dynamic => {
    const { loadProfile, saveProfile } = await import('/src/storage/database.ts');
    const { isRestorableDynamic } = await import('/src/storage/dynamic-format.ts');
    if (!isRestorableDynamic(dynamic)) throw new Error('Invalid mixed-history fixture');
    const saved = (await loadProfile())!;
    await saveProfile({ ...saved, attempts: [], completed: {}, dynamicLearning: dynamic });
  }, dynamic);
  await page.goto('/#/progress');
  await page.reload();
  const dashboard = page.locator('.statistics-page');
  const value = (name: string) => dashboard.locator('.statistics-card').filter({ has: page.getByText(name, { exact: true }) }).locator('strong');
  await expect(value('Exercises reviewed')).toHaveText('2', { timeout: 4500 });
  await expect(value('Correct answers')).toHaveText('50%');
  await dashboard.getByRole('button', { name: 'All time', exact: true }).click();
  await expect(value('Exercises reviewed')).toHaveText('3');
  await expect(value('Correct answers')).toHaveText('33%');
  await expect(value('Exercises completed')).toHaveText('1');
  await dashboard.getByRole('button', { name: 'Week', exact: true }).click();
  await expect(value('Exercises reviewed')).toHaveText('2');
});

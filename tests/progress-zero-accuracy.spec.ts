import { expect, test } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';

test.use({
  locale: 'ru-RU',
  timezoneId: 'Europe/Moscow',
  serviceWorkers: 'block',
  reducedMotion: 'reduce',
  trace: 'off',
});

test('statistics distinguish measured zero accuracy from an empty period across local midnight', async ({ page, context, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { configured: false, available: false, user: null, csrf: null, session: null } });
    return route.continue();
  });
  await page.clock.setFixedTime(new Date('2026-12-18T21:20:00Z')); // Saturday 00:20 UTC+03.
  await seedSyntheticProfile(page);
  await page.evaluate(async () => {
    const { loadProfile, saveProfile } = await import('/src/storage/database.ts');
    const profile = (await loadProfile())!;
    profile.completed = {};
    profile.attempts = [
      ['2026-12-12T20:59:59Z', true],  // Dec 12 locally: just outside the rolling week.
      ['2026-12-12T21:00:00Z', false], // Dec 13 locally: first second of the rolling week.
      ['2026-12-18T20:59:59Z', false], // Dec 18 locally.
      ['2026-12-18T21:00:00Z', false], // Dec 19 locally, same UTC date as previous attempt.
    ].map(([at, passed]) => ({ lessonId: 'python-first-program', at: String(at), passed: Boolean(passed), failedTests: passed ? [] : ['synthetic'] }));
    await saveProfile(profile);
  });

  await page.goto('/#/progress');
  await page.reload();
  const dashboard = page.locator('.statistics-page');
  const card = (label: string) => dashboard.locator('.statistics-card').filter({ has: page.getByText(label, { exact: true }) });
  await expect(card('Заданий проверено')).toContainText('3');
  await expect(dashboard.locator('.statistics-bar-cell small')).toHaveText(['вс', 'пт', 'сб']);
  await expect(card('Верных ответов').locator('strong')).toHaveText('0%');
  const trend = dashboard.getByRole('img', { name: 'Доля верных ответов по датам: вс · сб', exact: true });
  await expect(trend.locator('path title')).toHaveText(['вс: 0% верно (0 из 1)', 'пт: 0% верно (0 из 1)', 'сб: 0% верно (0 из 1)']);

  await dashboard.getByRole('button', { name: 'Всё время', exact: true }).click();
  await expect(card('Заданий проверено')).toContainText('4');
  await expect(card('Верных ответов').locator('strong')).toHaveText('25%');

  await page.clock.setFixedTime(new Date('2027-01-04T21:20:00Z'));
  await page.reload();
  await expect(dashboard.getByText('За этот период занятий пока нет', { exact: true })).toBeVisible();
  await expect(card('Верных ответов')).toHaveCount(0);
  await expect(dashboard.getByRole('heading', { name: 'Динамика ответов', exact: true })).toHaveCount(0);
});

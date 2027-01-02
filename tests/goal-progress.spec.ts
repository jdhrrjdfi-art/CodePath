import { test, expect } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';
import { readStoredProfile } from './onboarding-helpers';

test('statistics retain real period and metric controls without requesting automatic AI reports', async ({ page }) => {
  let reports = 0;
  await page.route('**/api/tutor', route => { reports++; return route.fulfill({ status: 503, json: { error: 'No automatic model request expected' } }); });
  await seedSyntheticProfile(page);
  const before = await readStoredProfile(page);
  await page.goto('/#/progress');
  await expect(page.locator('.statistics-page')).toHaveCount(1);
  await expect(page.getByRole('heading', { name: 'Твоя статистика', exact: true })).toBeVisible();
  const periods = page.getByRole('group', { name: 'Период статистики', exact: true });
  for (const period of ['Неделя', 'Месяц', 'Год', 'Всё время']) {
    const button = periods.getByRole('button', { name: period, exact: true });
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
  }
  const metrics = page.getByRole('group', { name: 'Показатель графика', exact: true });
  await metrics.getByRole('button', { name: 'Задания', exact: true }).click();
  await expect(metrics.getByRole('button', { name: 'Задания', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await metrics.getByRole('button', { name: 'Минуты', exact: true }).click();
  await expect(metrics.getByRole('button', { name: 'Минуты', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.statistics-cards .statistics-card')).toHaveCount(4);
  await page.getByRole('group', { name: 'Период статистики', exact: true }).getByRole('button', { name: 'Всё время', exact: true }).click();
  await expect(page.locator('.statistics-card').nth(1).locator('strong')).toHaveText('2');
  await expect(page.locator('.statistics-card').nth(2).locator('strong')).toHaveText('1');
  await page.screenshot({ path: 'test-results/cp041-statistics-desktop.png', fullPage: true, animations: 'disabled' });
  await page.goto('/#/knowledge');
  await expect(page.locator('.statistics-page')).toHaveCount(1);
  await expect(page.getByRole('heading', { name: 'Мои знания', exact: true })).toBeVisible();
  await page.getByRole('button', { name: /English/ }).click();
  await expect(page.getByRole('heading', { name: 'My knowledge', exact: true })).toBeVisible();
  expect(reports).toBe(0);
  expect((await readStoredProfile(page)).completed).toEqual(before.completed);
  expect((await readStoredProfile(page)).attempts).toEqual(before.attempts);
});

test('My Path continues the active course without horizontal overflow in both themes on mobile', async ({ page }) => {
  await seedSyntheticProfile(page);
  await page.evaluate(async () => {
    const { loadProfile, saveProfile } = await import('/src/storage/database.ts');
    const profile = (await loadProfile())!;
    profile.aiSetup = { mode: 'none', modelId: 'qwen3-4b-q4km' };
    await saveProfile(profile);
  });
  await page.reload();
  await page.setViewportSize({ width: 390, height: 844 });
  for (const theme of ['Светлая', 'Тёмная']) {
    await page.goto('/#/settings');
    await page.getByRole('button', { name: theme, exact: true }).click();
    await page.goto('/#/progress');
    await expect(page.locator('.statistics-page')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.goto('/#/learn');
    await expect(page.getByRole('heading', { name: 'Мой путь', exact: true })).toBeVisible();
    await expect(page.getByText('Курсы и прогресс из твоих предпочтений', { exact: true })).toHaveCount(0);
    await expect(page.locator('.path-branch-current')).toHaveCount(0);
    const activeCourse = page.locator('.path-course-card.is-active');
    await expect(activeCourse).toBeVisible();
    await activeCourse.getByRole('link', { name: 'Все уроки', exact: true }).focus();
    await page.screenshot({ path: `test-results/cp041-my-path-${theme === 'Светлая' ? 'light' : 'dark'}-390.png`, fullPage: true, animations: 'disabled' });
    await activeCourse.locator('.path-course-actions .button-primary').click();
    await expect(page).toHaveURL(/#\/learn\//);
  }
});

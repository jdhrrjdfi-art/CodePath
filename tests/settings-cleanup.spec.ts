import { expect, test } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';

test('settings omit redundant sound controls and show the website version', async ({ page }, info) => {
  await seedSyntheticProfile(page);
  await page.goto('/#/settings');
  await expect(page.getByText('Успехи в обучении', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Нажатия и переключения', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Выбрать режим ИИ', { exact: true })).toHaveCount(0);
  const about = page.getByRole('region', { name: 'О сайте', exact: true });
  const response = await page.request.get('/version.json');
  expect(response.ok()).toBe(true);
  const source = await response.json();
  expect(source.version).toMatch(/^\d+\.\d+\.\d+\.[1-9]\d*$/);
  expect(source.commit).toMatch(/^[a-f0-9]{40}$/);
  await expect(about.locator('.app-about-version')).toHaveText('CodePath · ' + source.version);
  await expect(about.locator('.app-about-version')).toHaveAttribute('data-commit', source.commit);
  await expect(about).not.toContainText('Сайт в разработке');
  await expect(about).not.toContainText('Patch');
  await about.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('settings-cleanup.png') });
});

test('onboarding P follows the selected accent without an extra wordmark', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.setup-header .brand-wordmark')).toHaveCount(0);
  const logo = page.locator('.setup-header .codepath-emblem');
  await expect(logo).toBeVisible();
  const colors = await logo.evaluate(element => {
    const root = document.documentElement;
    const previous = root.style.getPropertyValue('--accent');
    const path = element.querySelectorAll('path')[1];
    root.style.setProperty('--accent', 'rgb(222, 70, 105)');
    const first = getComputedStyle(path).stroke;
    root.style.setProperty('--accent', 'rgb(80, 180, 210)');
    const second = getComputedStyle(path).stroke;
    if (previous) root.style.setProperty('--accent', previous); else root.style.removeProperty('--accent');
    return [first, second];
  });
  expect(colors).toEqual(['rgb(222, 70, 105)', 'rgb(80, 180, 210)']);
});

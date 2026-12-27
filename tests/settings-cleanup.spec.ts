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

test('onboarding shows one CodePath wordmark and the P follows the selected accent', async ({ page }) => {
  await page.goto('/');
  const header = page.locator('.setup-header');
  await expect(header.locator('.brand-wordmark')).toHaveText(['CodePath']);
  const brand = header.getByRole('img', { name: 'CodePath', exact: true });
  await expect(brand.locator('.brand-wordmark')).toBeVisible();
  const logo = brand.locator('.codepath-emblem');
  await expect(logo).toBeVisible();
  const letterP = logo.locator('path').nth(1);
  const previous = await page.evaluate(() => document.documentElement.style.getPropertyValue('--accent'));
  try {
    for (const color of ['rgb(222, 70, 105)', 'rgb(80, 180, 210)']) {
      await page.evaluate(value => document.documentElement.style.setProperty('--accent', value), color);
      await expect(letterP).toHaveCSS('stroke', color);
    }
  } finally {
    await page.evaluate(value => document.documentElement.style.setProperty('--accent', value), previous);
  }
});

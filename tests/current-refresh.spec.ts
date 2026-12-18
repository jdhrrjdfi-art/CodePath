import { expect, test } from '@playwright/test';
import { mockAiSetup } from './onboarding-helpers';

test('onboarding, system theme, sandbox search and persistent limit display', async ({ page }) => {
  await mockAiSetup(page);
  await page.route('**/api/tutor/status', route => route.fulfill({json:{available:true,configured:true,hourly:{used:0,limit:60000,resetAt:Date.now()+3600000},budgetApplies:true,serverNow:Date.now()}}));
  await page.goto('/');
  await expect(page.getByText('Шаг 1 из 3')).toBeVisible();
  await page.getByRole('button', {name:'Продолжить'}).click();
  await expect(page.getByText('Шаг 2 из 3')).toBeVisible();
  await page.getByRole('button', {name:'Продолжить'}).click();
  await expect(page.getByText('Шаг 3 из 3')).toBeVisible();
  await expect(page.getByRole('button',{name:'Завершить',exact:true})).toBeDisabled();
  await page.getByRole('button',{name:'Подключить',exact:true}).click();
  await page.getByRole('button', {name:'Завершить',exact:true}).click();
  await expect(page.locator('.sidebar-hour-limit')).toContainText('Лимит ИИ');
  await page.goto('/#/settings');
  await page.getByRole('button', {name:/Как в системе/}).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', /dark|light/);
  await page.emulateMedia({colorScheme:'dark'});
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
  await page.emulateMedia({colorScheme:'light'});
  await expect(page.locator('html')).toHaveAttribute('data-theme','light');
  await page.goto('/#/playground');
  await page.getByRole('searchbox', {name:'Язык программирования'}).fill('Zig');
  await page.getByRole('link', {name:'Открыть черновик: Zig'}).click();
  await expect(page.getByText('Для этого языка среда выполнения пока недоступна.')).toBeVisible();
});

test('guest can see CodePath Pro and is prompted to sign in', async ({page}) => {
  await mockAiSetup(page);
  await page.route('**/api/tutor/status', route => route.fulfill({json:{available:true,configured:true}}));
  await page.goto('/');
  await page.getByRole('button',{name:'Продолжить'}).click();
  await page.getByRole('button',{name:'Продолжить'}).click();
  await page.getByRole('button',{name:'Подключить',exact:true}).click();
  await page.getByRole('button',{name:'Завершить',exact:true}).click();
  await page.getByRole('button',{name:'CodePath Pro'}).click();
  await page.getByRole('button',{name:'Войти для оформления'}).click();
  await expect(page.getByRole('dialog',{name:'Войти через'})).toBeVisible();
});

test('mobile course choices survive going back and reloading the draft', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Группа: ИИ и данные' }).click();
  await page.getByRole('button', { name: 'Продолжить' }).click();
  const math = page.getByRole('button', { name: /^Математика для ИИ и данных/ });
  await expect(page.getByRole('button', { name: /Основы информатики/ })).toBeVisible();
  await math.click();
  await expect(math).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Назад', exact: true }).click();
  await page.getByRole('button', { name: 'Продолжить' }).click();
  await page.reload();
  await expect(math).toHaveAttribute('aria-pressed', 'true');
  await math.click();
  await expect(math).toHaveAttribute('aria-pressed', 'false');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

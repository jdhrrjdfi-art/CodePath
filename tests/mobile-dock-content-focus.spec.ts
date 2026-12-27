import { expect, test } from '@playwright/test';

test('keyboard navigation from the mobile dock enters the new content; pointer navigation does not steal focus', async ({ page }) => {
  await page.setViewportSize({width: 390, height: 844});
  await page.route('**/api/**', route => route.fulfill({json: {configured: false, user: null}}));
  await page.goto('/#/learn');
  const main = page.getByRole('main');
  const dock = page.locator('nav.mobile-nav');
  const progress = dock.locator('a[href="#/progress"]');
  const playground = dock.locator('a[href="#/playground"]');
  await expect(main).toHaveAttribute('data-page', 'learn');
  await playground.focus();
  await page.keyboard.press('Tab');
  await expect(progress).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(main).toHaveAttribute('data-page', 'progress');
  await expect(main).toBeFocused({timeout: 2000});
  await page.keyboard.press('Tab');
  await expect(main.locator('button').first()).toBeFocused();

  const learn = dock.locator('a[href="#/learn"]');
  await learn.click();
  await expect(main).toHaveAttribute('data-page', 'learn');
  await expect(learn).toBeFocused();
});
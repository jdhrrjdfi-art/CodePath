import { expect, test } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';

test('rotating a phone does not leave the result of a web run hidden behind the editor', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSyntheticProfile(page);
  await page.goto('/#/playground/web');
  const grid = page.locator('.workspace-layout.practice-grid');
  const code = grid.locator('.code-panel');
  const result = grid.locator('.result-panel');
  const run = code.locator('[data-feedback="run"]');
  const tabs = page.locator('.mobile-workspace-tabs');
  await expect(run).toBeEnabled();
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(tabs).toBeVisible();
  await expect(result).toBeHidden();
  await run.click();
  await expect(result).toBeVisible({ timeout: 4000 });
  await expect(result.frameLocator('iframe').getByRole('heading', { name: 'Synthetic web draft' })).toBeVisible();
  await tabs.locator('[data-guide-panel="code"]').click();
  await expect(run).toBeVisible();
  await page.setViewportSize({ width: 1366, height: 820 });
  await expect(tabs).toBeHidden();
  await run.click();
  await expect(code).toBeVisible();
  await expect(result).toBeVisible();
  await expect(grid).toHaveAttribute('data-mobile-view', 'code');
});
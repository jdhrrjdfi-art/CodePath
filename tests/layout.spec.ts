import { expect, test } from '@playwright/test';
import { openFirstPractice } from './learning-helpers';
import { configureWebCourse } from './onboarding-helpers';
import AxeBuilder from '@axe-core/playwright';

test('screens adapt without horizontal overflow and meet core WCAG checks', async ({ page }) => {
  test.setTimeout(60000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: width > 1000 ? 1100 : 844 });
    for (const route of ['/', '/#/learn', '/#/learn/courses/web-workshop', '/#/learn/courses/python-basics', '/#/progress', '/#/settings', '/#/learn/hello-web', '/#/playground']) {
      await page.goto(route);
      await expect(page.locator('main h1').first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), route + ' at ' + width).toBe(true);
    }
  }
  await page.setViewportSize({ width: 1440, height: 1100 });
  await configureWebCourse(page);
  await expect(page.getByRole('button', { name: 'Сделать первый шаг', exact: true })).toBeVisible();
  await page.goto('/');
  const homeAudit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(homeAudit.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) }))).toEqual([]);
  await page.screenshot({ path: 'test-results/home-desktop.png', fullPage: true, animations: 'disabled' });
  await page.goto('/#/learn/hello-web');
  await openFirstPractice(page);
  await expect(page.getByRole('textbox', { name: 'Редактор html' })).toBeVisible();
  await page.screenshot({ path: 'test-results/learning-desktop.png', fullPage: true, animations: 'disabled' });
  const learningAudit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(learningAudit.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) }))).toEqual([]);
  await page.goto('/#/settings');
  await page.getByRole('button', { name: 'Светлая', exact: true }).click();
  await page.waitForFunction(() => !document.documentElement.hasAttribute('data-palette-transition'), null, { timeout: 5000 });
  const settingsAudit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(settingsAudit.violations.map(({ id, nodes }) => ({ id, nodes: nodes.map((node) => ({ target: node.target, checks: node.any.map((check) => check.data) })) }))).toEqual([]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.screenshot({ path: 'test-results/home-mobile-light.png', fullPage: true, animations: 'disabled' });
});

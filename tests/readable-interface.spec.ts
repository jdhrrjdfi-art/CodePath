import { expect, test } from '@playwright/test';
import { seedSyntheticProfile, readRecords } from './controls-helpers';

test('interface captions remain readable across routes and widths without changing editor preferences or drafts', async ({ page }) => {
  await seedSyntheticProfile(page);
  const before = await readRecords(page);
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    for (const route of ['/', '/learn', '/playground', '/progress', '/settings']) {
      await page.goto('/#' + route);
      await expect(page.locator('main')).toBeVisible();
      const tiny = await page.locator('body').evaluate(body => [...body.querySelectorAll<HTMLElement>('*')].filter(element => {
        if (element.closest('.monaco-editor, svg, [aria-hidden="true"]') || ![...element.childNodes].some(node => node.nodeType === Node.TEXT_NODE && node.textContent?.trim())) return false;
        const box = element.getBoundingClientRect(), style = getComputedStyle(element);
        return box.width > 0 && box.height > 0 && style.visibility !== 'hidden' && style.display !== 'none' && parseFloat(style.fontSize) < 14;
      }).map(element => ({ selector: element.className || element.tagName, text: element.textContent?.slice(0, 70), size: getComputedStyle(element).fontSize })));
      expect(tiny, width + ' ' + route).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), width + ' ' + route).toBe(true);
    }
    await page.screenshot({ path: 'test-results/readable-settings-' + width + '.png', fullPage: true, animations: 'disabled' });
  }
  const after = await readRecords(page);
  expect(after.drafts).toEqual(before.drafts);
  expect(after.profile.local.settings).toEqual(before.profile.local.settings);
});

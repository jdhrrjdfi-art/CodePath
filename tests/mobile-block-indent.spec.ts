import { expect, test } from '@playwright/test';
import { readRecords, seedSyntheticProfile } from './controls-helpers';

test.use({
  viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36',
});

test('indenting selected mobile Python lines preserves the selected program and the next line', async ({ page }) => {
  await page.route('**/api/**', route => route.fulfill({ json: { available: false, session: null } }));
  await seedSyntheticProfile(page, { interfaceLanguage: 'en' });
  await page.goto('/#/playground/python');
  const editor = page.locator('textarea.mobile-code-input');
  const source = 'one = 1\ntwo = 2\nprint(one + two)';
  await editor.fill(source);
  await expect.poll(async () => (await readRecords(page)).drafts['source:python:playground']).toMatchObject({ source });
  const tabSize = await editor.evaluate(el => Number(getComputedStyle(el).tabSize));
  expect(tabSize).toBeGreaterThan(0);
  const pad = ' '.repeat(tabSize);
  const expected = pad + 'one = 1\n' + pad + 'two = 2\nprint(one + two)';
  await editor.press('Control+Home');
  await editor.press('Shift+ArrowDown');
  await editor.press('Shift+ArrowDown');
  await expect.poll(() => editor.evaluate(el => (el as HTMLTextAreaElement).selectionEnd)).toBe(source.indexOf('print'));
  await page.locator('.mobile-code-suggestions button').tap();
  await expect(editor).toHaveValue(expected, { timeout: 2500 });
  await expect.poll(async () => (await readRecords(page)).drafts['source:python:playground']).toMatchObject({ source: expected });
  await page.reload();
  await expect(editor).toHaveValue(expected);
});
import { expect, test } from '@playwright/test';
import { readRecords, seedSyntheticProfile } from './controls-helpers';

test.use({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36',
});

for (const fixture of [
  { locale: 'ru', native: false, result: 'Результат', code: 'Мой код' },
  { locale: 'en', native: true, result: 'Result', code: 'My code' },
] as const) test('returning to Python code focuses the mobile input: ' + fixture.locale, async ({ page }) => {
  if (fixture.native) await page.addInitScript(() => Object.defineProperty(navigator, 'userAgent', {
    configurable: true, value: navigator.userAgent + ' CodePathAndroidApp/1',
  }));
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({ json: path === '/api/accounts/config' ? { configured: false } :
      path === '/api/accounts/me' ? { user: null } : { available: false, session: null } });
  });
  await seedSyntheticProfile(page, { interfaceLanguage: fixture.locale });
  await page.goto('/#/playground/python');
  const editor = page.locator('textarea.mobile-code-input');
  await expect(editor).toBeVisible();
  await page.getByRole('button', { name: fixture.result, exact: true }).tap();
  await expect(editor).toBeHidden();
  await page.getByRole('button', { name: fixture.code, exact: true }).tap();
  await expect(editor).toBeFocused({ timeout: 3500 });

  // Typing immediately after the panel switch updates the existing draft.
  const source = 'print("focused mobile editor")\n';
  await page.keyboard.press('Control+A');
  await page.keyboard.insertText(source);
  await expect(editor).toHaveValue(source);
  await expect.poll(async () => (await readRecords(page)).drafts['source:python:playground']).toMatchObject({ source });
});

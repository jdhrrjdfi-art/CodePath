import { expect, test } from '@playwright/test';
import { readRecords, seedSyntheticProfile } from './controls-helpers';

test.use({
  viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36',
});

test('mobile Python preserves existing Windows line endings across blur and real edits', async ({ page }) => {
  const original = 'print("first")\r\nprint("second")';
  await page.route('**/api/**', route => route.fulfill({ json: { available: false, session: null } }));
  await seedSyntheticProfile(page);
  await page.evaluate(async source => {
    const { saveSourceDraft } = await import('/src/storage/database.ts');
    await saveSourceDraft('python', 'playground', source);
  }, original);
  await page.goto('/#/playground/python');
  const editor = page.locator('textarea.mobile-code-input');
  await expect(editor).toHaveValue(original.replaceAll('\r\n', '\n'));

  await editor.tap();
  await page.getByRole('button', { name: 'Результат', exact: true }).tap();
  await expect(editor).toBeHidden();
  // Complete a later synthetic write through the same store before checking
  // for a queued, unintended write from the preceding blur.
  await page.evaluate(async () => {
    const { saveSourceDraft } = await import('/src/storage/database.ts');
    await saveSourceDraft('python', 'newline-fixture-barrier', 'fixture');
  });
  expect((await readRecords(page)).drafts['source:python:playground']).toMatchObject({ source: original });

  await page.getByRole('button', { name: 'Мой код', exact: true }).tap();
  await expect(editor).toBeFocused();
  await page.keyboard.press('Control+End');
  await page.keyboard.press('Enter');
  await page.keyboard.insertText('print("third")');

  const saved = original + '\r\nprint("third")';
  await expect.poll(async () => (await readRecords(page)).drafts['source:python:playground']).toMatchObject({ source: saved });
  await page.reload();
  await expect(editor).toHaveValue(saved.replaceAll('\r\n', '\n'));
  expect((await readRecords(page)).drafts['source:python:playground']).toMatchObject({ source: saved });
});

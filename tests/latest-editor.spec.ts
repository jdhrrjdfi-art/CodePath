import { expect, test, type Page } from '@playwright/test';
import { seedSyntheticProfile, writePython, readRecords } from './controls-helpers';
import { selectDesignOption } from './select-helpers';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/tutor/**', route => route.abort());
});

async function python(page: Page) {
  await seedSyntheticProfile(page);
  await page.goto('/#/playground/python');
  const editor = page.getByRole('textbox', { name: 'Редактор python', exact: true });
  await editor.focus();
  await editor.press('ControlOrMeta+A');
  await editor.press('Backspace');
  return editor;
}

test('desktop Python completion inserts once, saves, reloads and runs real Python', async ({ page }) => {
  const editor = await python(page);
  await page.keyboard.type('pri', { delay: 50 });
  await expect(page.locator('.suggest-widget .monaco-list-row').filter({ hasText: 'print' }).first()).toBeVisible();
  await editor.press('Enter');
  await expect.poll(async () => (await readRecords(page)).drafts['source:python:playground']).toMatchObject({ source: 'print()' });
  await writePython(page, 'print("latest-version-ok")');
  await page.getByRole('button', { name: 'Запустить', exact: true }).click();
  await expect(page.getByRole('log', { name: 'Вывод программы Python' })).toContainText('latest-version-ok', { timeout: 60000 });
  await page.reload();
  await expect(page.locator('.monaco-editor')).toBeVisible();
  await expect.poll(async () => (await readRecords(page)).drafts['source:python:playground']).toMatchObject({ source: 'print("latest-version-ok")' });
});

test('desktop JavaScript language worker provides real object members', async ({ page }) => {
  await seedSyntheticProfile(page); await page.goto('/#/playground/javascript');
  const editor = page.getByRole('textbox', { name: 'Редактор javascript', exact: true });
  await editor.focus(); await editor.press('ControlOrMeta+A');
  await page.keyboard.insertText('const student = { age: 20, name: "Sam" };\nstudent');
  await page.keyboard.type('.');
  await expect(page.locator('.suggest-widget .monaco-list-row').filter({ hasText: 'age' }).first()).toBeVisible();
  await expect(page.locator('.suggest-widget .monaco-list-row').filter({ hasText: 'name' }).first()).toBeVisible();
});

test('production build serves its own JS, HTML and CSS workers and provides completions offline', async ({ page }) => {
  const root = path.resolve('dist');
  const workers: string[] = [];
  await page.route('https://latest-preview.codepath.local/**', async route => {
    const file = new URL(route.request().url()).pathname;
    const target = path.resolve(root, '.' + (file === '/' ? '/index.html' : file));
    if (!target.startsWith(root + path.sep)) return route.abort();
    try {
      if (file.includes('worker-')) workers.push(file);
      const types: Record<string, string> = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' };
      await route.fulfill({ status: 200, contentType: types[path.extname(target)] ?? 'application/octet-stream', body: await readFile(target) });
    } catch { await route.fulfill({ status: 404, body: 'Missing packaged asset' }); }
  });
  for (const [language, file, source, label, worker] of [
    ['javascript', 'script.js', 'const student = { age: 20 };\nstudent.', 'age', 'ts.worker-'],
    ['html', 'index.html', '<di', 'div', 'html.worker-'],
    ['css', 'style.css', 'body { col', 'color', 'css.worker-'],
  ]) {
    await page.goto('https://latest-preview.codepath.local/#/playground/javascript');
    await page.getByRole('tab', { name: file, exact: true }).click();
    const editor = page.getByRole('textbox', { name: 'Редактор ' + language, exact: true });
    await editor.focus(); await editor.press('ControlOrMeta+A');
    await page.keyboard.insertText(source); await editor.press('ControlOrMeta+Space');
    await expect(page.locator('.suggest-widget .monaco-list-row').filter({ hasText: label }).first()).toBeVisible();
    expect(workers.some(file => file.includes(worker))).toBe(true);
  }
});

test.describe('Android native input (Chromium emulation, not physical IME)', () => {
  test.use({ userAgent: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36', viewport: { width: 390, height: 844 } });

  test('completion by Enter and touch inserts once, ordinary Enter works and reload preserves code', async ({ page }) => {
    const editor = await python(page);
    await expect(page.locator('.mobile-code-input')).toBeVisible();
    await expect(page.locator('.monaco-editor')).toHaveCount(0);
    await editor.fill('pri'); await editor.press('Enter');
    await expect(editor).toHaveValue('print()');
    expect(await editor.evaluate((input: HTMLTextAreaElement) => input.selectionStart)).toBe(6);
    await editor.fill('pri');
    await page.getByRole('option').filter({ hasText: 'print' }).first().click();
    await expect(editor).toHaveValue('print()');
    await editor.fill('print("mobile-ok")'); await editor.press('Escape'); await editor.press('End'); await editor.press('Enter');
    await expect(editor).toHaveValue('print("mobile-ok")\n');
    await expect.poll(async () => (await readRecords(page)).drafts['source:python:playground']).toMatchObject({ source: 'print("mobile-ok")\n' });
    await page.getByRole('button', { name: 'Запустить', exact: true }).click();
    await expect(page.getByRole('log', { name: 'Вывод программы Python' })).toContainText('mobile-ok', { timeout: 60000 });
    await page.reload(); await expect(page.getByRole('textbox', { name: 'Редактор python', exact: true })).toHaveValue('print("mobile-ok")\n');
  });

  test('synthetic composition never accepts Enter as a completion and switching files loses no draft', async ({ page }) => {
    const editor = await python(page);
    await editor.fill('pri');
    await editor.dispatchEvent('compositionstart', { data: 'pri' });
    await editor.dispatchEvent('keydown', { key: 'Enter', code: 'Enter', isComposing: true });
    await expect(editor).toHaveValue('pri');
    await editor.dispatchEvent('compositionend', { data: 'pri' });
    await page.getByRole('option').filter({ hasText: 'print' }).first().click();
    await expect(editor).toHaveValue('print()');
    await page.goto('/#/playground/cpp');
    await expect(page.getByRole('textbox', { name: 'Редактор cpp', exact: true })).toBeVisible();
    await page.goto('/#/playground/python');
    await expect(page.getByRole('textbox', { name: 'Редактор python', exact: true })).toHaveValue('print()');
  });
});

test('all twelve sound choices are wired to preview and persist, mute remains effective', async ({ page }) => {
  await seedSyntheticProfile(page); await page.goto('/#/settings');
  await page.getByRole('switch', { name: 'Звуки интерфейса', exact: true }).click();
  const presets = await page.evaluate(async () => Object.keys((await import('/src/audio/sound-presets.ts')).soundPresets));
  expect(presets).toHaveLength(12);
  for (const preset of presets) {
    await selectDesignOption(page, 'Звуковой пресет', preset);
    await page.getByRole('button', { name: 'Прослушать', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Сигнал воспроизведён браузером' })).toBeVisible();
  }
  await page.reload();
  await expect(page.getByRole('switch', { name: 'Звуки интерфейса', exact: true })).toBeChecked();
  await page.getByLabel(/Громкость звуков/).fill('0');
  await expect(page.getByRole('button', { name: 'Прослушать', exact: true })).toBeDisabled();
  await page.getByRole('switch', { name: 'Звуки интерфейса', exact: true }).click();
  await page.reload();
  await expect(page.getByRole('switch', { name: 'Звуки интерфейса', exact: true })).not.toBeChecked();
});

import { expect, test } from '@playwright/test';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { androidOrigin, offlineTutorStatus, prepareAndroidAssets } from '../scripts/android/assets.mjs';
import { firstPythonPractice, writePython } from './controls-helpers';
import { readStoredProfile } from './onboarding-helpers';

test.use({ baseURL: androidOrigin });

test('packaged Android HTTPS assets run actual Python and keep drafts offline without exposing unavailable exports or AI', async ({ page }) => {
  test.setTimeout(120000);
  const directory = await mkdtemp(path.join(tmpdir(), 'codepath-android-browser-'));
  const assets = path.join(directory, 'web');
  const manifest = await prepareAndroidAssets(path.resolve('dist'), assets, process.cwd());
  const allowed = new Set([...manifest.files.map(file => '/' + file.path), '/android-assets.json']);
  const external: string[] = [];
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== androidOrigin) { external.push(url.origin); await route.abort(); return; }
    if (url.pathname === '/api/tutor/status') { await route.fulfill({ json: offlineTutorStatus }); return; }
    if (url.pathname.startsWith('/api/')) { await route.fulfill({ status: 503, json: { error: 'ИИ в Android ещё не подключён' } }); return; }
    const relative = url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname);
    if (!allowed.has(relative)) { await route.fulfill({ status: 404, body: 'Unavailable' }); return; }
    const types: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.zip': 'application/zip', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.svg': 'image/svg+xml', '.json': 'application/json' };
    await route.fulfill({ status: 200, contentType: types[path.extname(relative)] ?? 'text/plain', body: await readFile(path.join(assets, relative.slice(1))) });
  });
  await page.goto('/');
  await expect(page).toHaveTitle('Главная — CodePath');
  await expect(page.locator('.brand').first()).toHaveText('CodePath');
  await expect(page.locator('.brand-ai')).toHaveCount(0);
  expect(await page.evaluate(() => ({ secure: isSecureContext, randomId: typeof crypto.randomUUID }))).toEqual({ secure: true, randomId: 'function' });
  await page.locator('.language-group-card').first().click();
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Python', exact: true }).check();
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await expect(page.getByRole('radio', { name: /На этом устройстве/ })).toBeDisabled();
  await page.getByRole('radio', { name: /Пока без ИИ/ }).click();
  await page.getByRole('button', { name: 'Продолжить без ИИ', exact: true }).click();
  await page.getByRole('button', { name: 'Завершить настройку', exact: true }).click();
  await firstPythonPractice(page);
  await expect(page.getByRole('link', { name: 'CodePath - главная', exact: true })).toBeVisible();
  await expect(page.locator('.brand-link .brand')).toHaveText('CodePath');
  await expect(page.locator('.sidebar-version')).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText('CodePath AI');
  await expect(page.getByRole('button', { name: 'Скачать код', exact: true })).toHaveCount(0);
  await writePython(page, 'print("wrong")');
  await page.getByRole('button', { name: 'Проверить', exact: true }).click();
  await expect(page.locator('.test-feedback')).toBeVisible();
  await expect(page.locator('.test-feedback')).not.toHaveClass(/test-success/);
  const programs = ['print("Привет, мир!")', 'print("Мира")', 'print("Моя первая идея")\nprint("Моя вторая идея")'];
  for (const [index, source] of programs.entries()) {
    await writePython(page, source);
    await page.getByRole('button', { name: 'Запустить', exact: true }).click();
    await expect(page.getByRole('log', { name: 'Вывод программы Python', exact: true })).toContainText(index === 0 ? 'Привет, мир!' : index === 1 ? 'Мира' : 'Моя вторая идея');
    await page.getByRole('button', { name: 'Проверить', exact: true }).click();
    await expect(page.locator('.test-success')).toBeVisible();
    if (index < 2) await page.getByRole('button', { name: 'Следующее упражнение', exact: true }).click();
  }
  await page.reload();
  await expect(page.locator('.monaco-editor')).toContainText('Моя вторая идея');
  expect((await readStoredProfile(page)).completed['python-first-program']).toBeTruthy();
  await page.goto('/#/settings');
  await expect(page.getByText(/Тестовая APK сохраняет код/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Скачать историю и настройки', exact: true })).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  for (const theme of ['Тёмная', 'Светлая']) {
    await page.getByRole('button', { name: theme, exact: true }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: 'test-results/android-assets-' + theme + '.png' });
  }
  expect(external).toEqual([]);
  await writeFile('test-results/android-assets.json', JSON.stringify({ passed: true, environment: 'Synthetic Chromium HTTPS routing of actual packaged assets, NOT an Android device or emulator', secureContext: true, realPython: true, completedExercises: 3, wrongSolutionRejected: true, draftsRestored: true, localAiAvailable: false, externalRequests: external, physicalDeviceTested: false }, null, 2));
});

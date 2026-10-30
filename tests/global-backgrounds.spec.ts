import { expect, test, type Page } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { seedSyntheticProfile, readRecords, writePython } from './controls-helpers';
import { readStoredProfile } from './onboarding-helpers';

const output = 'artifacts/global-backgrounds';
test.beforeAll(async () => { await mkdir(output, { recursive: true }); });
const presets = [['flow', 'Живой поток'], ['constellation', 'Созвездия'], ['aurora', 'Сияние'], ['orbits', 'Орбиты'], ['none', 'Чистый']] as const;
const backdrop = (page: Page) => page.locator('.app-backdrop');
const canvas = (page: Page) => page.locator('.app-backdrop-canvas');
async function fingerprint(page: Page) {
  return canvas(page).evaluate((element: HTMLCanvasElement) => {
    const probe = document.createElement('canvas'); probe.width = 48; probe.height = 32;
    const context = probe.getContext('2d')!; context.drawImage(element, 0, 0, probe.width, probe.height);
    return context.getImageData(0, 0, probe.width, probe.height).data.reduce((hash, value) => (Math.imul(hash, 31) + value) >>> 0, 0);
  });
}

for (const theme of ['dark', 'light'] as const) test(`${theme}: every background visibly animates, applies immediately and survives reload`, async ({ page }) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await seedSyntheticProfile(page);
  const before = await readRecords(page);
  await page.getByRole('button', { name: theme === 'dark' ? 'Тёмная' : 'Светлая', exact: true }).click();
  const evidence = [];
  for (const [id, title] of presets) {
    await page.getByRole('button', { name: 'Фон: ' + title, exact: true }).click();
    await expect(backdrop(page)).toHaveAttribute('data-background', id);
    await expect(canvas(page)).toHaveAttribute('data-animation', id === 'none' ? 'still' : 'running');
    await expect(page.getByRole('button', { name: 'Фон: ' + title, exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(backdrop(page)).toHaveCSS('pointer-events', 'none');
    expect(await canvas(page).evaluate((element: HTMLCanvasElement) => element.width * element.height)).toBeLessThanOrEqual(1_800_000);
    const first = await fingerprint(page);
    if (id !== 'none') await expect.poll(() => fingerprint(page)).not.toBe(first);
    evidence.push({ preset: id, first, second: await fingerprint(page) });
    await page.goto('/#/');
    await expect(backdrop(page)).toHaveAttribute('data-background', id);
    await page.screenshot({ path: `${output}/${theme}-${id}-home.png`, animations: 'disabled' });
    await page.goto('/#/settings'); await page.reload();
    await expect(page.getByRole('button', { name: 'Фон: ' + title, exact: true })).toHaveAttribute('aria-pressed', 'true');
    expect((await readStoredProfile(page)).settings.appearance?.background).toBe(id);
  }
  await writeFile(`${output}/${theme}-actual-frames.json`, JSON.stringify(evidence, null, 2));
  const after = await readRecords(page);
  expect(after.drafts).toEqual(before.drafts);
  for (const field of ['completed', 'attempts', 'lessonLearning', 'lessonPractice', 'learningPreferences', 'aiConsent'] as const) expect(after.profile.local[field]).toEqual(before.profile.local[field]);
});

test('one background spans all route families and keeps code editing, navigation and old drafts usable', async ({ page }) => {
  test.setTimeout(120000);
  let posts = 0;
  await page.route('**/api/**', route => { if (route.request().method() === 'POST') posts++; return route.fulfill({ json: { available: false, configured: false, session: null } }); });
  await seedSyntheticProfile(page);
  const before = await readRecords(page);
  await page.getByRole('button', { name: 'Фон: Созвездия', exact: true }).click();
  await page.evaluate(() => { (window as any).__originalBackground = document.querySelector('.app-backdrop-canvas'); });
  const routes = ['/', '/learn', '/learn/courses/python-basics', '/learn/python-first-program/theory', '/studio', '/skills/python', '/program/python', '/knowledge', '/progress', '/settings', '/playground/python', '/playground/web', '/onboarding'];
  for (const route of routes) {
    await page.goto('/#' + route);
    await expect(page.locator('main h1').first()).toBeVisible();
    await expect(backdrop(page)).toHaveAttribute('data-background', 'constellation');
    await expect(canvas(page)).toHaveCount(1);
    expect(await page.evaluate(() => (window as any).__originalBackground === document.querySelector('.app-backdrop-canvas'))).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.goto('/#/playground/python');
  await writePython(page, 'print("moving background keeps the editor usable")');
  await expect(page.locator('.monaco-editor')).toBeVisible();
  await page.getByRole('button', { name: 'Запустить', exact: true }).click();
  // First-use WASM loading has a 60s runtime budget; assert actual stdout rather
  // than treating the ordinary 15s UI expectation deadline as a runtime error.
  await expect(page.getByRole('log', { name: 'Вывод программы Python', exact: true })).toContainText('moving background keeps the editor usable', { timeout: 75000 });
  await page.screenshot({ path: `${output}/constellation-real-python.png`, animations: 'disabled' });
  const after = await readRecords(page);
  expect(after.profile.local.completed).toEqual(before.profile.local.completed);
  expect(after.profile.local.lessonPractice).toEqual(before.profile.local.lessonPractice);
  for (const [id, value] of Object.entries(before.drafts)) if (id !== 'source:python:playground') expect(after.drafts[id]).toEqual(value);
  expect(posts).toBe(0);
});

test('home keeps one learning action with comfortable card padding at desktop and mobile widths', async ({ page }) => {
  await seedSyntheticProfile(page); await page.goto('/#/');
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const card = page.locator('.interest-home-card');
    const action = card.getByRole('button', { name: 'Продолжить обучение', exact: true });
    await expect(action).toHaveCount(1);
    await expect(action).toBeVisible();
    await expect.poll(() => card.evaluate(element => {
      const style = getComputedStyle(element);
      const button = Array.from(element.querySelectorAll('button')).find(button => button.textContent?.trim() === 'Продолжить обучение');
      if (!button) return false;
      const outer = element.getBoundingClientRect(), inner = button.getBoundingClientRect();
      return parseFloat(style.paddingLeft) >= 20 && inner.left >= outer.left + 19 && inner.right <= outer.right - 19;
    })).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});

test('generated trace HTML does not reload the app, replace the background or interrupt drafts', async ({ page }) => {
  await seedSyntheticProfile(page);
  const before = await readRecords(page);
  await page.evaluate(() => { (window as any).__watcherBackground = document.querySelector('.app-backdrop-canvas'); });
  let reloads = 0;
  page.on('framenavigated', frame => { if (frame === page.mainFrame()) reloads++; });
  for (const directory of [`${output}/watcher-proof`, 'test-results/background-watcher-proof']) {
    await mkdir(directory, { recursive: true });
    await writeFile(`${directory}/synthetic-trace.html`, '<!doctype html><title>Synthetic test trace resource</title>');
  }
  await page.waitForTimeout(1000); // Give the actual development file watcher time to react.
  expect(reloads).toBe(0);
  expect(await page.evaluate(() => (window as any).__watcherBackground === document.querySelector('.app-backdrop-canvas'))).toBe(true);
  expect(await readRecords(page)).toEqual(before);
});

test('real drawing stops for off, reduced, minimal and clean and resumes with a single canvas', async ({ page }) => {
  await page.addInitScript(() => {
    (window as any).__backgroundPaints = 0;
    const original = CanvasRenderingContext2D.prototype.clearRect;
    CanvasRenderingContext2D.prototype.clearRect = function (...args) {
      if (this.canvas.classList.contains('app-backdrop-canvas')) (window as any).__backgroundPaints++;
      return original.apply(this, args);
    };
  });
  await seedSyntheticProfile(page);
  await expect(canvas(page)).toHaveAttribute('data-animation', 'running');
  await page.getByRole('switch', { name: 'Анимации интерфейса', exact: true }).click();
  await expect(canvas(page)).toHaveAttribute('data-animation', 'still');
  const paints = await page.evaluate(() => (window as any).__backgroundPaints);
  await page.waitForTimeout(250); // Observe the absence of continuous drawing after disabling it.
  expect(await page.evaluate(() => (window as any).__backgroundPaints)).toBe(paints);
  await page.getByRole('switch', { name: 'Анимации интерфейса', exact: true }).click();
  await expect(canvas(page)).toHaveAttribute('data-animation', 'running');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(canvas(page)).toHaveAttribute('data-animation', 'still');
  const still = await fingerprint(page);
  await page.waitForTimeout(250); expect(await fingerprint(page)).toBe(still);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(canvas(page)).toHaveAttribute('data-animation', 'running');
  const { selectDesignOption } = await import('./select-helpers');
  await selectDesignOption(page, 'Выразительность анимаций', 'minimal');
  await expect(canvas(page)).toHaveAttribute('data-animation', 'still');
  await selectDesignOption(page, 'Выразительность анимаций', 'standard');
  await expect(canvas(page)).toHaveAttribute('data-animation', 'running');
  await page.getByRole('button', { name: 'Фон: Чистый', exact: true }).click();
  await expect(canvas(page)).toHaveAttribute('data-animation', 'still');
  expect(await canvas(page).evaluate((element: HTMLCanvasElement) => element.getContext('2d')!.getImageData(0, 0, 1, 1).data[3])).toBe(0);
  await expect(canvas(page)).toHaveCount(1);
});

test('background chooser and all previous UI fixes stay readable on narrow screens in both themes', async ({ page }) => {
  test.setTimeout(90000);
  await seedSyntheticProfile(page);
  for (const theme of ['light', 'dark'] as const) {
    await page.getByRole('button', { name: theme === 'light' ? 'Светлая' : 'Тёмная', exact: true }).click();
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.locator('.background-settings').scrollIntoViewIfNeeded();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const audit = await new AxeBuilder({ page }).include('.background-settings').withTags(['wcag2a', 'wcag2aa']).analyze();
      expect(audit.violations).toEqual([]);
      await page.screenshot({ path: `${output}/${theme}-settings-${width}.png`, animations: 'disabled' });
    }
  }
});

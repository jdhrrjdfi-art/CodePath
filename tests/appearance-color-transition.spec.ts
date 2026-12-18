import { expect, test, type Page } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';

async function prepare(page: Page) {
  await page.route('https://accounts.google.com/gsi/client', route => route.fulfill({ contentType: 'application/javascript', body: 'window.google={accounts:{id:{initialize(){},renderButton(){},disableAutoSelect(){}}}}' }));
  await page.route('**/api/accounts/**', route => route.fulfill({ json: route.request().url().endsWith('/config') ? { configured: true, clientId: '123456789-test.apps.googleusercontent.com', emailConfigured: true, githubConfigured: true, discordConfigured: true } : { user: null } }));
  await page.addInitScript(() => {
    (window as any).__cpColorFrames = [];
    const create = CanvasRenderingContext2D.prototype.createLinearGradient;
    CanvasRenderingContext2D.prototype.createLinearGradient = function (...args) {
      const context = this, gradient = create.apply(context, args), add = gradient.addColorStop.bind(gradient);
      gradient.addColorStop = (offset, color) => {
        if (offset === 0 && context.canvas.classList.contains('app-backdrop-canvas')) (window as any).__cpColorFrames.push({ at: performance.now(), color });
        add(offset, color);
      };
      return gradient;
    };
  });
  await seedSyntheticProfile(page);
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('codepath-ai');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result, tx = db.transaction('profile', 'readwrite'), store = tx.objectStore('profile'), read = store.get('local');
      read.onsuccess = () => {
        const profile = read.result;
        profile.settings.theme = 'dark';
        profile.settings.appearance = { version: 1, snow: false, background: 'aurora', accent: 'sky', customAccent: '#0000ef', motion: true, motionLevel: 'rich', motionStyle: 'smooth', motionSpeed: 'normal', typography: { font: 'golos' } };
        store.put(profile, 'local');
      };
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
    };
  }));
  await page.reload();
  await expect(page.locator('.app-shell')).toBeVisible();
  await page.locator('.settings-page .theme-options').scrollIntoViewIfNeeded();
}

test('theme changes interpolate background tokens and live canvas, then quickly retarget to the latest theme', async ({ page }) => {
  await prepare(page);
  const before = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bg').trim());
  await page.evaluate(() => { (window as any).__cpColorFrames = []; });
  await page.locator('.theme-option').filter({ hasText: 'Светлая' }).click();
  const frames = await page.evaluate(async () => {
    const values: string[] = [];
    for (let i = 0; i < 18; i++) {
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      values.push(getComputedStyle(document.documentElement).getPropertyValue('--bg').trim());
    }
    return { values, canvas: (window as any).__cpColorFrames.map((entry: { color: string }) => entry.color) };
  });
  expect(new Set(frames.values).size).toBeGreaterThan(3);
  expect(frames.values.at(-1)).not.toBe(before);
  expect(new Set(frames.canvas).size).toBeGreaterThan(2);

  await page.locator('.theme-option').filter({ hasText: 'Тёмная' }).click();
  const retarget = await page.evaluate(async () => {
    const values: string[] = [];
    for (let i = 0; i < 8; i++) {
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      values.push(getComputedStyle(document.documentElement).getPropertyValue('--bg').trim());
    }
    return values;
  });
  expect(new Set(retarget).size).toBeGreaterThan(2);
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()), { timeout: 1500 }).toBe(before);

  await page.emulateMedia({ colorScheme: 'light' });
  await page.locator('.theme-option').filter({ hasText: 'Как в системе' }).click();
  expect(await page.locator('html').getAttribute('data-theme')).toBe('light');
  const systemFrames = await page.evaluate(async () => {
    const values: string[] = [];
    for (let i = 0; i < 14; i++) {
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      values.push(getComputedStyle(document.documentElement).getPropertyValue('--bg').trim());
    }
    return values;
  });
  expect(new Set(systemFrames).size).toBeGreaterThan(3);
});

test('HSV palette can retarget to black and white without losing the selected HEX after reopening and reload', async ({ page }) => {
  await prepare(page);
  const palette = page.locator('.custom-theme-palette-disclosure');
  await page.locator('.custom-theme-option').click();
  await expect(palette).toHaveAttribute('data-open', 'true');
  const wheel = page.getByRole('slider', { name: 'Выбор цвета' }), brightness = page.getByRole('slider', { name: 'Яркость' });
  await brightness.scrollIntoViewIfNeeded();
  await page.evaluate(() => { (window as any).__cpColorFrames = []; });
  const b = await brightness.boundingBox();
  expect(b).not.toBeNull();
  const x = b!.x + b!.width / 2;
  await page.mouse.move(x, b!.y + b!.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, b!.y + b!.height + 12, { steps: 5 });
  await page.mouse.up();
  await expect(brightness).toHaveAttribute('aria-valuenow', '0', { timeout: 1500 });
  await expect(page.locator('.accent-wheel-current code')).toHaveText('#000000', { timeout: 2500 });

  let w = await wheel.boundingBox();
  expect(w).not.toBeNull();
  await page.mouse.click(w!.x + w!.width / 2, w!.y + w!.height / 2);
  const top = await brightness.boundingBox();
  const topX = top!.x + top!.width / 2;
  await page.mouse.move(topX, top!.y + top!.height / 2);
  await page.mouse.down();
  await page.mouse.move(topX, top!.y - 12, { steps: 5 });
  await page.mouse.up();
  await expect.poll(() => page.locator('.accent-wheel-current code').innerText(), { timeout: 2500 }).toBe('#FFFFFF');
  const rapidFrames = await page.evaluate(async () => {
    const values: string[] = [];
    for (let i = 0; i < 18; i++) {
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      values.push(getComputedStyle(document.documentElement).getPropertyValue('--accent-original').trim());
    }
    return { values, canvas: (window as any).__cpColorFrames.map((entry: { color: string }) => entry.color) };
  });
  expect(new Set(rapidFrames.values).size).toBeGreaterThan(3);
  expect(new Set(rapidFrames.canvas).size).toBeGreaterThan(2);
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent-original').trim()), { timeout: 1500 }).toBe('rgb(255, 255, 255)');
  await page.locator('.custom-theme-option').click();
  await expect(palette).toHaveAttribute('data-open', 'false');
  await page.reload();
  await expect(page.locator('.app-shell')).toBeVisible();
  await page.locator('.settings-page .theme-options').scrollIntoViewIfNeeded();
  await page.locator('.custom-theme-option').click();
  await expect(page.locator('.accent-wheel-current code')).toHaveText('#FFFFFF');
});

test('reduced motion applies the selected theme without running color interpolation', async ({ page }) => {
  await prepare(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.locator('.theme-option').filter({ hasText: 'Светлая' }).click();
  const state = await page.evaluate(() => ({ motion: document.documentElement.dataset.motion, duration: document.documentElement.style.getPropertyValue('--appearance-color-duration'), theme: document.documentElement.dataset.theme }));
  expect(state).toEqual({ motion: 'off', duration: '0ms', theme: 'light' });
});

test('a single colour wheel tap reveals the new accent from the tap position', async ({page}) => {
  await prepare(page);
  await page.locator('.custom-theme-option').click();
  const wheel = page.locator('.color-wheel');
  await wheel.scrollIntoViewIfNeeded();
  await expect(page.locator('.custom-theme-palette-disclosure')).toHaveAttribute('data-open','true');
  const previous = await page.locator('html').getAttribute('data-custom-accent');
  await wheel.click({position:{x:58,y:74}});
  await expect(page.locator('html')).not.toHaveAttribute('data-custom-accent',previous!);
  const clip = () => page.evaluate(()=>Array.from(document.querySelectorAll<HTMLElement>('.palette-surface'))
    .find(layer => layer.style.clipPath.startsWith('circle('))?.style.clipPath);
  await expect.poll(clip).toMatch(/^circle\(/);
  const initial = await clip();
  await expect.poll(clip).not.toBe(initial);
  await expect(page.locator('.palette-surface')).toHaveCount(0);
});

import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';
import { mockAiSetup } from './onboarding-helpers';

const views = [
  ['home', '/#/'],
  ['settings', '/#/settings'],
  ['progress', '/#/progress'],
  ['playground', '/#/playground'],
  ['editor', '/#/playground/python'],
] as const;

const cases = [
  { name: 'dark', mode: 'Тёмная', scheme: 'dark', resolved: 'dark', custom: false },
  { name: 'light', mode: 'Светлая', scheme: 'light', resolved: 'light', custom: false },
  { name: 'system-light', mode: 'Как в системе', scheme: 'light', resolved: 'light', custom: false },
  { name: 'system-dark', mode: 'Как в системе', scheme: 'dark', resolved: 'dark', custom: false },
  { name: 'custom-accent', mode: 'Светлая', scheme: 'light', resolved: 'light', custom: true },
] as const;

function luminance(color: string) {
  const values = color.startsWith('#')
    ? color.slice(1).match(/../g)?.map(part => parseInt(part, 16) / 255)
    : color.match(/[\d.]+/g)?.slice(0, 3).map(Number).map(channel => channel / 255);
  if (!values || values.length < 3) throw new Error(`Unsupported computed color: ${color}`);
  const linear = (channel: number) => channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
  return .2126 * linear(values[0]) + .7152 * linear(values[1]) + .0722 * linear(values[2]);
}

async function settlePalette(page: Page) {
  await expect.poll(() => page.locator('html').evaluate(element => element.dataset.paletteTransition === undefined)).toBe(true);
}

async function capture(page: Page, testInfo: TestInfo, theme: string, view: string, route: string) {
  await page.goto(route);
  await expect(page.locator('.app-shell')).toBeVisible();
  await settlePalette(page);
  const state = await page.evaluate(() => {
    const root = getComputedStyle(document.documentElement);
    const heading = document.querySelector<HTMLElement>('main h1, main h2, .page-intro h1, .settings-section h2');
    return {
      theme: document.documentElement.dataset.theme,
      foreground: heading ? getComputedStyle(heading).color : getComputedStyle(document.body).color,
      panel: root.getPropertyValue('--panel').trim(), background: root.getPropertyValue('--bg').trim(),
      border: root.getPropertyValue('--border').trim(),
      backdropZ: getComputedStyle(document.querySelector('.app-backdrop')!).zIndex,
      snowZ: document.querySelector('.winter-snow') ? getComputedStyle(document.querySelector('.winter-snow')!).zIndex : null,
    };
  });
  expect(state.theme).toBe(cases.find(entry => entry.name === theme)?.resolved);
  if (state.snowZ !== null) {
    expect(state.backdropZ).toBe('-1');
    expect(state.snowZ).toBe('1');
  }
  if (state.theme === 'light') {
    expect(luminance(state.foreground)).toBeLessThan(.25);
    expect(luminance(state.panel)).toBeGreaterThan(.6);
    expect(Math.abs(luminance(state.background) - luminance(state.panel))).toBeGreaterThan(.015);
    expect(luminance(state.panel) - luminance(state.border)).toBeGreaterThan(.05);
  }
  await page.screenshot({ path: testInfo.outputPath(`${theme}-${view}.png`), fullPage: true, animations: 'disabled' });
}

for (const entry of cases) {
  test(`${entry.name} appearance stays legible across the requested screens`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: entry.scheme });
    await mockAiSetup(page);
    await page.route('**/api/accounts/config', route => route.fulfill({ json: { configured: false } }));
    await seedSyntheticProfile(page);
    await page.goto('/#/settings');
    await page.getByRole('button', { name: entry.mode, exact: true }).click();
    await expect.poll(() => page.locator('html').getAttribute('data-theme')).toBe(entry.resolved);
    await settlePalette(page);
    if (entry.name === 'dark') {
      await page.getByRole('switch', { name: 'Падающий снег' }).click();
      await expect(page.locator('.winter-snow')).toBeVisible();
    }

    if (entry.custom) {
      await page.getByRole('button', { name: /Своя тема/ }).click();
      const wheel = page.getByRole('slider', { name: 'Выбор цвета' });
      await wheel.scrollIntoViewIfNeeded();
      const box = await wheel.boundingBox();
      expect(box).not.toBeNull();
      await page.mouse.move(box!.x + box!.width * .82, box!.y + box!.height * .24);
      await page.mouse.down();
      await page.mouse.move(box!.x + box!.width * .82, box!.y + box!.height * .24, { steps: 3 });
      await page.mouse.up();
      await expect.poll(async () => page.evaluate(async () => {
        const request = indexedDB.open('codepath-ai');
        return new Promise<string | undefined>(resolve => {
          request.onsuccess = () => { const db=request.result,tx=db.transaction('profile','readonly'),get=tx.objectStore('profile').get('local'); get.onsuccess=()=>{const color=get.result?.settings?.appearance?.customAccent;db.close();resolve(color);}; };
          request.onerror=()=>resolve(undefined);
        });
      })).toMatch(/^#[0-9a-f]{6}$/i);
      await settlePalette(page);
    }

    for (const [view, route] of views) await capture(page, testInfo, entry.name, view, route);
  });
}

import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mkdir } from 'node:fs/promises';
import { seedSyntheticProfile, readRecords } from './controls-helpers';
import { mockAiSetup } from './onboarding-helpers';

const captures = 'artifacts/glass-sound';
test.beforeAll(async () => { await mkdir(captures, { recursive: true }); });
async function translucent(page: Page, selector: string) {
  const nodes = page.locator(selector);
  expect(await nodes.count(), selector).toBeGreaterThan(0);
  for (const node of await nodes.all()) {
    const alpha = await node.evaluate(el => {
      const color = getComputedStyle(el).backgroundColor;
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1;
      const c = canvas.getContext('2d')!; c.fillStyle = color; c.fillRect(0, 0, 1, 1);
      return c.getImageData(0, 0, 1, 1).data[3] / 255;
    });
    expect(alpha, selector).toBeLessThan(1);
    // Fully transparent cards also passed the old check despite having no tile.
    if (selector === '.learning-overview-card') {
      expect(alpha, selector).toBeGreaterThan(0);
      await expect(node).toHaveCSS('border-radius', '20px');
      await expect(node).toHaveCSS('backdrop-filter', 'blur(8px)');
    }
  }
}
for (const width of [320, 1440]) for (const theme of ['dark', 'light'] as const) {
  test(`shared glass onboarding ${theme} ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 760 ? 844 : 1000 });
    await mockAiSetup(page);
    await page.goto('/');
    await expect(page.locator('.setup-surface')).toBeVisible();
    const toggle = page.getByRole('button', { name: theme === 'light' ? 'Включить светлую тему' : 'Включить тёмную тему', exact: true });
    if (await toggle.count()) await toggle.click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    for (let step = 1; step <= 4; step++) {
      await expect(page.getByText(`Шаг ${step} из 4`, { exact: true })).toBeVisible();
      await translucent(page, '.setup-surface, .setup-actions-inner');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await expect(page.locator('.setup-surface')).toHaveCSS('backdrop-filter', 'blur(8px)');
      if (step === 1) {
        await translucent(page, '.language-group-card');
        await expect(page.locator('.language-group-card').first()).toHaveCSS('backdrop-filter', 'none');
      }
      await page.screenshot({ path: `${captures}/onboarding-${theme}-${width}-${step}.png`, fullPage: true, animations: 'disabled' });
      const audit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      expect(audit.violations.map(x => ({ id: x.id, nodes: x.nodes.map(n => n.target) }))).toEqual([]);
      if (step === 1) {
        const group = page.getByRole('button', { name: 'Группа: Веб-разработка', exact: true });
        const previous = await group.evaluate(el => getComputedStyle(el).backgroundColor);
        await group.click(); await group.evaluate(el => (el as HTMLElement).blur());
        await page.mouse.move(0, 0);
        await expect(group).not.toHaveCSS('background-color', previous);
        await page.screenshot({ path: `${captures}/selected-${theme}-${width}.png`, animations: 'disabled' });
      }
      if (step === 2) await page.getByRole('checkbox', { name: 'Python', exact: true }).check();
      if (step < 4) await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
      else {
        await page.getByRole('radio', { name: /Пока без ИИ/ }).check();
        await page.getByRole('button', { name: 'Продолжить без ИИ', exact: true }).click();
      }
    }
    await page.getByRole('button', { name: 'Завершить настройку', exact: true }).click();
    await expect(page.locator('.interest-home')).toBeVisible();
    await translucent(page, '.interest-home-card');
  });
}
test('shared glass reaches existing routes, menus and narrow layouts while preserving records', async ({ page }) => {
  await seedSyntheticProfile(page);
  const before = await readRecords(page);
  for (const theme of ['dark', 'light'] as const) {
    await page.goto('/#/settings');
    await page.getByRole('button', { name: theme === 'dark' ? 'Тёмная' : 'Светлая', exact: true }).click();
    for (const [route, surface] of [
      ['/', '.interest-home-card'], ['/settings', '.settings-section'], ['/progress', '.learning-overview-card'],
      ['/learn', '.language-group-card'], ['/playground/python', '.code-panel'],
      ['/playground/javascript', '.code-panel'], ['/learn/python-first-program/theory', '.theory-content'],
    ]) {
      await page.goto('/#' + route);
      await expect(page.locator(surface).first()).toBeVisible();
      await translucent(page, surface);
      await expect(page.locator('.app-backdrop')).toHaveCount(1);
      await page.screenshot({ path: `${captures}/${theme}-${route.replaceAll('/', '-') || 'home'}.png`, animations: 'disabled' });
      await page.setViewportSize({ width: 320, height: 844 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), route).toBe(true);
      await page.setViewportSize({ width: 1440, height: 1000 });
    }
    await page.goto('/#/settings');
    await page.getByRole('combobox', { name: 'Звуковой пресет', exact: true }).click();
    await expect(page.locator('.select-menu')).toBeVisible();
    await translucent(page, '.select-menu');
    await page.screenshot({ path: `${captures}/menu-${theme}.png`, animations: 'disabled' });
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Изменить предпочтения', exact: true }).click();
    await expect(page.locator('.preferences-sheet')).toBeVisible();
    await page.locator('.preferences-step').filter({hasText:'Направление'}).click();
    await translucent(page, '.preferences-sheet, .preferences-sheet .language-group-card');
    await expect(page.locator('.preferences-sheet .language-group-card').first()).toHaveCSS('backdrop-filter', 'none');
    await page.screenshot({ path: `${captures}/sheet-${theme}.png`, animations: 'disabled' });
    await page.getByRole('button', { name: 'Отмена', exact: true }).click();
    await page.getByRole('button', { name: 'Сбросить все данные', exact: true }).click();
    await expect(page.locator('.reset-sheet')).toBeVisible();
    await translucent(page, '.reset-sheet');
    await page.getByRole('button', { name: 'Отмена', exact: true }).click();
  }
  const after = await readRecords(page);
  expect(after.drafts).toEqual(before.drafts);
  expect(after.profile['other-user-record']).toEqual(before.profile['other-user-record']);
});

test('existing editor services initialize cleanly across file and route changes', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await seedSyntheticProfile(page);
  for (const language of ['python', 'javascript', 'python']) {
    await page.goto('/#/playground/' + language);
    const editor = page.getByRole('textbox', { name: 'Редактор ' + language, exact: true });
    await expect(page.locator('.monaco-editor').first()).toBeVisible(); await editor.focus();
    await expect(editor).toBeFocused();
    await page.keyboard.insertText(' ');
    // Monaco instantiates idle contributions asynchronously; wait for that boundary.
    await page.waitForTimeout(1600);
  }
  expect(errors).toEqual([]);
});

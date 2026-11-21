import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mkdir } from 'node:fs/promises';
import { seedSyntheticProfile, readRecords } from './controls-helpers';
import { mockAiSetup, readStoredProfile } from './onboarding-helpers';

const captures = 'artifacts/ui-refresh';
test.beforeAll(async () => { await mkdir(captures, { recursive: true }); });

async function checkLayout(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const footer = await page.locator('.setup-actions-inner').boundingBox();
  expect(footer).not.toBeNull();
  expect(footer!.y + footer!.height).toBeLessThanOrEqual(page.viewportSize()!.height - 10);
  for (const button of await page.locator('.setup-actions-inner button').all()) {
    const box = (await button.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(footer!.x);
    expect(box.x + box.width).toBeLessThanOrEqual(footer!.x + footer!.width + 1);
    expect(box.y).toBeGreaterThanOrEqual(footer!.y);
    expect(box.y + box.height).toBeLessThanOrEqual(footer!.y + footer!.height);
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
  await expect(page.locator('.setup-actions-inner')).toHaveCSS('backdrop-filter', 'none');
  await expect(page.locator('.setup-actions-inner')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(page.locator('.setup-actions-inner')).toHaveCSS('filter', 'none');
}

for (const width of [320, 390, 1440, 1920]) for (const theme of ['light', 'dark'] as const) {
  test(`${theme} onboarding at ${width}px keeps all three steps, controls and preserved choices usable`, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 760 ? 844 : 1080 });
    await mockAiSetup(page);
    await page.goto('/');
    // The profile loads asynchronously; count() must not skip the toggle before mount.
    await expect(page.getByRole('button', { name: /Включить (светлую|тёмную) тему/, exact: true })).toBeVisible();
    const toggle = page.getByRole('button', { name: theme === 'light' ? 'Включить светлую тему' : 'Включить тёмную тему', exact: true });
    if (await toggle.count()) await toggle.click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await expect(page.locator('.brand')).toHaveAttribute('aria-label', 'CodePath');
    await expect(page.locator('.brand-wordmark')).toHaveText('CodePath');
    await expect(page.locator('.app-backdrop')).toHaveAttribute('aria-hidden', 'true');
    await expect(page.locator('.app-backdrop')).toHaveCSS('pointer-events', 'none');
    await expect(page.getByText('ТВОЙ СТАРТ', { exact: true })).toHaveCount(0);
    await expect(page.getByText('Шаг 1 из 4', { exact: true })).toHaveCount(1);
    await expect(page.locator('.setup-surface')).toHaveCSS('backdrop-filter', 'blur(8px)');
    await checkLayout(page);
    await page.screenshot({ path: `${captures}/${theme}-groups-${width}.png`, animations: 'disabled' });
    await page.getByRole('button', { name: 'Группа: Веб-разработка', exact: true }).click();
    await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
    await expect(page.getByText('Шаг 2 из 4', { exact: true })).toHaveCount(1);
    await expect(page.locator('.setup-steps li[aria-current="step"]')).toContainText('Языки');
    await page.getByRole('checkbox', { name: 'Python', exact: true }).check();
    while (await page.getByRole('button', { name: /Ещё языки/ }).count()) await page.getByRole('button', { name: /Ещё языки/ }).click();
    await page.getByRole('checkbox', { name: 'Rust', exact: true }).check();
    const collapse = page.getByRole('button', { name: 'Свернуть список', exact: true });
    await expect(collapse).toHaveAttribute('aria-expanded', 'true');
    await collapse.focus(); await collapse.press('Enter');
    await expect(page.locator('.interest-group').first().getByRole('checkbox')).toHaveCount(4);
    await expect(page.getByRole('button', { name: 'Убрать Rust', exact: true })).toBeVisible();
    expect((await readStoredProfile(page)).onboardingDraft?.interests).toContainEqual({ kind: 'language', languageId: 'rust' });
    await checkLayout(page);
    await page.screenshot({ path: `${captures}/${theme}-languages-${width}.png`, animations: 'disabled' });
    await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
    await expect(page.getByText('Шаг 3 из 4', { exact: true })).toHaveCount(1);
    await expect(page.locator('.setup-steps li.is-complete')).toHaveCount(2);
    await page.getByRole('radio', { name: 'Свой вариант', exact: true }).check();
    await page.getByRole('spinbutton', { name: 'Свой вариант, минут', exact: true }).fill('25');
    const customInput = (await page.getByRole('spinbutton', { name: 'Свой вариант, минут', exact: true }).boundingBox())!;
    const footerTop = (await page.locator('.setup-actions-inner').boundingBox())!.y;
    expect(customInput.y + customInput.height).toBeLessThanOrEqual(footerTop - 8);
    await checkLayout(page);
    await page.screenshot({ path: `${captures}/${theme}-rhythm-${width}.png`, animations: 'disabled' });
    await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
    await expect(page.getByText('Шаг 4 из 4', { exact: true })).toBeVisible();
    await page.getByRole('radio', { name: /Пока без ИИ/ }).check();
    await page.getByRole('button', { name: 'Продолжить без ИИ', exact: true }).click();
    await checkLayout(page);
    await page.getByRole('button', { name: 'Завершить настройку', exact: true }).click();
    await expect(page.locator('.interest-home')).toBeVisible();
    await expect.poll(async () => {
      const action = (await page.locator('.interest-home-heading').boundingBox())!;
      const cards = (await page.locator('.interest-home-grid').boundingBox())!;
      return cards.y - (action.y + action.height);
    }).toBeGreaterThanOrEqual(24);
    await expect(page.locator('.interest-program-action')).toHaveCount(0);
    for(const card of await page.locator('.interest-home-card').all())await expect(card.getByRole('button',{name:'Продолжить обучение',exact:true})).toHaveCount(1);
    await page.screenshot({ path: `${captures}/${theme}-home-${width}.png`, animations: 'disabled' });
    const stored = await readStoredProfile(page);
    expect(stored.learningPreferences?.interests).toEqual([{ kind: 'language', languageId: 'python' }, { kind: 'language', languageId: 'rust' }]);
    expect(stored.learningPreferences?.dailyGoal).toEqual({ kind: 'custom', minutes: 25 });
  });
}

test('background respects motion preferences and light onboarding passes contrast and accessibility checks', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Включить светлую тему', exact: true }).click();
  await expect(page.locator('.app-backdrop-canvas')).toHaveAttribute('data-animation', 'running');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'off');
  await expect(page.locator('.app-backdrop-canvas')).toHaveAttribute('data-animation', 'still');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.evaluate(async () => {
    const { applyAppearance, appearanceSettings } = await import('/src/appearance/settings.ts');
    applyAppearance('light', appearanceSettings({ motion: false }), false);
  });
  await expect(page.locator('.app-backdrop-canvas')).toHaveAttribute('data-animation', 'still');
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(results.violations).toEqual([]);
});

test('catalog expansion collapses without modifying saved progress, drafts or interests', async ({ page }) => {
  await seedSyntheticProfile(page);
  const before = await readRecords(page);
  await page.goto('/#/learn');
  const groups = page.getByRole('region', { name: 'Языки по направлениям', exact: true });
  await groups.getByRole('button', { name: 'Группа: Веб-разработка', exact: true }).click();
  while (await groups.getByRole('button', { name: /Ещё языки/ }).count()) await groups.getByRole('button', { name: /Ещё языки/ }).click();
  await expect(groups.getByRole('group', { name: /^Курс / })).toHaveCount(13);
  await groups.getByRole('button', { name: 'Свернуть список', exact: true }).click();
  await expect(groups.getByRole('group', { name: /^Курс / })).toHaveCount(4);
  expect(await readRecords(page)).toEqual(before);
});

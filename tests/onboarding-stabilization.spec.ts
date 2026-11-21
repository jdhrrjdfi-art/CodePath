import {openLearningOptions} from './learning-options-helpers';
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { writeFile } from 'node:fs/promises';
import { seedSyntheticProfile, readRecords } from './controls-helpers';
import { mockAiSetup, readStoredProfile } from './onboarding-helpers';
import { accentPalettes, appearanceTokens, appearanceSettings } from '../src/appearance/settings';
import type { Profile } from '../src/domain/types';

async function putProfile(page: Page, profile: Profile) {
  await page.evaluate(profile => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('codepath-ai');
    request.onsuccess = () => {
      const db = request.result, transaction = db.transaction('profile', 'readwrite');
      transaction.objectStore('profile').put(profile, 'local');
      transaction.oncomplete = () => { db.close(); resolve(); };
      transaction.onerror = () => { db.close(); reject(transaction.error); };
    };
    request.onerror = () => reject(request.error);
  }), profile);
  await page.goto('/'); await page.reload();
  await expect(page.getByRole('heading', { name: 'Что хочешь освоить?', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Все языки', exact: true }).click();
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  while (await page.getByRole('button', { name: /Ещё языки/ }).count()) await page.getByRole('button', { name: /Ещё языки/ }).click();
}

test('all palettes use live selection colors, real AA contrast and visible keyboard focus', async ({ page }) => {
  test.setTimeout(90000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await seedSyntheticProfile(page);
  const baseline = await readStoredProfile(page), captures = [];
  for (const theme of ['dark', 'light'] as const) for (const accent of Object.keys(accentPalettes) as (keyof typeof accentPalettes)[]) {
    const profile: Profile = { ...baseline, onboardingDraft: undefined, learningPreferences: { version: 1, interests: [], dailyGoal: null, onboarding: null }, settings: { ...baseline.settings, theme, appearance: appearanceSettings({ accent, motion: false }) } };
    await putProfile(page, profile);
    await page.setViewportSize({ width: 390, height: 844 });
    const checkbox = page.getByRole('checkbox', { name: 'Python', exact: true });
    await checkbox.check();
    const selected = page.locator('[data-interest="language:python"]');
    const colors = await selected.evaluate(element => {
      const rgba = (value: string) => { const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1; const context = canvas.getContext('2d')!; context.fillStyle = value; context.fillRect(0, 0, 1, 1); return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3); };
      const luminance = (channels: number[]) => channels.map(value => { const channel = value / 255; return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4; }).reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0);
      const style = getComputedStyle(element), background = luminance(rgba(style.backgroundColor));
      const contrast = (color: string) => { const foreground = luminance(rgba(color)); return (Math.max(foreground, background) + .05) / (Math.min(foreground, background) + .05); };
      return { border: rgba(style.borderColor), accent: rgba(getComputedStyle(document.documentElement).getPropertyValue('--accent')), text: [...element.querySelectorAll('strong, .interest-description, .interest-status')].map(node => contrast(getComputedStyle(node).color)), control: contrast(getComputedStyle(element.querySelector('.choice-card-check')!).backgroundColor) };
    });
    expect(colors.border).toEqual(colors.accent);
    // Axe composites the translucent foreground/background layers; treating
    // their uncomposited RGB values as opaque gives a false contrast ratio.
    const selectedAudit = await new AxeBuilder({ page }).include('[data-interest="language:python"]').withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(selectedAudit.violations.map(item => ({id:item.id,targets:item.nodes.map(node=>node.target)}))).toEqual([]);
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(selected).toHaveCSS('border-color', 'rgb(' + colors.accent.join(', ') + ')');
    await checkbox.uncheck(); await page.mouse.move(0, 0);
    await expect(selected).not.toHaveClass(/chosen/);
    await expect(selected).toHaveCSS('box-shadow', 'none');
    const idleBackground = await selected.evaluate(element => getComputedStyle(element).backgroundColor);
    await selected.hover();
    await expect(selected).not.toHaveCSS('background-color', idleBackground);
    await page.mouse.down();
    await expect(selected).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await page.mouse.up(); await checkbox.uncheck(); await page.mouse.move(0, 0);
    await checkbox.focus(); await checkbox.press('Tab'); await page.keyboard.press('Shift+Tab');
    await expect(selected).toHaveCSS('outline-width', '2px');
    await checkbox.press('Space'); await expect(checkbox).toBeChecked();
    await checkbox.press('Space'); await expect(checkbox).not.toBeChecked();
    await expect(page.getByRole('button', { name: 'Продолжить', exact: true })).toBeDisabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    captures.push({ theme, accent, expected: appearanceTokens(theme, accent)['--accent'], ...colors });
  }
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    const audit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(audit.violations.map(item => ({ id: item.id, targets: item.nodes.map(node => node.target) }))).toEqual([]);
    await page.screenshot({ path: 'test-results/onboarding-stable-' + width + '.png', fullPage: true });
  }
  await writeFile('test-results/onboarding-palette-contrast.json', JSON.stringify(captures, null, 2));
});

test('touch selection, filters, custom interest and unfinished setup survive reload without changing old work', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await mockAiSetup(page);
  await page.route('**/api/accounts/config', route => route.fulfill({ json: { configured: false } }));
  await seedSyntheticProfile(page);
  const original = await readRecords(page), profile = await readStoredProfile(page);
  profile.learningPreferences = { version: 1, interests: [], dailyGoal: null, onboarding: null };
  await putProfile(page, profile);
  await expect(page.locator('[data-interest^="language:"] input[type="checkbox"]')).toHaveCount(20);
  await page.getByRole('checkbox', { name: 'Python', exact: true }).tap();
  await page.getByRole('checkbox', { name: 'Rust', exact: true }).tap();
  await page.getByRole('button', { name: 'Включить тёмную тему', exact: true }).tap();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('checkbox', { name: 'Python', exact: true })).toBeChecked();
  await page.getByRole('button', { name: 'К группам', exact: true }).tap();
  await page.getByRole('button', { name: 'Группа: ИИ и данные', exact: true }).tap();
  await page.getByRole('button', { name: 'Продолжить', exact: true }).tap();
  await expect(page.getByRole('checkbox', { name: 'Rust', exact: true })).toHaveCount(0);
  await expect(page.getByRole('checkbox', { name: 'Python', exact: true })).toBeChecked();
  await page.getByRole('textbox', { name: 'Название', exact: true }).fill('Свой очень длинный язык и специализация');
  await page.getByRole('button', { name: 'Добавить', exact: true }).tap();
  const custom = page.getByRole('checkbox', { name: 'Свой очень длинный язык и специализация', exact: true });
  await expect(custom).toBeChecked();
  await page.getByRole('button', { name: 'Продолжить', exact: true }).tap();
  await page.getByRole('radio', { name: 'Свой вариант', exact: true }).check();
  await page.getByRole('spinbutton').fill('17');
  await expect.poll(async () => (await readStoredProfile(page)).onboardingDraft?.goal.customMinutes).toBe('17');
  await page.reload();
  await expect(page.getByRole('spinbutton')).toHaveValue('17');
  await page.getByRole('button', { name: 'К языкам', exact: true }).tap();
  await expect(page.getByRole('button', { name: 'Убрать Rust', exact: true })).toBeVisible(); await expect(custom).toBeChecked();
  await page.getByRole('button', { name: 'Убрать Rust', exact: true }).tap();
  await page.getByRole('button', { name: 'Продолжить', exact: true }).tap();
  await page.getByRole('button', { name: 'Продолжить', exact: true }).tap();
  await page.getByRole('radio', { name: /Пока без ИИ/ }).check();
  await page.getByRole('button', { name: 'Продолжить без ИИ', exact: true }).tap();
  await page.getByRole('button', { name: 'Завершить настройку', exact: true }).tap();
  const customDirection = page.getByRole('article', { name: 'Направление Свой очень длинный язык и специализация', exact: true });
  await expect(customDirection).toContainText('Без ИИ');
  await expect(customDirection.getByRole('button', { name: 'Продолжить обучение', exact: true })).toHaveCount(1);
  await page.reload();
  const stored = await readStoredProfile(page);
  expect(stored.onboardingDraft).toBeUndefined(); expect(stored.learningPreferences?.interests).toHaveLength(2);
  expect(stored.completed).toEqual(profile.completed); expect(stored.attempts).toEqual(profile.attempts);
  expect((await readRecords(page)).drafts).toEqual(original.drafts);
  await page.goto('/#/studio');
  const interest = stored.learningPreferences!.interests.find(interest => interest.kind === 'custom')!;
  await page.getByRole('combobox', {name:'Что изучать',exact:true}).selectOption('custom:' + (interest.kind === 'custom' ? interest.id : ''));
  await openLearningOptions(page);
  await expect(page.getByRole('checkbox', { name: 'ИИ ведёт обучение: готовит уроки и закрепление автоматически', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Продолжить обучение', exact: true })).toBeDisabled();
  await page.goto('/#/settings'); await page.getByRole('button', { name: 'Изменить предпочтения', exact: true }).tap();
  await page.locator('.preferences-step').filter({hasText:'Языки'}).click();
  await expect(custom).toBeChecked();
  await page.getByRole('button', { name: 'Сохранить предпочтения', exact: true }).tap();
  await page.getByRole('button', { name: 'Сбросить все данные', exact: true }).tap();
  await page.getByRole('textbox', { name: 'Введи СБРОС для подтверждения', exact: true }).fill('СБРОС');
  await page.getByRole('button', { name: 'Подтвердить полный сброс', exact: true }).tap();
  await expect(page.getByRole('heading', { name: 'Что хочешь освоить?', exact: true })).toBeVisible();
  const reset = await readRecords(page);
  expect(reset.drafts).toEqual({}); expect(reset.profile).toEqual({ __codepath_storage_epoch__: expect.any(String) });
  await context.close();
});

test('sticky actions stay reachable, skip clears the draft and never preselects a course', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 }); await page.goto('/');
  await page.getByRole('button', { name: 'Все языки', exact: true }).click();
  const next = page.getByRole('button', { name: 'Продолжить', exact: true });
  await next.click();
  await expect(next).toBeDisabled();
  await page.getByRole('checkbox', { name: 'Python', exact: true }).check();
  await page.getByRole('textbox', { name: 'Название', exact: true }).scrollIntoViewIfNeeded();
  const bottom = await page.locator('.custom-interest').boundingBox(), bar = await page.locator('.setup-actions').boundingBox();
  expect(bottom!.y + bottom!.height).toBeLessThanOrEqual(bar!.y);
  await expect(next).toBeInViewport();
  await page.setViewportSize({ width: 320, height: 400 }); await expect(next).toBeInViewport();
  await page.getByRole('button', { name: 'Выберу позже', exact: true }).click(); await page.reload();
  const stored = await readStoredProfile(page);
  expect(stored.learningPreferences?.interests).toEqual([]); expect(stored.onboardingDraft).toBeUndefined(); expect(stored.selectedCourseId).toBeNull();
});

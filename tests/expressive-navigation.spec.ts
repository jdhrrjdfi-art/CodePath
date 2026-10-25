import { expect, test, type Page } from '@playwright/test';
import { seedSyntheticProfile, readRecords, writePython } from './controls-helpers';
import { selectDesignOption } from './select-helpers';
import { mockAiSetup } from './onboarding-helpers';

async function watchMotion(page: Page) {
  await page.addInitScript(() => {
    (window as any).motionSamples = [];
    const original = Element.prototype.animate;
    Element.prototype.animate = function (...args) {
      const animation = original.apply(this, args);
      (window as any).motionSamples.push({ element: this, animation });
      return animation;
    };
  });
}

async function measure(page: Page, selector: string, kind: string) {
  await page.waitForFunction(({ selector, kind }) => (window as any).motionSamples.some((entry: any) => entry.element.isConnected && entry.element.matches(selector) && entry.animation.id === 'codepath-' + kind), { selector, kind });
  return page.evaluate(({ selector, kind }) => {
    const entry = (window as any).motionSamples.findLast((entry: any) => entry.element.isConnected && entry.element.matches(selector) && entry.animation.id === 'codepath-' + kind);
    const animation = entry.animation as Animation;
    const duration = Number(animation.effect!.getTiming().duration);
    animation.pause(); animation.currentTime = duration * .1;
    const start = getComputedStyle(entry.element).transform;
    animation.currentTime = duration * .8;
    const finish = getComputedStyle(entry.element).transform;
    animation.play();
    return { start, finish, duration };
  }, { selector, kind });
}

for (const width of [1440, 390]) test('expressive first launch and all three steps visibly move at ' + width, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await watchMotion(page);
  await mockAiSetup(page);
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-motion-level', 'rich');
  for (const selector of ['.setup-surface', '.setup-intro h1']) {
    const sample = await measure(page, selector, 'reveal');
    expect(sample.start).not.toBe(sample.finish);
  }
  const card = await measure(page, '.language-group-card', 'item');
  expect(card.start).not.toBe(card.finish);
  for (const time of [35, 260]) {
    await page.evaluate(time => {
      for (const entry of (window as any).motionSamples) if (entry.element.isConnected && entry.animation.id.startsWith('codepath-')) {
        entry.animation.pause(); entry.animation.currentTime = time;
      }
    }, time);
    await page.screenshot({ path: 'test-results/expressive-frame-' + width + '-' + time + '.png' });
  }
  await page.evaluate(() => {
    for (const entry of (window as any).motionSamples) if (entry.element.isConnected) entry.animation.play();
  });
  await page.locator('.setup-surface').screenshot({ path: 'test-results/expressive-groups-' + width + '.png', animations: 'disabled' });
  await page.getByRole('button', { name: 'Группа: ИИ и данные', exact: true }).click();
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Какие языки изучать?', exact: true })).toBeVisible();
  const languages = await measure(page, '.choice-card', 'item');
  expect(languages.start).not.toBe(languages.finish);
  await page.getByRole('checkbox', { name: 'Python', exact: true }).check();
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Сколько времени тебе удобно уделять?', exact: true })).toBeVisible();
  const rhythm = await measure(page, '.daily-goal-options > label', 'item');
  expect(rhythm.start).not.toBe(rhythm.finish);
  await page.screenshot({ path: 'test-results/expressive-rhythm-' + width + '.png', fullPage: true, animations: 'disabled' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await page.getByRole('radio', { name: /Пока без ИИ/ }).check();
  await page.getByRole('button', { name: 'Продолжить без ИИ', exact: true }).click();
  await page.getByRole('button', { name: 'Завершить настройку', exact: true }).click();
  await expect(page.locator('main[data-page="home"]')).toBeVisible();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-motion-level', 'rich');
});

test('group changes animate real content while editor, saved preferences and reduced motion stay safe', async ({ page }) => {
  test.setTimeout(90000);
  await watchMotion(page); await seedSyntheticProfile(page);
  const before = await readRecords(page);
  await page.goto('/#/learn');
  await page.getByRole('button', { name: 'Группа: Веб-разработка', exact: true }).click();
  const group = await measure(page, '.language-groups', 'reveal');
  expect(group.start).not.toBe(group.finish);
  await page.getByRole('button', { name: /Ещё языки/ }).click();
  await expect(page.locator('.language-choice-card')).toHaveCount(8);
  const added = await measure(page, '.language-choice-card:nth-child(8)', 'item');
  expect(added.start).not.toBe(added.finish);
  for (const theme of ['Светлая', 'Тёмная']) {
    await page.goto('/#/settings');
    await page.getByRole('button', { name: theme, exact: true }).click();
    await page.screenshot({ path: 'test-results/expressive-settings-' + (theme === 'Светлая' ? 'light' : 'dark') + '.png', fullPage: true, animations: 'disabled' });
  }
  await selectDesignOption(page, 'Выразительность анимаций', 'standard');
  await page.reload(); await expect(page.locator('html')).toHaveAttribute('data-motion-level', 'standard');
  await selectDesignOption(page, 'Выразительность анимаций', 'rich');
  await page.goto('/#/playground/python');
  await expect(page.locator('.monaco-editor')).toBeVisible();
  expect(await page.locator('.monaco-editor').evaluate(element => {
    for (let parent: Element | null = element; parent; parent = parent.parentElement) if (getComputedStyle(parent).transform !== 'none') return false;
    return true;
  })).toBe(true);
  await writePython(page, 'print("Анимации не мешают коду")');
  await page.getByRole('button', { name: 'Запустить', exact: true }).click();
  await expect(page.getByRole('log', { name: 'Вывод программы Python', exact: true })).toContainText('Анимации не мешают коду', { timeout: 60000 });
  await page.reload();
  await expect(page.locator('.monaco-editor')).toContainText('Анимации не мешают коду');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'off');
  await page.goto('/#/learn');
  await page.getByRole('button', { name: 'Группа: Игры', exact: true }).click();
  expect(await page.locator('main').evaluate(element => element.getAnimations({ subtree: true }).length)).toBe(0);
  const after = await readRecords(page);
  expect(after.profile.local.completed).toEqual(before.profile.local.completed);
  expect(after.profile.local.attempts).toEqual(before.profile.local.attempts);
});

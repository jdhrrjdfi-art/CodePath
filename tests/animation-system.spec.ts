import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { seedSyntheticProfile, readRecords, writePython } from './controls-helpers';
import { readStoredProfile } from './onboarding-helpers';
import { selectDesignOption } from './select-helpers';

const output = 'artifacts/animation-system';
const styles = [['smooth', 'Плавный'], ['spring', 'Пружинный'], ['airy', 'Воздушный']] as const;
test.beforeAll(async () => { await mkdir(output, { recursive: true }); });
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const original = Element.prototype.animate;
    (window as any).__motionCalls = [];
    Element.prototype.animate = function (...args) {
      const animation = original.apply(this, args);
      const records = (window as any).__motionCalls as any[];
      records.push({ element: this, animation }); if (records.length > 600) records.shift();
      return animation;
    };
  });
});
async function sample(page: Page) {
  await page.getByRole('button', { name: 'Предпросмотр анимаций', exact: true }).click();
  return page.locator('.motion-sample').evaluate(element => {
    const animation = element.getAnimations().find(effect => effect.id === 'codepath-success')!;
    if (!animation) throw new Error('Actual completion animation was not started');
    animation.pause(); const duration = Number(animation.effect!.getTiming().duration);
    animation.currentTime = duration * .15; const first = getComputedStyle(element).transform, opacity = getComputedStyle(element).opacity;
    animation.currentTime = duration * .7; const second = getComputedStyle(element).transform;
    const frames = (animation.effect as KeyframeEffect).getKeyframes(); animation.play();
    return { duration, first, second, frames, opacity };
  });
}

for (const theme of ['dark', 'light'] as const) test(`${theme}: selectable global styles have distinct actual frames, persist and preserve learning data`, async ({ page }) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 1440, height: 1000 }); await seedSyntheticProfile(page);
  const before = await readRecords(page), evidence = [];
  await page.getByRole('button', { name: theme === 'dark' ? 'Тёмная' : 'Светлая', exact: true }).click();
  await page.getByRole('button', { name: 'Фон: Орбиты', exact: true }).click();
  await selectDesignOption(page, 'Скорость анимаций', 'slow');
  for (const [id, title] of styles) {
    await page.getByRole('button', { name: 'Анимации: ' + title, exact: false }).click();
    await expect(page.locator('html')).toHaveAttribute('data-motion-style', id);
    const actual = await sample(page); expect(actual.first).not.toBe(actual.second); expect(actual.opacity).toBe('1'); evidence.push({ style: id, ...actual });
    await page.screenshot({ path: `${output}/${theme}-${id}-preview.png`, animations: 'disabled' });
    await page.reload();
    await expect(page.getByRole('button', { name: 'Анимации: ' + title, exact: false })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.app-backdrop')).toHaveAttribute('data-background', 'orbits');
  }
  expect(new Set(evidence.map(value => JSON.stringify(value.frames))).size).toBe(3);
  await writeFile(`${output}/${theme}-actual-frames.json`, JSON.stringify(evidence, null, 2));
  const after = await readRecords(page);
  expect(after.drafts).toEqual(before.drafts); expect(after.version).toBe(before.version);
  for (const key of ['completed', 'attempts', 'lessonLearning', 'lessonPractice', 'learningPreferences', 'aiConsent']) expect(after.profile.local[key]).toEqual(before.profile.local[key]);
});

test('speed and intensity affect actual effects while minimal stays still and reset preserves editor preferences', async ({ page }) => {
  await seedSyntheticProfile(page);
  const durations = [];
  for (const speed of ['fast', 'normal', 'slow']) {
    await selectDesignOption(page, 'Скорость анимаций', speed); durations.push((await sample(page)).duration);
  }
  expect(durations).toEqual([182, 260, 416]);
  await selectDesignOption(page, 'Выразительность анимаций', 'minimal');
  const minimal = await sample(page); expect(minimal.frames.every(frame => !frame.transform || frame.transform === 'none')).toBe(true);
  await page.reload(); await expect(page.locator('html')).toHaveAttribute('data-motion-speed', 'slow');
  await expect(page.locator('html')).toHaveAttribute('data-motion-level', 'minimal');
  await page.getByRole('button', { name: 'Стандартное оформление', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-motion-style', 'smooth');
  await expect(page.locator('html')).toHaveAttribute('data-motion-speed', 'normal');
  expect((await readStoredProfile(page)).settings.fontSize).toBe(18);
});

test('all route families share chosen motion, real card entrances and animated progress', async ({ page }) => {
  test.setTimeout(90000); await seedSyntheticProfile(page);
  await page.getByRole('button', { name: 'Анимации: Пружинный', exact: false }).click();
  const routes = ['/', '/learn', '/learn/courses/python-basics', '/learn/python-first-program/theory', '/studio', '/skills/python', '/program/python', '/knowledge', '/progress', '/settings', '/playground/python', '/playground/web', '/onboarding'];
  const evidence = [];
  for (const route of routes) {
    await page.evaluate(() => { (window as any).__motionCalls = []; }); await page.goto('/#' + route);
    await expect(page.locator('main h1').first()).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-motion-style', 'spring');
    await expect.poll(() => page.evaluate(() => (window as any).__motionCalls.filter((record: any) => /^codepath-(page|reveal)$/.test(record.animation.id)).length)).toBeGreaterThan(0);
    evidence.push({ route, events: await page.evaluate(() => (window as any).__motionCalls.map((record: any) => record.animation.id)) });
  }
  await page.goto('/#/');
  await expect.poll(() => page.evaluate(() => (window as any).__motionCalls.filter((record: any) => record.element.matches('.interest-home-card') && record.animation.id === 'codepath-item').length)).toBeGreaterThan(0);
  await page.goto('/#/learn/courses/python-basics');
  await expect(page.getByRole('progressbar',{name:'Завершение курса',exact:true})).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as any).__motionCalls.filter((record: any) => record.animation.id === 'codepath-progress').length)).toBeGreaterThan(0);
  await writeFile(`${output}/route-motion.json`, JSON.stringify(evidence, null, 2));
});

test('native disclosures animate open and closed, rapid toggles and keyboard keep the final requested state', async ({ page }) => {
  await seedSyntheticProfile(page); await page.goto('/#/');
  const details = page.locator('.interest-home-links').first(), summary = details.locator('summary');
  const closed = (await details.boundingBox())!.height;
  await summary.click(); await expect(details).toHaveAttribute('open', '');
  await expect.poll(() => details.evaluate(element => element.getAnimations().some(animation => animation.id === 'codepath-disclosure'))).toBe(true);
  const heights = await details.evaluate(element => {
    const animation = element.getAnimations().find(animation => animation.id === 'codepath-disclosure')!;
    animation.pause(); const duration = Number(animation.effect!.getTiming().duration);
    animation.currentTime = duration * .15; const first = element.getBoundingClientRect().height;
    animation.currentTime = duration * .8; const second = element.getBoundingClientRect().height; animation.play(); return [first, second];
  });
  expect(heights[1]).toBeGreaterThan(heights[0]);
  await expect.poll(() => details.evaluate(element => element.getAnimations().length)).toBe(0);
  await summary.press('Space'); await expect(details).not.toHaveAttribute('open');
  expect(Math.abs((await details.boundingBox())!.height - closed)).toBeLessThan(2);
  await summary.click(); await summary.click(); await summary.click();
  await expect(details).toHaveAttribute('open', '');
  await expect.poll(() => details.evaluate(element => element.style.overflow)).toBe('');
  await page.screenshot({ path: `${output}/disclosure-open.png`, animations: 'disabled' });
  await writeFile(`${output}/disclosure-heights.json`, JSON.stringify(heights));
});

test('menus use each style with actual changing frames and keyboard selection remains usable', async ({ page }) => {
  await seedSyntheticProfile(page); const evidence = [];
  for (const [id, title] of styles) {
    await page.getByRole('button', { name: 'Анимации: ' + title, exact: false }).click();
    const trigger = page.getByRole('combobox', { name: 'Скорость анимаций', exact: true });
    await trigger.click();
    const frames = await page.getByRole('listbox', { name: 'Скорость анимаций', exact: true }).evaluate(element => {
      const animation = element.getAnimations().find(animation => animation instanceof CSSAnimation)!;
      animation.pause(); const duration = Number(animation.effect!.getTiming().duration);
      animation.currentTime = duration * .1; const first = getComputedStyle(element).transform;
      animation.currentTime = duration * .7; const second = getComputedStyle(element).transform;
      const name = (animation as CSSAnimation).animationName; animation.play(); return { first, second, name };
    });
    expect(frames.name).toBe('motion-menu-' + id); expect(frames.first).not.toBe(frames.second); evidence.push({ style: id, ...frames });
    await trigger.press('End'); await trigger.press('Enter');
    await expect(trigger).toHaveAttribute('aria-expanded', 'false'); await expect(trigger).toBeFocused();
    expect((await readStoredProfile(page)).settings.appearance?.motionSpeed).toBe('fast');
  }
  await writeFile(`${output}/menu-frames.json`, JSON.stringify(evidence, null, 2));
});

test('off and OS reduced motion cancel all finite effects and preserve the previous style', async ({ page }) => {
  await seedSyntheticProfile(page);
  await page.getByRole('button', { name: 'Анимации: Воздушный', exact: false }).click();
  await page.getByRole('button', { name: 'Анимации: Без анимаций', exact: false }).click();
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'off');
  await page.getByRole('button', { name: 'Предпросмотр анимаций', exact: true }).click();
  expect(await page.evaluate(() => document.getAnimations().filter(animation => animation.playState === 'running').length)).toBe(0);
  await expect(page.locator('.app-backdrop-canvas')).toHaveAttribute('data-animation', 'still');
  await page.reload(); await expect(page.getByRole('button', { name: 'Анимации: Без анимаций', exact: false })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('switch', { name: 'Анимации интерфейса', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Анимации: Воздушный', exact: false })).toHaveAttribute('aria-pressed', 'true');
  await page.emulateMedia({ reducedMotion: 'reduce' }); await expect(page.locator('html')).toHaveAttribute('data-motion', 'off');
  await page.getByRole('button', { name: 'Предпросмотр анимаций', exact: true }).click();
  expect(await page.evaluate(() => document.getAnimations().filter(animation => animation.playState === 'running').length)).toBe(0);
  await page.emulateMedia({ reducedMotion: 'no-preference' }); await expect(page.locator('html')).toHaveAttribute('data-motion', 'on');
  expect((await readStoredProfile(page)).settings.appearance?.motionStyle).toBe('airy');
});

test('real Python and Monaco stay usable without moving editor hit areas or animating keystrokes', async ({ page }) => {
  test.setTimeout(120000); await seedSyntheticProfile(page);
  await page.getByRole('button', { name: 'Анимации: Пружинный', exact: false }).click(); await page.goto('/#/playground/python');
  await expect(page.locator('.monaco-editor')).toBeVisible();
  await page.waitForTimeout(650);
  await page.evaluate(() => { (window as any).__motionCalls = []; });
  await writePython(page, 'print("animations keep Python working")');
  expect(await page.evaluate(() => (window as any).__motionCalls.every((record: any) => !record.element.closest('.monaco-editor')))).toBe(true);
  await page.getByRole('button', { name: 'Запустить', exact: true }).click();
  await expect(page.getByRole('log', { name: 'Вывод программы Python', exact: true })).toContainText('animations keep Python working', { timeout: 75000 });
  expect(await page.locator('.monaco-editor').evaluate(element => {
    for (let node: Element | null = element; node; node = node.parentElement) {
      if (getComputedStyle(node).transform !== 'none') return false;
      if (node.getAnimations().some(animation => (animation.effect as KeyframeEffect).getKeyframes().some(frame => frame.transform && frame.transform !== 'none'))) return false;
    }
    return true;
  })).toBe(true);
  await page.screenshot({ path: `${output}/real-python.png`, animations: 'disabled' });
  await page.getByRole('button', { name: 'Шрифт и вид · настройки редактора', exact: true }).click();
  await expect(page.locator('.editor-preview-canvas .monaco-editor')).toBeVisible();
  expect(await page.locator('.sheet-content').evaluate(element => !element.getAnimations().some(animation => (animation.effect as KeyframeEffect).getKeyframes().some(frame => frame.transform && frame.transform !== 'none')))).toBe(true);
});

test('changing style cancels an in-flight effect and disabling motion settles a closing disclosure', async ({ page }) => {
  await seedSyntheticProfile(page); await selectDesignOption(page, 'Скорость анимаций', 'slow');
  await sample(page);
  await page.locator('.motion-sample').evaluate(element => {
    const animation = element.getAnimations().find(animation => animation.id === 'codepath-success')!;
    animation.pause(); (window as any).__previousMotion = animation;
  });
  await page.getByRole('button', { name: 'Анимации: Воздушный', exact: false }).click();
  expect(await page.evaluate(() => (window as any).__previousMotion.playState)).toBe('idle');
  await page.goto('/#/'); const details = page.locator('.interest-home-links').first(), summary = details.locator('summary');
  await summary.click(); await expect.poll(() => details.evaluate(element => element.style.overflow)).toBe('');
  await summary.click();
  await expect.poll(() => details.evaluate(element => element.getAnimations().some(animation => animation.id === 'codepath-disclosure'))).toBe(true);
  await page.evaluate(async () => {
    const { applyAppearance, appearanceSettings } = await import('/src/appearance/settings.ts');
    applyAppearance('light', { ...appearanceSettings(), motion: false }, false);
  });
  await expect(details).not.toHaveAttribute('open'); await expect(details).toHaveCSS('overflow', 'visible');
  expect(await details.evaluate(element => element.getAnimations().length)).toBe(0);
});

test('style chooser is accessible and readable at narrow widths in both themes', async ({ page }) => {
  test.setTimeout(90000); await seedSyntheticProfile(page);
  for (const theme of ['dark', 'light']) {
    await page.getByRole('button', { name: theme === 'dark' ? 'Тёмная' : 'Светлая', exact: true }).click();
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: 1000 }); await page.locator('.motion-settings').scrollIntoViewIfNeeded();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      for (const button of await page.locator('.motion-style-option').all()) { const box = (await button.boundingBox())!; expect(box.width).toBeGreaterThan(100); expect(box.height).toBeGreaterThan(44); }
      await page.screenshot({ path: `${output}/${theme}-settings-${width}.png`, animations: 'disabled' });
    }
    expect((await new AxeBuilder({ page }).include('.motion-settings').analyze()).violations).toEqual([]);
  }
});

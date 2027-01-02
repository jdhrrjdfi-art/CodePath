import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { seedSyntheticProfile, readRecords } from './controls-helpers';
import { mockAiSetup, readStoredProfile } from './onboarding-helpers';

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
  const button = page.locator('.press-sample');
  await button.focus();
  await page.keyboard.down('Space');
  await expect.poll(() => button.evaluate(el => parseFloat(getComputedStyle(el).scale))).toBeGreaterThan(1);
  await page.keyboard.up('Space');
  return button.evaluate(element => {
    const animation = element.getAnimations().find(effect => effect.id === 'codepath-release')!;
    if (!animation) throw new Error('Missing elastic return after releasing Space');
    animation.pause(); const duration = Number(animation.effect!.getTiming().duration);
    animation.currentTime = duration * .15; const first = getComputedStyle(element).scale, opacity = getComputedStyle(element).opacity;
    animation.currentTime = duration * .7; const second = getComputedStyle(element).scale;
    const frames = (animation.effect as KeyframeEffect).getKeyframes(); animation.play();
    return { duration, first, second, frames, opacity };
  });
}

for (const theme of ['dark', 'light'] as const) test(`${theme}: selectable global styles have distinct actual frames, persist and preserve learning data`, async ({ page }) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 1440, height: 1000 }); await seedSyntheticProfile(page);
  const before = await readRecords(page), evidence = [];
  await page.getByRole('button', { name: theme === 'dark' ? 'Тёмная' : 'Светлая', exact: true }).click();
  await page.getByRole('button', { name: /^Орбиты / }).click();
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

test('fixed motion timing is calm by default, disabling and re-enabling motion works', async ({ page }) => {
  await seedSyntheticProfile(page);
  await expect(page.getByRole('combobox', { name: 'Скорость анимаций', exact: true })).toHaveCount(0);
  await expect(page.locator('.glass-speed button[aria-pressed=true]')).toHaveText('Обычно');
  expect((await sample(page)).duration).toBe(460);
  await page.getByRole('button', { name: 'Анимации: Без анимаций', exact: false }).click();
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'off');
  await page.reload(); await expect(page.locator('html')).toHaveAttribute('data-motion', 'off');
  await page.getByRole('button', { name: 'Анимации: Плавный', exact: false }).click();
  await expect(page.locator('html')).toHaveAttribute('data-motion-style', 'smooth');
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'on');
  expect((await readStoredProfile(page)).settings.fontSize).toBe(18);
});

test('all route families share chosen motion, real card entrances and animated progress', async ({ page }) => {
  test.setTimeout(90000); await seedSyntheticProfile(page);
  await page.getByRole('button', { name: 'Анимации: Пружинный', exact: false }).click();
  await mockAiSetup(page);
  const routes = ['/', '/learn', '/learn/courses/python-basics', '/learn/python-first-program/theory', '/studio', '/skills/python', '/program/python', '/knowledge', '/progress', '/settings', '/playground/python', '/playground/web', '/onboarding'];
  const evidence = [];
  for (const route of routes) {
    await page.evaluate(() => { (window as any).__motionCalls = []; }); await page.goto('/#' + route);
    await expect(page.locator('main h1').first()).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-motion-style', 'spring');
    if (route === '/onboarding') {
      // Setup has its own stage instead of Shell's route container.
      const poses = await page.locator('.setup-intro').evaluate(el => {
        const animation = el.getAnimations().find(a => (a as CSSAnimation).animationName === 'stage-settle')!;
        animation.pause();
        animation.currentTime = 0;
        const first = getComputedStyle(el).translate;
        animation.finish();
        return [first, getComputedStyle(el).translate];
      });
      expect(poses[0]).not.toEqual(poses[1]);
    } else {
      await expect.poll(() => page.evaluate(() => (window as any).__motionCalls.filter((record: any) => /^codepath-(page|reveal)$/.test(record.animation.id)).length), { message: route }).toBeGreaterThan(0);
    }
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
  await seedSyntheticProfile(page);
  const details = page.locator('.privacy-details'), summary = details.locator('summary');
  await details.scrollIntoViewIfNeeded();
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

test('motion style tiles are keyboard accessible and preserve real changing frames', async ({ page }) => {
  await seedSyntheticProfile(page); const evidence = [];
  for (const [id, title] of styles) {
    const option = page.getByRole('button', { name: 'Анимации: ' + title, exact: false });
    await option.focus(); await option.press('Enter'); await expect(option).toHaveAttribute('aria-pressed', 'true');
    const frames = await sample(page);
    expect(frames.first).not.toBe(frames.second); evidence.push({ style: id, ...frames });
    expect((await readStoredProfile(page)).settings.appearance?.motionStyle).toBe(id);
  }
  await writeFile(`${output}/menu-frames.json`, JSON.stringify(evidence, null, 2));
});

test('off and OS reduced motion cancel all finite effects and preserve the previous style', async ({ page }) => {
  await seedSyntheticProfile(page);
  await page.getByRole('button', { name: 'Анимации: Воздушный', exact: false }).click();
  await page.getByRole('button', { name: 'Анимации: Без анимаций', exact: false }).click();
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'off');
  await expect(page.locator('.press-sample')).toBeDisabled();
  await page.locator('.motion-style-option[data-style=none]').hover();
  expect(await page.evaluate(() => document.getAnimations().filter(animation => animation.playState === 'running').length)).toBe(0);
  await expect(page.locator('.app-backdrop-canvas')).toHaveAttribute('data-animation', 'still');
  await page.reload(); await expect(page.getByRole('button', { name: 'Анимации: Без анимаций', exact: false })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('switch', { name: 'Анимации интерфейса', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Анимации: Воздушный', exact: false })).toHaveAttribute('aria-pressed', 'true');
  await page.emulateMedia({ reducedMotion: 'reduce' }); await expect(page.locator('html')).toHaveAttribute('data-motion', 'off');
  await expect(page.locator('.motion-system-note')).toBeVisible();
  await page.locator('.motion-style-option[data-style=airy]').hover();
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
  // Monaco's EditContext can be a zero-sized input. Exercise the rendered editor and its real keyboard path.
  const editor = page.getByRole('textbox', { name: 'Редактор python', exact: true });
  await editor.focus();
  await editor.press('ControlOrMeta+A');
  await page.keyboard.insertText('print("animations keep Python working")');
  await expect(page.locator('.monaco-editor .view-line').first()).toContainText('animations keep Python working');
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

test('turning motion off settles a moving press and an open disclosure', async ({ page }) => {
  await seedSyntheticProfile(page);
  const details = page.locator('.privacy-details'), summary = details.locator('summary');
  await summary.click();
  await expect(details).toHaveAttribute('open', '');
  await expect.poll(() => details.evaluate(element => element.style.overflow)).toBe('');
  await summary.click();
  await details.evaluate(element => {
    const closing = element.getAnimations().find(animation => animation.id === 'codepath-disclosure')!;
    closing.pause();
    const release = element.querySelector('summary')!.getAnimations().find(a => a.id === 'codepath-release')!;
    release.pause();
    (window as any).__previousMotion = release;
  });
  await page.evaluate(async () => {
    const { applyAppearance, appearanceSettings } = await import('/src/appearance/settings.ts');
    applyAppearance('light', { ...appearanceSettings(), motion: false }, false);
  });
  await expect.poll(() => page.evaluate(() => (window as any).__previousMotion.playState)).toBe('idle');
  await expect(details).not.toHaveAttribute('open'); await expect(details).toHaveCSS('overflow', 'visible');
  expect(await details.evaluate(element => element.getAnimations().length)).toBe(0);
});

test('style chooser is accessible and readable at narrow widths in both themes', async ({ page }) => {
  test.setTimeout(90000); await seedSyntheticProfile(page);
  for (const theme of ['dark', 'light']) {
    await page.getByRole('button', { name: theme === 'dark' ? 'Тёмная' : 'Светлая', exact: true }).click();
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: 1000 }); await page.locator('.motion-settings').scrollIntoViewIfNeeded();
      const overflow = await page.evaluate(() => ({ width: document.documentElement.scrollWidth, viewport: innerWidth,
        elements: [...document.querySelectorAll<HTMLElement>('*')].map(element => ({ name: element.tagName + (element.className && typeof element.className === 'string' ? '.' + element.className.split(' ').join('.') : ''), right: element.getBoundingClientRect().right }))
          .filter(element => element.right > innerWidth + 1).slice(0, 8) }));
      expect(overflow.width <= overflow.viewport, JSON.stringify(overflow)).toBe(true);
      for (const button of await page.locator('.motion-style-option').all()) { const box = (await button.boundingBox())!; expect(box.width).toBeGreaterThan(100); expect(box.height).toBeGreaterThan(44); }
      await page.screenshot({ path: `${output}/${theme}-settings-${width}.png`, animations: 'disabled' });
    }
    expect((await new AxeBuilder({ page }).include('.motion-settings').analyze()).violations).toEqual([]);
  }
});

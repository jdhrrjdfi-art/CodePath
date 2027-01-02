import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { writeFile } from 'node:fs/promises';
import { seedSyntheticProfile, firstPythonPractice, writePython, readRecords } from './controls-helpers';
import { mockAiSetup, readStoredProfile, configureLanguageHome } from './onboarding-helpers';
import { selectDesignOption } from './select-helpers';

const motionStyles = [['Плавный', 'smooth'], ['Пружинный', 'spring'], ['Воздушный', 'airy']] as const;

async function probeMotion(page: Page) {
  await page.addInitScript(() => {
    (window as any).surfaceAnimations = [];
    const original = Element.prototype.animate;
    Element.prototype.animate = function (...args) {
      const animation = original.apply(this, args);
      (window as any).surfaceAnimations.push({ element: this, animation });
      return animation;
    };
  });
}
async function sampleMotion(page: Page, kind: string) {
  await page.waitForFunction(kind => (window as any).surfaceAnimations.some((entry: any) => entry.element.isConnected && entry.animation.id === 'codepath-' + kind), kind);
  return page.evaluate(kind => {
    const entry = (window as any).surfaceAnimations.findLast((entry: any) => entry.element.isConnected && entry.animation.id === 'codepath-' + kind);
    const animation = entry.animation as Animation;
    const duration = Number(animation.effect!.getTiming().duration);
    animation.pause(); animation.currentTime = duration * .12;
    const first = { transform: getComputedStyle(entry.element).transform, opacity: getComputedStyle(entry.element).opacity, shadow: getComputedStyle(entry.element).boxShadow, outline: getComputedStyle(entry.element).outlineColor };
    animation.currentTime = duration * .75;
    const second = { transform: getComputedStyle(entry.element).transform, opacity: getComputedStyle(entry.element).opacity, shadow: getComputedStyle(entry.element).boxShadow, outline: getComputedStyle(entry.element).outlineColor };
    animation.play();
    return { kind, duration, first, second, target: entry.element.className || entry.element.tagName };
  }, kind);
}

test('settings menus and sheets play their exit animation before unmounting', async ({ page }) => {
  await seedSyntheticProfile(page);
  // The fixture starts at /index.html. Navigating to / recreates the document.
  await page.addInitScript(() => {
    document.addEventListener('animationstart', event => {
      if (event.animationName !== 'codepath-surface-exit' || !(event.target instanceof HTMLElement)) return;
      const surface = event.target.matches('.select-menu') ? 'menu' : 'sheet';
      document.documentElement.setAttribute('data-tested-exit-' + surface, event.animationName);
    });
  });
  await page.goto('/#/playground/python');
  await page.getByRole('button', { name: 'Шрифт и вид · настройки редактора', exact: true }).click();
  const field = page.getByRole('combobox', { name: 'Размер шрифта редактора', exact: true });
  await field.click();
  const menu = page.locator('.select-menu');
  await expect(menu).toBeVisible();
  await field.press('Escape');
  await expect(page.locator('html')).toHaveAttribute('data-tested-exit-menu', 'codepath-surface-exit');
  await expect(menu).toHaveCount(0);

  await page.goto('/#/');
  await page.getByRole('button', { name: 'Изменить выбор', exact: true }).click();
  const sheet = page.locator('.preferences-sheet');
  await sheet.getByRole('button', { name: /^Закрыть:/ }).click();
  await expect(page.locator('html')).toHaveAttribute('data-tested-exit-sheet', 'codepath-surface-exit');
  await expect(sheet).toHaveCount(0);
});

test('styled menus support keyboard, typeahead, focus, viewport placement and both palettes', async ({ page }) => {
  await seedSyntheticProfile(page); await page.goto('/#/settings');
  await page.getByRole('button', { name: 'Своя тема', exact: true }).click();
  const wheel = page.getByRole('slider', { name: 'Выбор цвета', exact: true });
  await wheel.press('ArrowRight');
  await expect(page.locator('html')).toHaveAttribute('data-custom-accent', /^#[a-f0-9]{6}$/i);
  await page.goto('/#/playground/python');
  await page.getByRole('button', { name: 'Шрифт и вид · настройки редактора', exact: true }).click();
  const font = page.getByRole('combobox', { name: 'Размер шрифта редактора', exact: true });
  await font.focus(); await font.press('ArrowDown');
  await expect(page.getByRole('listbox', { name: 'Размер шрифта редактора', exact: true })).toBeVisible();
  await font.press('End'); await font.press('Enter');
  expect((await readStoredProfile(page)).settings.fontSize).toBe(28);
  await expect(font).toBeFocused(); await font.press('ArrowDown'); await font.press('Tab');
  await expect(page.getByRole('listbox')).toHaveCount(0); await expect(font).not.toBeFocused();
  await page.getByRole('button', { name: 'Вернуться к моему коду', exact: true }).click();
  const captures = [];
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/#/settings');
    for (const theme of ['Светлая', 'Тёмная']) {
      await page.getByRole('button', { name: theme, exact: true }).click();
      await page.goto('/#/playground/python');
      await page.getByRole('button', { name: 'Шрифт и вид · настройки редактора', exact: true }).click();
      await font.click();
      const menu = page.getByRole('listbox', { name: 'Размер шрифта редактора', exact: true });
      await expect(menu).toBeVisible();
      const geometry = await menu.boundingBox();
      expect(geometry!.x).toBeGreaterThanOrEqual(10); expect(geometry!.x + geometry!.width).toBeLessThanOrEqual(width - 10);
      expect(geometry!.y).toBeGreaterThanOrEqual(10); expect(geometry!.y + geometry!.height).toBeLessThanOrEqual(890);
      await menu.evaluate(element => Promise.all(element.getAnimations().map(animation => animation.finished.catch(() => {}))));
      const audit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
      expect(audit.violations.map(item => ({ id: item.id, targets: item.nodes.map(node => node.target) }))).toEqual([]);
      captures.push({ width, theme, geometry, background: await menu.evaluate(element => getComputedStyle(element).backgroundColor) });
      await page.screenshot({ path: 'test-results/menu-' + width + '-' + (theme === 'Светлая' ? 'light' : 'dark') + '.png' });
      await font.press('Escape');
      await page.getByRole('button', { name: 'Вернуться к моему коду', exact: true }).click();
      await page.goto('/#/settings');
    }
  }
  await page.reload(); expect((await readStoredProfile(page)).settings.fontSize).toBe(28);
  await writeFile('test-results/menu-verification.json', JSON.stringify({ captures, keyboard: true, axe: true, persisted: true }, null, 2));
});

test('learning and playground routes animate without fading text or transforming editors', async ({ page }) => {
  await probeMotion(page); await seedSyntheticProfile(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const [title, style] of motionStyles) {
    await page.goto('/#/settings'); await page.getByRole('button', { name: 'Анимации: ' + title, exact: false }).click();
    for (const label of ['Мой путь', 'Песочница']) {
      await page.getByRole('navigation', { name: 'Основная навигация', exact: true }).getByRole('link', { name: label, exact: true }).click();
      const sample = await sampleMotion(page, 'page');
      expect(sample.first.opacity).toBe('1');expect(sample.second.opacity).toBe('1');
      expect(sample.first.transform!==sample.second.transform||sample.first.outline!==sample.second.outline).toBe(true);
      expect(sample.first.shadow).toBe(sample.second.shadow);
      if (await page.locator('.monaco-editor, iframe').count()>0) {
        expect(sample.first.transform).toBe('none'); expect(sample.second.transform).toBe('none');
      }
      if (style === 'spring') {
        for (const time of [40, 280]) {
          await page.evaluate(time => {
            const entry = (window as any).surfaceAnimations.findLast((entry: any) => entry.element.isConnected && entry.animation.id === 'codepath-page');
            entry.animation.pause(); entry.animation.currentTime = time;
          }, time);
          await page.screenshot({ path: 'test-results/route-bounce-' + (label === 'Мой путь' ? 'learn' : 'playground') + '-' + time + '.png' });
        }
      }
    }
  }
  await page.goto('/#/playground/python');
  await expect(page.locator('.monaco-editor')).toBeVisible();
  const editorSample = await sampleMotion(page, 'page');
  expect(editorSample.first.opacity).toBe('1');expect(editorSample.second.opacity).toBe('1');
  expect(editorSample.first.transform).toBe('none');expect(editorSample.second.transform).toBe('none');
  expect(editorSample.first.shadow).toBe(editorSample.second.shadow);
  expect(editorSample.first.outline).not.toBe(editorSample.second.outline);
});

test('ordinary routes animate with each style; off and reduced motion stop real effects', async ({ page }) => {
  await probeMotion(page); await seedSyntheticProfile(page);
  const measurements = [];
  for (const [title, style] of motionStyles) {
    await page.goto('/#/settings'); await page.getByRole('button', { name: 'Анимации: ' + title, exact: false }).click();
    await page.getByRole('navigation', { name: 'Основная навигация', exact: true }).getByRole('link', { name: 'Главная', exact: true }).click();
    await expect(page.locator('main')).toHaveAttribute('data-page', 'home');
    const sample = await sampleMotion(page, 'page');
    expect(sample.first).not.toEqual(sample.second); measurements.push({ style, ...sample });
    if (style === 'spring') {
      for (const time of [40, 400]) {
        await page.evaluate(time => {
          const entry = (window as any).surfaceAnimations.findLast((entry: any) => entry.animation.id === 'codepath-page');
          entry.animation.pause(); entry.animation.currentTime = time;
        }, time);
        await page.screenshot({ path: 'test-results/home-motion-' + time + '.png' });
      }
    }
  }
  // Default speed is normal. The three page curves have different settling times.
  await expect(page.locator('html')).toHaveAttribute('data-motion-speed', 'normal');
  expect(measurements.map(item => item.duration)).toEqual([460, 478, 497]);
  await mockAiSetup(page);
  await page.goto('/#/learn/python-first-program/theory');
  await page.getByRole('navigation', { name: 'Шаги теории', exact: true }).getByRole('button').first().click();
  await page.getByRole('button', { name: 'Далее', exact: true }).click();
  const theory = await sampleMotion(page, 'reveal'); expect(theory.first.transform).not.toBe(theory.second.transform);
  await page.goto('/#/settings'); await page.getByRole('switch', { name: 'Анимации интерфейса', exact: true }).click();
  const before = await page.evaluate(() => (window as any).surfaceAnimations.length);
  await page.getByRole('navigation', { name: 'Основная навигация', exact: true }).getByRole('link', { name: 'Прогресс', exact: true }).click();
  expect(await page.evaluate(() => (window as any).surfaceAnimations.length)).toBe(before);
  expect(await page.locator('main').evaluate(element => element.getAnimations({ subtree: true }).length)).toBe(0);
  await page.goto('/#/settings'); await page.getByRole('switch', { name: 'Анимации интерфейса', exact: true }).click();
  await page.emulateMedia({ reducedMotion: 'reduce' }); await expect(page.locator('html')).toHaveAttribute('data-motion', 'off');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('navigation', { name: 'Мобильная навигация', exact: true }).getByRole('link', { name: /Мой путь/ }).click();
  expect(await page.locator('main').evaluate(element => element.getAnimations({ subtree: true }).length)).toBe(0);
  await writeFile('test-results/app-motion.json', JSON.stringify({ measurements, theory, off: true, reducedMotion: true }, null, 2));
});

test('real Python run, check, exercise and lesson produce actual visual and distinct audio feedback without losing code', async ({ page }) => {
  test.setTimeout(100000);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await probeMotion(page);
  await page.addInitScript(() => {
    const Native = window.AudioContext; (window as any).soundEvents = [];
    window.AudioContext = class extends Native {
      createBufferSource() {
        const source = super.createBufferSource(), start = source.start.bind(source);
        source.start = (...args) => {
          const buffer=source.buffer;let peak=0,signature=2166136261;
          if(buffer)for(let channel=0;channel<buffer.numberOfChannels;channel++){const data=buffer.getChannelData(channel);for(let i=0;i<data.length;i+=32){peak=Math.max(peak,Math.abs(data[i]));signature=Math.imul(signature^Math.round(data[i]*32767),16777619);}}
          (window as any).soundEvents.push({duration:buffer?.duration??0,channels:buffer?.numberOfChannels??0,peak,signature:signature>>>0});start(...args);
        };
        return source;
      }
    };
  });
  await configureLanguageHome(page,'Python',false);
  await page.addInitScript(() => {
    const set = () => { if (document.documentElement) { document.documentElement.dataset.platform = 'android-preview'; observer.disconnect(); } };
    const observer = new MutationObserver(set); observer.observe(document, { childList: true, subtree: true }); set();
  });
  await page.reload();
  await page.goto('/#/settings'); await page.getByRole('button', { name: 'Анимации: Пружинный', exact: false }).click();
  const soundSwitch = page.getByRole('switch', { name: 'Звуки интерфейса', exact: true });
  if (await soundSwitch.getAttribute('aria-checked') === 'false') await soundSwitch.click();
  await firstPythonPractice(page);
  const initial = await readRecords(page);
  await page.getByRole('button', { name: 'Теория урока', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Теория урока', exact: true });
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'on');
  const sheetFrames = await sheet.evaluate(element => {
    const animation = element.getAnimations()[0];
    if (!animation) return ['no-animation', 'no-animation'];
    animation.pause(); animation.currentTime = 30; const first = getComputedStyle(element).translate + '|' + getComputedStyle(element).opacity;
    animation.currentTime = 400; const second = getComputedStyle(element).translate + '|' + getComputedStyle(element).opacity; animation.play(); return [first, second];
  });
  expect(sheetFrames[0]).not.toBe(sheetFrames[1]);
  await page.getByRole('button', { name: 'Вернуться к практике', exact: true }).click();
  expect((await readRecords(page)).drafts).toEqual(initial.drafts);
  await writePython(page, 'print("Привет, мир!")');
  await page.getByRole('button', { name: 'Запустить', exact: true }).click();
  const run = await sampleMotion(page, 'run');
  await expect(page.getByRole('log', { name: 'Вывод программы Python', exact: true })).toContainText('Привет, мир!');
  const result = await sampleMotion(page, 'result');
  expect(run.first).not.toEqual(run.second); expect(result.first).not.toEqual(result.second);
  const samples = [];
  for (const [index, source] of ['print("Привет, мир!")', 'print("Лёша")', 'print("Пишу код")\nprint("Пробую идеи")'].entries()) {
    if (index) { await page.getByRole('button', { name: 'Следующее упражнение', exact: true }).click(); await page.setViewportSize({ width: 390, height: 844 }); }
    await writePython(page, source);
    const count = await page.evaluate(() => (window as any).soundEvents.length);
    await page.getByRole('button', { name: 'Проверить', exact: true }).click();
    await expect(page.locator('.test-success')).toBeVisible();
    const sample = await sampleMotion(page, index === 2 ? 'lesson' : 'success'); expect(sample.first).not.toEqual(sample.second); samples.push(sample);
    await expect.poll(()=>page.evaluate(() => (window as any).soundEvents.length)).toBeGreaterThan(count);
  }
  const soundEvents = await page.evaluate(() => (window as any).soundEvents as {duration:number;channels:number;peak:number;signature:number}[]);
  // Interaction sounds are disabled: successful exercises and the finished
  // lesson are the two distinct learning cues in this prepared lesson.
  expect(new Set(soundEvents.map(event=>event.signature)).size).toBeGreaterThanOrEqual(2);
  for(const event of soundEvents){expect(event.peak).toBeGreaterThan(0);expect(event.channels).toBe(2);}
  await page.locator('.python-result').scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'test-results/lesson-success-mobile.png' });
  const before = await readRecords(page); await page.reload();
  const after = await readRecords(page); expect(after.drafts).toEqual(before.drafts);
  expect((await readStoredProfile(page)).lessonPractice?.['python-first-program'].versions['2'].completedAt).toBeTruthy();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await writeFile('test-results/learning-feedback.json', JSON.stringify({ run, result, samples, sheetFrames, soundEvents, realPython: true, mobile: true, reload: true, physicalSpeakers: 'not verified' }, null, 2));
});

test('ordinary text stays noneditable and selectable; editor settings are compact and code remains editable', async ({ page }) => {
  await seedSyntheticProfile(page); await page.goto('/#/settings');
  await expect(page.getByRole('combobox', { name: 'Размер шрифта редактора', exact: true })).toHaveCount(0);
  const paragraph = page.locator('.settings-section p').first(); await paragraph.click({ clickCount: 3 });
  expect(await page.evaluate(() => getSelection()?.toString().trim().length)).toBeGreaterThan(10);
  expect(await paragraph.evaluate(element => ({ editable: (element as HTMLElement).isContentEditable, designMode: document.designMode, selection: getComputedStyle(element).userSelect }))).toEqual({ editable: false, designMode: 'off', selection: 'auto' });
  await page.goto('/#/playground/python'); await page.getByRole('button', { name: 'Шрифт и вид · настройки редактора', exact: true }).click();
  await selectDesignOption(page, 'Размер шрифта редактора', '26');
  await selectDesignOption(page, 'Шрифт редактора', 'jetbrains');
  await selectDesignOption(page, 'Межстрочный интервал', '2');
  await page.getByRole('combobox', { name: 'Шрифт редактора', exact: true }).press('ArrowDown');
  await page.getByRole('combobox', { name: 'Шрифт редактора', exact: true }).press('Escape');
  await expect(page.getByRole('dialog', { name: 'Настройки редактора', exact: true })).toBeVisible();
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await expect(page.locator('.editor-preview-canvas .view-lines')).toHaveCSS('font-size', '26px');
  await expect(page.locator('.editor-preview-canvas .view-line').first()).toHaveCSS('line-height', '52px');
  await page.screenshot({ path: 'test-results/editor-settings-live.png' });
  await page.getByRole('button', { name: 'Вернуться к моему коду', exact: true }).click();
  await writePython(page, 'print("мой черновик")'); await page.reload();
  await expect(page.locator('.monaco-editor .view-lines').first()).toHaveCSS('font-size', '26px');
  await expect(page.locator('.monaco-editor .view-lines').first()).toHaveCSS('font-family', /CodePath JetBrains Mono/);
  await expect(page.locator('.monaco-editor .view-line').first()).toHaveCSS('line-height', '52px');
  await expect(page.locator('.monaco-editor')).toContainText('мой черновик');
});

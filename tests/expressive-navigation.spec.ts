import { expect, test, type Page } from '@playwright/test';
import { seedSyntheticProfile, readRecords, writePython } from './controls-helpers';
import { selectDesignOption } from './select-helpers';
import { mockAiSetup } from './onboarding-helpers';

test.use({ video: 'on' });

async function watchMotion(page: Page) {
  await page.addInitScript(() => {
    (window as any).motionSamples = [];
    (window as any).viewTransitions = [];
    const original = Element.prototype.animate;
    Element.prototype.animate = function (...args) {
      const animation = original.apply(this, args);
      (window as any).motionSamples.push({ element: this, animation });
      return animation;
    };
    const startTransition = Document.prototype.startViewTransition;
    if (startTransition) Document.prototype.startViewTransition = function (callback, options) {
      const transition = startTransition.call(this, callback, options);
      (window as any).viewTransitions.push(transition);
      return transition;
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

test('mobile navigation moves its contour and animates the selected label letters', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSyntheticProfile(page);
  await page.goto('/#/');
  const nav = page.getByRole('navigation', { name: 'Мобильная навигация', exact: true });
  for (const [linkName, index, route] of [['Путь - Мой путь', 1, '/learn'], ['Код - Песочница', 2, '/playground'], ['Прогресс', 3, '/progress']] as const) {
    await nav.getByRole('link', { name: linkName, exact: true }).click();
    await expect(nav).toHaveAttribute('data-active-index', String(index));
    await expect(page).toHaveURL(new RegExp('#' + route + '$'));
    expect(await nav.locator('a[aria-current="page"] span i').count()).toBeGreaterThan(1);
    const selectedLetters = await nav.locator('a[aria-current="page"] span i').evaluateAll(nodes => nodes.map(node => getComputedStyle(node).animationName));
    expect(selectedLetters).toContain('mobile-tab-letter-arrive');
    const contour = await nav.locator('.mobile-nav-indicator').evaluate(element => getComputedStyle(element).transform);
    expect(contour).not.toBe('none');
  }
});

test('touch drag tracks the glass tab and commits only on release', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSyntheticProfile(page);
  await page.goto('/#/');
  const nav = page.getByRole('navigation', { name: 'Мобильная навигация' });
  const lens = nav.locator('.mobile-nav-indicator');
  expect(await lens.evaluate(element => getComputedStyle(element).backdropFilter)).toContain('blur(7px)');
  const centers = await nav.locator('a').evaluateAll(links => links.map(link => {
    const box = link.getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }));
  const session = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', x?: number) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ x, y: centers[0].y }] });
  await touch('touchStart', centers[0].x);
  await expect(nav).toHaveAttribute('data-press', 'true');
  expect(await lens.evaluate(element => getComputedStyle(element).scale)).toBe('1');
  await page.waitForTimeout(140);
  expect(await lens.evaluate(element => getComputedStyle(element).scale)).toBe('1');
  const intermediate = (centers[1].x + centers[2].x) / 2;
  await touch('touchMove', intermediate);
  await expect(nav).toHaveAttribute('data-dragging', 'true');
  await expect(page).toHaveURL(/#\/$/);
  const position = await lens.evaluate(element => new DOMMatrix(getComputedStyle(element).transform).m41);
  expect(position).toBeCloseTo(intermediate - centers[0].x, 0);
  const heldTransform = await lens.evaluate(element => getComputedStyle(element).transform);
  await page.waitForTimeout(100);
  expect(await lens.evaluate(element => getComputedStyle(element).transform)).toBe(heldTransform);
  await expect.poll(() => lens.evaluate(element => getComputedStyle(element).scale)).toBe('1');
  const bounds = await Promise.all([nav.boundingBox(), lens.boundingBox()]);
  expect(bounds[0]).not.toBeNull(); expect(bounds[1]).not.toBeNull();
  expect(bounds[1]!.x).toBeGreaterThanOrEqual(bounds[0]!.x);
  expect(bounds[1]!.x + bounds[1]!.width).toBeLessThanOrEqual(bounds[0]!.x + bounds[0]!.width);
  await touch('touchMove', centers[2].x);
  await touch('touchEnd');
  await expect(page).toHaveURL(/#\/playground$/);
  await expect(nav).toHaveAttribute('data-active-index', '2');
  await expect(nav).not.toHaveAttribute('data-dragging');
  await touch('touchStart', centers[2].x);
  await touch('touchMove', centers[0].x);
  await touch('touchCancel');
  await expect(page).toHaveURL(/#\/playground$/);
  await expect(nav).not.toHaveAttribute('data-dragging');
});

test('Android top chrome and heading reveal stay active together', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => Object.defineProperty(navigator, 'userAgent', { configurable: true, value: navigator.userAgent + ' CodePathAndroidApp/1' }));
  await seedSyntheticProfile(page);
  await page.goto('/#/settings');
  await page.evaluate(() => {
    document.documentElement.dataset.motion = 'on';
    document.documentElement.dataset.motionLevel = 'rich';
    document.documentElement.style.setProperty('--native-safe-top', '40px');
  });
  await expect(page.locator('html')).toHaveAttribute('data-platform', 'android-preview');
  const locale = page.locator('.language-switch button[aria-pressed="true"]');
  const chrome = await page.evaluate(() => ({
    localeFill: getComputedStyle(document.querySelector('.language-switch button[aria-pressed="true"]')!).backgroundColor,
    localeOutline: getComputedStyle(document.querySelector('.language-switch button[aria-pressed="true"]')!).outlineStyle,
    settingsOutline: getComputedStyle(document.querySelector('.topbar .icon-button')!).outlineStyle,
    topInset: getComputedStyle(document.querySelector('.app-shell .topbar')!).paddingTop,
    titleMotion: getComputedStyle(document.querySelector('.page-main h1')!).animationName,
    letters: getComputedStyle(document.querySelector('.page-main h1 .animated-title-letter')!).animationName,
  }));
  await expect(locale).toBeVisible();
  expect(chrome.localeFill).toBe('rgba(0, 0, 0, 0)');
  expect(chrome.localeOutline).toBe('none');
  expect(chrome.settingsOutline).toBe('none');
  expect(chrome.topInset).toBe('40px');
  expect(chrome.titleMotion).toBe('none');
  expect(chrome.letters).toBe('title-letter-reveal');
});

test('mobile chrome fixes stay active when a WebView omits its platform marker', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSyntheticProfile(page);
  await page.goto('/#/settings');
  await page.evaluate(() => {
    document.documentElement.dataset.motion = 'on';
    document.documentElement.dataset.motionLevel = 'rich';
    document.documentElement.style.setProperty('--native-safe-top', '40px');
  });
  await expect(page.locator('html')).not.toHaveAttribute('data-platform', 'android-preview');
  const state = await page.evaluate(() => ({
    localeFill: getComputedStyle(document.querySelector('.language-switch button[aria-pressed="true"]')!).backgroundColor,
    localeOutline: getComputedStyle(document.querySelector('.language-switch button[aria-pressed="true"]')!).outlineStyle,
    settingsOutline: getComputedStyle(document.querySelector('.topbar .icon-button')!).outlineStyle,
    titleMotion: getComputedStyle(document.querySelector('.page-main h1')!).animationName,
    letters: getComputedStyle(document.querySelector('.page-main h1 .animated-title-letter')!).animationName,
  }));
  expect(state.localeFill).toBe('rgba(0, 0, 0, 0)');
  expect(state.localeOutline).toBe('none');
  expect(state.settingsOutline).toBe('none');
  expect(state.titleMotion).toBe('none');
  expect(state.letters).toBe('title-letter-reveal');
});

for (const width of [1440, 390]) test('expressive first launch and all three onboarding steps visibly move at ' + width, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await watchMotion(page);
  await mockAiSetup(page);
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-motion-level', 'rich');
  await page.evaluate(() => { document.documentElement.dataset.motion = 'on'; });
  await page.getByRole('button', { name: 'Начать настройку', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Что хочешь освоить?', exact: true })).toBeVisible();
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
  await expect.poll(() => page.evaluate(() => (window as any).viewTransitions.length)).toBe(1);
  await expect(page.getByRole('heading', { name: 'Какие языки изучать?', exact: true })).toBeVisible();
  const languages = await measure(page, '.choice-card', 'item');
  expect(languages.start).not.toBe(languages.finish);
  await page.getByRole('button', { name: 'Python', exact: true }).click();
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).viewTransitions.length)).toBe(2);
  await expect(page.getByRole('heading', { name: 'Как подключим помощника?', exact: true })).toBeVisible();
  const aiStep = await measure(page, '.setup-intro h1', 'reveal');
  expect(aiStep.start).not.toBe(aiStep.finish);
  await expect(page.getByRole('radio', { name: /На этом устройстве/ })).toHaveCount(0);
  await expect(page.getByRole('radio', { name: 'На сервере' })).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Через API' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Продолжить без ИИ' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Завершить настройку' })).toBeDisabled();
  await page.screenshot({ path: 'test-results/expressive-ai-' + width + '.png', fullPage: true, animations: 'disabled' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Назад', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).viewTransitions.length)).toBe(3);
  await expect(page.getByRole('heading', { name: 'Какие языки изучать?', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).viewTransitions.length)).toBe(4);
  await expect(page.getByRole('heading', { name: 'Как подключим помощника?', exact: true })).toBeVisible();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-motion-level', 'rich');
  await expect(page.getByRole('heading', { name: 'Как подключим помощника?', exact: true })).toBeVisible();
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
  await expect(page.getByRole('group',{name:/^Курс /})).toHaveCount(8);
  const added = await measure(page, '.language-choice-card[role=group]:nth-child(8)', 'item');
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

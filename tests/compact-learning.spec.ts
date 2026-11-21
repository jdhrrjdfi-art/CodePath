import { expect, test, type Page } from '@playwright/test';
import { compactMaterial } from './compact-lesson-fixture.mjs';
import { tenLessonCurriculum, learningRequest } from './dynamic-fixtures.mjs';

async function lesson(page: Page, theme: 'dark' | 'light', locale: 'ru' | 'en') {
  await page.context().route('**/api/accounts/**', route => route.fulfill({ json: { configured: false } }));
  await page.route('**/api/tutor/status', route => route.fulfill({ json: { available: false, state: 'disabled', providerKind: null, session: null } }));
  await page.route('**/api/tutor/jobs/**', route => { throw new Error('Presentation tests must not request inference'); });
  await page.goto('/');
  await page.evaluate(async ({ theme, locale, compactMaterial, tenLessonCurriculum, learningRequest }) => {
    const { createProfile, saveProfile } = await import('/src/storage/database.ts');
    const { applyDynamic } = await import('/src/learning/dynamic.ts');
    let p = createProfile(); const at = '2026-11-06T00:00:00Z';
    p.selectedCourseId = 'python-basics'; p.aiSetup = { mode: 'none', modelId: 'qwen3-4b-q4km' };
    p.settings.theme = theme; p.settings.interfaceLanguage = locale;
    p.settings.editor = { version: 1, font: 'courier', lineSpacing: 1.7, tabSize: 4, lineNumbers: true, minimap: false, activeLine: true, whitespace: 'none', ligatures: false, cursor: 'line', blink: 'blink' };
    p.settings.appearance = { version: 1, accent: 'sage', motion: true, motionLevel: 'rich', motionStyle: 'spring', motionSpeed: 'fast', typography: { font: 'golos', headingFont: 'inherit', bodyWeight: 400, headingWeight: 650 }, sounds: { enabled: false, volume: 0 } };
    p.learningPreferences = { version: 1, interests: [{ kind: 'language', languageId: 'python' }], dailyGoal: null, onboarding: { status: 'completed', at } };
    p = applyDynamic(p, { kind: 'propose', program: { id: 'compact-ui', createdAt: at, providerKind: 'local', request: learningRequest, proposal: tenLessonCurriculum, materials: {}, progress: {} } }, at, 'fixture-proposal');
    p = applyDynamic(p, { kind: 'accept', programId: 'compact-ui', curriculum: tenLessonCurriculum }, at, 'fixture-accept');
    // Saved reference material, no execution or model-verification claims from this UI test.
    p = applyDynamic(p, { kind: 'material', programId: 'compact-ui', nodeId: 'rectangle-area', material: compactMaterial }, at, 'fixture-material');
    await saveProfile(p);
  }, { theme, locale, compactMaterial, tenLessonCurriculum, learningRequest });
  await page.goto('/#/studio/compact-ui/rectangle-area'); await page.reload();
  const activities = page.locator('.dynamic-activities'); await expect(activities).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  return activities;
}
async function choose(page: Page, index: number) {
  await page.locator('.dynamic-activity-navigation button').nth(index).click();
  await expect.poll(() => page.evaluate(async () => {
    const { loadProfile } = await import('/src/storage/database.ts');
    return (await loadProfile())!.dynamicLearning!.programs['compact-ui'].progress['rectangle-area'].activities?.currentId;
  })).toBe(compactMaterial.content.activitySet.items[index].id);
}
async function fits(page: Page, button: string) {
  await page.locator('.dynamic-activities').evaluate(el => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
  await expect.poll(() => page.evaluate(button => {
    const root = document.querySelector('.dynamic-activities')!;
    const last = [...root.querySelectorAll('button')].find(el => el.textContent?.trim() === button)!;
    const top = root.querySelector('header')!.getBoundingClientRect().top;
    const nav = document.querySelector('.mobile-nav')?.getBoundingClientRect();
    const bottom = nav && nav.height ? nav.top : innerHeight;
    return top >= 0 && last.getBoundingClientRect().bottom <= bottom - 8 && document.documentElement.scrollWidth <= innerWidth;
  }, button)).toBe(true);
}

for (const theme of ['dark', 'light'] as const) for (const locale of ['ru', 'en'] as const) {
  test(`compact saved questions and code fit a phone, ${theme}/${locale}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const activities = await lesson(page, theme, locale);
    await expect(page.locator('.lesson-theory')).not.toHaveAttribute('open');
    await expect(activities.getByText('Вопрос и ключ предложены ИИ', { exact: false })).toHaveCount(0);
    await expect(activities.locator('.dynamic-task .lesson-code')).toBeVisible();
    await fits(page, locale === 'en' ? 'Check answer' : 'Проверить ответ');
    const fonts = await page.evaluate(() => ({ body: getComputedStyle(document.body).fontFamily, option: getComputedStyle(document.querySelector('.dynamic-question label')!).fontFamily }));
    expect(fonts.option).toBe(fonts.body);
    await page.screenshot({ path: test.info().outputPath('question.png'), fullPage: false });
    await choose(page, 2);
    await expect(activities.locator('label .lesson-output')).toHaveCount(3);
    await expect(activities.locator('label .lesson-code')).toHaveCount(3);
    await fits(page, locale === 'en' ? 'Check answer' : 'Проверить ответ');
    // Measure after the real entrance finishes; do not disable the user's animations.
    await activities.evaluate(async root => { await Promise.all(root.getAnimations({subtree:true}).map(animation=>animation.finished.catch(()=>{}))); });
    const beforeSelection = await page.evaluate(() => scrollY);
    await activities.locator('input[type=radio]').first().check();
    await expect(activities.locator('input[type=radio]').first()).toBeChecked();
    expect(await page.evaluate(() => scrollY)).toBeCloseTo(beforeSelection, 0);
    await page.screenshot({ path: test.info().outputPath('compare.png'), fullPage: false });
    await choose(page, 3);
    await expect(activities.getByRole('textbox', { name: /python/ })).toBeVisible();
    await fits(page, locale === 'en' ? 'Run tests' : 'Проверить запуском');
    await page.screenshot({ path: test.info().outputPath('editor.png'), fullPage: false });
    const source = await page.evaluate(async () => { const { loadProfile } = await import('/src/storage/database.ts'); return (await loadProfile())!.dynamicLearning!.materials['compact-lesson-fixture'].content; });
    expect(source).toEqual(compactMaterial.content);
  });
}

test('lesson typography and selection use shared preferences, with reduced motion respected', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const activities = await lesson(page, 'dark', 'ru');
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.motion)).toBe('on');
  const running = await activities.locator('input[type=radio]').first().evaluate(input => {
    (input as HTMLInputElement).click();
    return input.closest('label')!.getAnimations().some(animation => animation.id === 'codepath-select' && animation.playState === 'running');
  });
  expect(running).toBe(true);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const reduced = await activities.locator('input[type=radio]').nth(1).evaluate(input => {
    (input as HTMLInputElement).click();
    return input.closest('label')!.getAnimations().filter(animation => animation.id === 'codepath-select').length;
  });
  expect(reduced).toBe(0);
  await page.locator('.lesson-theory > summary').click();
  await expect(page.locator('.lesson-theory section').first()).toBeVisible();
  await expect(page.locator('.lesson-theory-more').first()).not.toHaveAttribute('open');
  await page.screenshot({ path: test.info().outputPath('desktop.png'), fullPage: true });
});

test('compact exercise also fits a narrow 360 by 800 phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await lesson(page, 'dark', 'ru');
  await choose(page, 2);
  await fits(page, 'Проверить ответ');
  await page.screenshot({ path: test.info().outputPath('narrow-phone.png'), fullPage: false });
  await choose(page, 3);
  await fits(page, 'Проверить запуском');
});

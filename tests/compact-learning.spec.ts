import { expect, test, type Page } from '@playwright/test';
import { compactMaterial } from './compact-lesson-fixture.mjs';
import { tenLessonCurriculum, learningRequest } from './dynamic-fixtures.mjs';

test.use({serviceWorkers:'block'});

async function lesson(page: Page, theme: 'dark' | 'light', locale: 'ru' | 'en') {
  const origin=new URL(test.info().project.use.baseURL!).origin;
  await page.context().route('**/*', route => {
    const url=new URL(route.request().url());
    if(url.origin!==origin)return route.abort('blockedbyclient');
    if(url.pathname.startsWith('/api/accounts/'))return route.fulfill({json:{configured:false}});
    if(url.pathname==='/api/tutor/status')return route.fulfill({json:{
      available:true,configured:true,state:'configured',providerKind:'local',session:'compact-presentation-only',
    }});
    if(/^\/api\/tutor\/jobs(?:\/|$)/.test(url.pathname))throw new Error('Presentation tests must not request inference');
    if(/^\/api\/tutor(?:\/|$)/.test(url.pathname))return route.abort('blockedbyclient');
    return route.continue();
  });
  await page.goto('/');
  await page.evaluate(async ({ theme, locale, compactMaterial, tenLessonCurriculum, learningRequest }) => {
    const { createProfile, saveProfile } = await import('/src/storage/database.ts');
    const { applyDynamic } = await import('/src/learning/dynamic.ts');
    let p = createProfile(); const at = '2026-11-06T00:00:00Z';
    p.selectedCourseId = 'python-basics'; p.aiSetup = { mode: 'local', modelId: 'qwen3-4b-q4km' }; p.aiConsent = {enabled:true,at};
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
  await page.goto('/#/studio/compact-ui/rectangle-area/practice' + (locale==='en'?'?original=1':'')); await page.reload();
  const activities = page.locator('.dynamic-activities'); await expect(activities).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  return activities;
}
async function choose(page: Page, index: number, locale: 'ru'|'en'='ru') {
  const activities=page.locator('.dynamic-activities');
  const items=compactMaterial.content.activitySet.items;
  const current=()=>page.evaluate(async () => {
    const {loadProfile}=await import('/src/storage/database.ts');
    return (await loadProfile())!.dynamicLearning!.programs['compact-ui'].progress['rectangle-area'].activities?.currentId;
  });
  const savedId=await current();
  const start=items.findIndex(item=>item.id===savedId);
  expect(start).toBeGreaterThanOrEqual(0);
  for(let cursor=start;cursor<index;cursor++) {
    const question=items[cursor];
    expect(['single-choice','multiple-choice','find-error']).toContain(question.kind);
    const options=activities.getByRole(question.kind==='multiple-choice'?'checkbox':'radio');
    for(const answer of question.answers)await options.nth(answer).check();
    await activities.getByRole('button',{name:locale==='en'?'Check':'Проверить',exact:true}).click();
    await activities.getByRole('button',{name:locale==='en'?'Next exercise':'Следующее задание',exact:true}).click();
    await expect.poll(current).toBe(items[cursor+1].id);
  }
  expect(await current()).toBe(items[index].id);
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
    await expect(page.locator('.dynamic-theory-page')).toHaveCount(0);
    await expect(page.locator('.dynamic-return-theory')).toBeVisible();
    await expect(activities.getByText('Вопрос и ключ предложены ИИ', { exact: false })).toHaveCount(0);
    await expect(activities.locator('.dynamic-task .lesson-code')).toBeVisible();
    await fits(page, locale === 'en' ? 'Check' : 'Проверить');
    const fonts = await page.evaluate(() => ({ body: getComputedStyle(document.body).fontFamily, option: getComputedStyle(document.querySelector('.dynamic-question label')!).fontFamily }));
    expect(fonts.option).toBe(fonts.body);
    await page.screenshot({ path: test.info().outputPath('question.png'), fullPage: false });
    await choose(page, 2, locale);
    await expect(activities.locator('label .lesson-output')).toHaveCount(3);
    await expect(activities.locator('label .lesson-code')).toHaveCount(3);
    await fits(page, locale === 'en' ? 'Check' : 'Проверить');
    // Measure after the real entrance finishes; do not disable the user's animations.
    await activities.evaluate(async root => { await Promise.all(root.getAnimations({subtree:true}).map(animation=>animation.finished.catch(()=>{}))); });
    const beforeSelection = await page.evaluate(() => scrollY);
    await activities.locator('input[type=radio]').first().check();
    await expect(activities.locator('input[type=radio]').first()).toBeChecked();
    expect(await page.evaluate(() => scrollY)).toBeCloseTo(beforeSelection, 0);
    await page.screenshot({ path: test.info().outputPath('compare.png'), fullPage: false });
    await choose(page, 3, locale);
    await expect(activities.getByRole('textbox', { name: /python/ })).toBeVisible();
    await fits(page, locale === 'en' ? 'Check' : 'Проверить');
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
  await page.getByRole('link',{name:'Вернуться к теории',exact:true}).click();
  const theory=page.getByRole('article',{name:'Теория персональной темы',exact:true});
  await expect(theory.locator('section').first()).toBeVisible();
  await expect(theory.locator('.study-chapter-count')).toHaveText('Глава 1 / 2');
  await page.screenshot({ path: test.info().outputPath('desktop.png'), fullPage: true });
});

test('compact exercise also fits a narrow 360 by 800 phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await lesson(page, 'dark', 'ru');
  await choose(page, 2);
  await fits(page, 'Проверить');
  await page.screenshot({ path: test.info().outputPath('narrow-phone.png'), fullPage: false });
  await choose(page, 3);
  await fits(page, 'Проверить');
});

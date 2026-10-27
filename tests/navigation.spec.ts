import { expect, test } from '@playwright/test';
import { createProfile } from '../src/storage/database';
import { completeOnboarding, skipOnboarding } from '../src/learning/preferences';
import { applyDynamic } from '../src/learning/dynamic';
import { applyLearningEvent } from '../src/learning/lesson-flow';
import { firstPythonFlow } from '../src/content/python-course';
import { curriculum, learningRequest } from './dynamic-fixtures.mjs';
import { readStoredProfile } from './onboarding-helpers';

const at = '2026-10-20T00:00:00Z';
const states = ['new', 'guest', 'no-interests', 'python', 'partial', 'saved', 'accepted-program'] as const;
for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test('navigation is literal for all guest/profile states at ' + viewport.width, async ({ browser }) => {
    test.setTimeout(150000);
    for (const state of states) {
      const context = await browser.newContext({ viewport });
      const page = await context.newPage();
      try {
        let profile = createProfile();
        if (state === 'guest') profile = skipOnboarding(profile, at);
        if (state === 'no-interests') profile = completeOnboarding(profile, [], null, at);
        if (['python', 'partial', 'saved', 'accepted-program'].includes(state)) profile = completeOnboarding(profile, [{ kind: 'language', languageId: 'python' }], null, at);
        if (state === 'partial') profile = applyLearningEvent(profile, firstPythonFlow, { type: 'read', stepId: firstPythonFlow.steps[0].id }, at);
        if (state === 'saved') { profile.completed['hello-web'] = at; profile.attempts.push({ lessonId: 'hello-web', at, passed: true, failedTests: [] }); profile.selectedCourseId = 'web-workshop'; }
        const id = crypto.randomUUID();
        if (state === 'accepted-program') {
          profile = applyDynamic(profile, { kind: 'propose', program: { id, createdAt: at, providerKind: 'local', request: learningRequest as any, proposal: curriculum, materials: {}, progress: {} } }, at, 'synthetic-proposal');
          profile = applyDynamic(profile, { kind: 'accept', programId: id, curriculum }, at, 'synthetic-accept');
        }
        await page.goto('/#/progress'); await expect(page.locator('main')).toBeVisible();
        await page.evaluate(async profile => { const storage = await import('/src/storage/database.ts'); await storage.saveProfile(profile); await storage.saveSourceDraft('python', 'navigation-fixture', 'print("keep my draft")'); }, profile);
        await page.reload();
        await expect(page.locator('main')).toHaveAttribute('data-page', 'progress');
        if (state !== 'saved') await expect(page.getByRole('heading', { name: 'Твой прогресс', exact: true })).toBeVisible();
        const hasLanguage=profile.learningPreferences?.interests.some(interest=>interest.kind==='language');
        if(hasLanguage)await expect(page.getByRole('progressbar',{name:'Прогресс программы',exact:true})).toBeVisible();
        else await expect(page.getByRole('link',{name:'Выбрать цель обучения',exact:true})).toBeVisible();
        const nav = page.getByRole('navigation', { name: viewport.width > 760 ? 'Основная навигация' : 'Мобильная навигация', exact: true });
        for (const [label, path, expected] of [['Мой путь', '/learn', 'learn'], ['Песочница', '/playground', 'playground'], ['Прогресс', '/progress', 'progress']] as const) {
          const link = nav.getByRole('link', { name: label, exact: true });
          const target = await link.evaluate(element => { const box = element.getBoundingClientRect(); return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)?.closest('a')?.getAttribute('href'); });
          expect(target).toBe('#' + path); await link.click();
          await expect(page).toHaveURL(new RegExp('#' + path + '$')); await expect(page.locator('main')).toHaveAttribute('data-page', expected);
        }
        if(hasLanguage)await page.getByRole('link',{name:'Мои знания по языкам',exact:true}).click();
        else await page.goto('/#/knowledge');
        await expect(page).toHaveURL(/#\/knowledge$/);
        await expect(page.locator('main')).toHaveAttribute('data-page', 'progress');
        const progress = nav.getByRole('link', { name: 'Прогресс', exact: true });
        await progress.click({ clickCount: 3 }); await expect(page).toHaveURL(/#\/progress$/);
        await page.getByRole('link', { name: 'Настройки', exact: true }).filter({ visible: true }).click();
        if(state==='new')await expect(page.locator('.setup-settings-layout')).toBeVisible();
        else await expect(page.locator('main')).toHaveAttribute('data-page','settings');
        await page.goBack();
        await expect(page.locator('main')).toHaveAttribute('data-page', 'progress');
        await page.goto('/#/studio'); await expect(page.locator('main')).toHaveAttribute('data-page', 'learn');
        await progress.click(); await expect(page).toHaveURL(/#\/progress$/);
        if (state === 'accepted-program') {
          for (const path of ['/studio/' + id, '/studio/' + id + '/rectangle-area', '/skills/python', '/learn/python-first-program', '/learn/courses/web-workshop']) {
            await page.goto('/#' + path); await expect(page).toHaveURL(new RegExp('#' + path + '$')); await expect(page.locator('main')).toHaveAttribute('data-page', 'learn');
            await progress.click(); await expect(page.locator('main')).toHaveAttribute('data-page', 'progress');
          }
        }
        const stored = await readStoredProfile(page); expect(stored.completed).toEqual(profile.completed); expect(stored.attempts).toEqual(profile.attempts); expect(stored.lessonLearning).toEqual(profile.lessonLearning);
        await expect(page.locator('.topbar-avatar')).toHaveCount(0);
        await expect(page.locator('.user-avatar:visible')).toHaveCount(viewport.width > 760 ? 1 : 0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        if (state === 'new') await page.screenshot({ path: 'test-results/navigation-empty-' + viewport.width + '.png', fullPage: true });
        await nav.getByRole('link', { name: 'Главная', exact: true }).click();
        await expect(page).toHaveURL(/#\/$/);
        if (state === 'new') await expect(page.getByRole('heading', { name: 'Что хочешь освоить?', exact: true })).toBeVisible();
        else await expect(page.locator('main')).toHaveAttribute('data-page', 'home');
      } finally { await context.close(); }
    }
  });
}

test('short desktop keeps the one profile and settings reachable; logo uses the actual accent in both themes', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 600 }); await page.goto('/#/progress');
  const settings = page.locator('.profile-settings'); await settings.scrollIntoViewIfNeeded(); await settings.click();
  await expect(page).toHaveURL(/#\/settings$/); await expect(page.locator('.topbar-avatar')).toHaveCount(0);
  for (const theme of ['dark', 'light']) {
    await page.evaluate(async theme => { const storage = await import('/src/storage/database.ts'); const profile = (await storage.loadProfile()) ?? storage.createProfile(); if (profile) { profile.settings.theme = theme; profile.settings.appearance = { version: 1, accent: 'violet', motion: false, sounds: { enabled: false, volume: 0.35 } }; await storage.saveProfile(profile); } }, theme);
    await page.reload();
    await page.goto('/#/progress');
    await expect(page.locator('html')).toHaveAttribute('data-accent', 'violet');
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    const colors = await page.locator('.brand-symbol:visible').first().evaluate(element => { const path = element.querySelector('svg path:last-child')!; const probe = document.createElement('span'); probe.style.color = 'var(--accent)'; document.body.append(probe); const expected = getComputedStyle(probe).color; probe.remove(); return { color: getComputedStyle(path).stroke, expected, background: getComputedStyle(element).backgroundColor }; });
    expect(colors.color).toBe(colors.expected);
    expect(colors.background).toBe('rgba(0, 0, 0, 0)');
  }
});

test('the skip link is offscreen unless focused and cannot cover navigation or change its route', async ({ page }) => {
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 844 }); await page.goto('/#/learn/courses/web-workshop');
    await expect(page.locator('main')).toHaveAttribute('data-page', 'learn');
    await page.evaluate(() => window.scrollTo(0, 400));
    expect(await page.locator('.skip-link').evaluate(element => element.getBoundingClientRect().bottom)).toBeLessThanOrEqual(0);
    await page.locator('.skip-link').focus(); await expect(page.locator('.skip-link')).toBeInViewport();
    await page.locator('.skip-link').click(); await expect(page.locator('main')).toBeFocused();
    await expect(page).toHaveURL(/#\/learn\/courses\/web-workshop$/);
    const nav = page.getByRole('navigation', { name: width > 760 ? 'Основная навигация' : 'Мобильная навигация', exact: true });
    await nav.getByRole('link', { name: 'Прогресс', exact: true }).click(); await expect(page).toHaveURL(/#\/progress$/);
  }
});

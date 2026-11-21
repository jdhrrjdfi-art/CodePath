import { expect, test } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';

test.use({ userAgent: 'CodePathAndroidApp/1', viewport: { width: 363, height: 792 }, isMobile: true, hasTouch: true });

test('the Android model refreshes recommendations automatically and reuses fresh results', async ({ page }) => {
  await page.addInitScript(() => {
    const bridge = {
      onmessage: null as null | ((message: { data: string }) => void),
      postMessage(raw: string) {
        const input = JSON.parse(raw);
        if (input.action !== 'ask') return;
        sessionStorage.setItem('recommendation-input', input.context);
        sessionStorage.setItem('recommendation-count', String(Number(sessionStorage.getItem('recommendation-count') ?? 0) + 1));
        setTimeout(() => bridge.onmessage?.({ data: JSON.stringify({
          id: input.id, state: 'complete', text: '{"choice":1,"reason":"Эту тему стоит повторить после неудачных попыток"}',
        }) }), 520);
      },
    };
    Object.defineProperty(window, 'CodePathDeviceAssistant', { value: bridge });
  });
  await seedSyntheticProfile(page);
  await page.evaluate(async () => {
    const { loadProfile, saveProfile } = await import('/src/storage/database.ts');
    const profile = (await loadProfile())!;
    profile.aiSetup = { mode: 'local', modelId: 'qwen3-0.6b-q8' };
    profile.learningPreferences!.interests.push({ kind: 'course', courseId: 'cs-foundations' });
    profile.attempts = [{ lessonId: 'python-first-program', at: '2026-11-06T00:00:00Z', passed: false, failedTests: ['private-detail'] }];
    await saveProfile(profile);
  });
  await page.goto('/#/');
  await page.reload();
  const directions = page.locator('.interest-hero-emblem svg');
  await expect(directions).toHaveClass(/lucide-compass/);
  await expect(page.getByRole('article', { name: 'Направление Основы информатики' }).locator('svg').first()).toHaveClass(/lucide-cpu/);
  await expect(page.getByText('ВЫБРАНО ВАМИ', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Твой путь', { exact: true })).toHaveCount(0);
  await expect(page.locator('.language-groups')).toHaveCount(0);
  const cards = await page.locator('.interest-home-card').evaluateAll(elements => elements.map(element => {
    const card = element as HTMLElement;
    return { top: card.offsetTop, left: card.offsetLeft, height: card.offsetHeight };
  }));
  expect(cards).toHaveLength(2);
  expect(cards[0].top).toBe(cards[1].top);
  expect(cards[1].left).toBeGreaterThan(cards[0].left);
  expect(Math.max(...cards.map(card => card.height))).toBeLessThan(180);
  const button = page.getByRole('button', { name: 'Подобрать с ИИ' });
  await expect(button).toBeVisible();
  await expect(button).toHaveText('');
  await expect(page.locator('.interest-home-footer')).toHaveCount(0);
  await expect(page.getByText('Подбираем рекомендацию…')).toBeVisible();
  await expect(button.locator('svg')).toHaveCSS('animation-name', 'advice-spin');
  await expect(page.locator('.home-advice-card')).toContainText('Эту тему стоит повторить после неудачных попыток');
  await expect(page.locator('.home-advice-card')).toHaveCSS('animation-name', 'advice-arrive');
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(0);
  const raw = await page.evaluate(() => sessionStorage.getItem('recommendation-input'));
  expect(JSON.parse(raw!).facts.some((row: unknown[]) => row[1] === 1 && row[2] === 0)).toBe(true);
  expect(raw).not.toContain('private-detail');
  await page.reload();
  await expect(page.locator('.home-advice-card')).toContainText('Эту тему стоит повторить после неудачных попыток');
  expect(await page.evaluate(() => sessionStorage.getItem('recommendation-count'))).toBe('1');
  await page.goto('/#/learn');
  await expect(page.getByRole('region', { name: 'Языки по направлениям' })).toBeVisible();
  await page.goto('/#/');
  await expect(page.locator('.home-advice-card')).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem('recommendation-count'))).toBe('1');
  await page.evaluate(async () => {
    const { loadProfile, saveProfile } = await import('/src/storage/database.ts');
    const profile = (await loadProfile())!;
    profile.settings.nativeLessonCompletedAt = new Date().toISOString();
    await saveProfile(profile);
  });
  await page.reload();
  await expect(page.getByText('Подбираем рекомендацию…')).toBeVisible();
  await expect(page.locator('.home-advice-card')).toHaveCount(0);
  await expect(page.locator('.home-advice-card')).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem('recommendation-count'))).toBe('2');
});

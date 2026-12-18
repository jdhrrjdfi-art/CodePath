import { expect, test } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';
import { tenLessonCurriculum, learningRequest } from './dynamic-fixtures.mjs';

test('sidebar countdown ticks locally, resynchronizes at zero, and settings do not generate recommendations', async ({ page }) => {
  let statusCalls = 0;
  let recommendationCalls = 0;
  let resetAt = Date.now() + 60 * 60_000;
  await page.route('**/api/tutor/status', route => {
    statusCalls++;
    const serverNow = Date.now();
    if (serverNow >= resetAt) resetAt = serverNow + 60 * 60_000;
    return route.fulfill({ json: {
      available: true, configured: true, providerKind: 'cloud', engine: 'cloudflare', model: '@cf/qwen/qwen3.8-27b',
      state: 'configured', session: 'synthetic-budget-session', budgetApplies: true, serverNow,
      hourly: { used: 1_000, limit: 60_000, resetAt },
    } });
  });
  await page.route('**/api/tutor', route => {
    recommendationCalls++;
    return route.fulfill({ json: { source: 'external-model', providerKind: 'cloud', advice: [] } });
  });
  await seedSyntheticProfile(page);
  await page.evaluate(async () => {
    const { loadProfile, saveProfile } = await import('/src/storage/database.ts');
    const profile = (await loadProfile())!;
    profile.aiSetup = { mode: 'api', modelId: 'qwen3-4b-q4km', api: { provider: 'cloudflare', model: '@cf/qwen/qwen3.8-27b', apiBase: '', accountId: '' } };
    profile.aiConsent = { enabled: true, at: new Date().toISOString() };
    await saveProfile(profile);
  });
  resetAt = Date.now() + 5_000;
  await page.reload();
  const countdown = page.locator('.sidebar-limit-reset span').nth(1);
  await expect(countdown).toHaveText(/^\d{2}:\d{2}$/);
  const initial = await countdown.textContent();
  const syncedBeforeTick = statusCalls;
  await expect.poll(() => countdown.textContent()).not.toBe(initial);
  expect(statusCalls).toBe(syncedBeforeTick);
  await expect.poll(() => statusCalls, { timeout: 9_000 }).toBe(syncedBeforeTick + 1);
  await expect(countdown).toHaveText(/^(59|60):\d{2}$/);
  await page.goto('/#/settings');
  await expect(page.getByRole('heading', { name: 'Настройки ИИ', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Рекомендации ИИ', exact: true })).toHaveCount(0);
  await page.waitForTimeout(700);
  expect(recommendationCalls).toBe(0);
});

test('home recommendations load without spending quota and explicit refresh requests fresh recommendations', async ({ page }) => {
  let recommendationCalls = 0;
  await page.route('**/api/tutor/status', route => route.fulfill({ json: {
    available: true, session: 'synthetic-home-session', providerKind: 'local', engine: 'embedded', state: 'model-visible',
  } }));
  await page.route('**/api/tutor', route => {
    const body = route.request().postDataJSON();
    expect(body.intent).toBe('home-advice');
    recommendationCalls++;
    return route.fulfill({ json: {
      source: 'external-model', providerKind: 'local',
      advice: body.adviceRequest.candidates.slice(0, 3).map((candidate: { id: string }) => ({ id: candidate.id, reason: 'synthetic recommendation' })),
    } });
  });
  await seedSyntheticProfile(page);
  await page.evaluate(async ({ tenLessonCurriculum, learningRequest }) => {
    const { loadProfile, saveProfile } = await import('/src/storage/database.ts');
    const { applyDynamic } = await import('/src/learning/dynamic.ts');
    let profile = (await loadProfile())!;
    profile.aiSetup = { mode: 'local', modelId: 'qwen3-4b-q4km' };
    profile.aiConsent = { enabled: true, at: new Date().toISOString() };
    profile.learningPreferences!.interests = [
      { kind: 'language', languageId: 'python' },
      { kind: 'language', languageId: 'javascript' },
      { kind: 'language', languageId: 'rust' },
    ];
    const at = '2026-11-06T00:00:00Z';
    for (const [id, subject] of [
      ['python-home', { kind: 'language', key: 'python', title: 'Python' }],
      ['topic-home', { kind: 'topic', key: 'computer-science', title: 'Основы информатики' }],
    ] as const) {
      profile = applyDynamic(profile, { kind: 'propose', program: { id, createdAt: at, providerKind: 'local', request: { ...learningRequest, subject }, proposal: tenLessonCurriculum, materials: {}, progress: {} } }, at, 'propose-' + id);
      profile = applyDynamic(profile, { kind: 'accept', programId: id, curriculum: tenLessonCurriculum }, at, 'accept-' + id);
      profile.dynamicLearning!.programs[id].guide = { version: 1, enabled: false, currentNodeId: 'rectangle-area', requested: [], decisions: [] };
    }
    await saveProfile(profile);
  }, { tenLessonCurriculum, learningRequest });
  await page.goto('/#/');
  await page.reload();
  await expect(page.locator('.home-advice-card')).toHaveCount(1);
  expect(recommendationCalls).toBe(0);
  await expect.poll(() => recommendationCalls).toBe(0);
  await page.getByRole('button', { name: 'Обновить рекомендации' }).click();
  await expect.poll(() => recommendationCalls).toBe(1);
  const cards = page.locator('.home-advice-card');
  await expect(cards).toHaveCount(2);
  const groups = await cards.evaluateAll(nodes => nodes.map(node => node.getAttribute('data-advice-group')));
  expect(new Set(groups).size).toBe(groups.length);
});

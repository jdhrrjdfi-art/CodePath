import { expect, test } from '@playwright/test';
import type { PortableState } from '../src/accounts/portable-state.js';
import type { Profile } from '../src/domain/types';
import { readRecords, seedSyntheticProfile } from './controls-helpers';
import { activityMaterial, learningRequest, tenLessonCurriculum } from './dynamic-fixtures.mjs';

test.use({ locale: 'ru-RU', serviceWorkers: 'block', reducedMotion: 'reduce' });
const accountId = 'synthetic-restore-account';
const at = '2026-12-17T16:00:00.000Z';
const code = 'def solve(width, height):\n    return width * height  # private-device-fixture';
const progress = { version: 1, completed: {}, attempts: [], lessonLearning: {}, lessonPractice: {} };
const attempt = (state: Pick<Profile, 'dynamicLearning'>) =>
  state.dynamicLearning?.programs['fixture-course']?.progress['rectangle-area']?.activities?.entries['repair-area']?.attempts[0];

for (const mode of ['pending', 'legacy'] as const) {
  test('account bootstrap preserves local code without syncing it: ' + mode, async ({ page, context, baseURL }) => {
    const origin = new URL(baseURL!).origin;
    let cloud: PortableState | undefined, signedIn = false;
    const uploaded: PortableState[] = [];
    await context.route('**/*', route => {
      const request = route.request(), url = new URL(request.url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === '/api/accounts/config') return route.fulfill({ json: { configured: true, emailConfigured: true } });
      if (url.pathname === '/api/accounts/me') {
        const user = signedIn ? { id: accountId, username: 'Synthetic learner', admin: false, provider: 'email' } : null;
        return route.fulfill({ json: { user, csrf: user ? 'synthetic-csrf' : null } });
      }
      if (url.pathname === '/api/accounts/progress') {
        const body = request.postDataJSON();
        if (body.action === 'merge' && body.state) { uploaded.push(body.state); cloud = body.state; }
        return route.fulfill({ json: { progress, state: cloud, stateRevision: 8 } });
      }
      if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { ok: true, configured: false, available: false } });
      return request.method() === 'GET' ? route.continue() : route.abort();
    });
    await seedSyntheticProfile(page);
    cloud = await page.evaluate(async ({ accountId, at, code, mode, plan, request, content }) => {
      const { loadProfile } = await import('/src/storage/database.ts');
      const { applyDynamic } = await import('/src/learning/dynamic.ts');
      const { portableState } = await import('/src/accounts/portable-state.js');
      const { formulaCases } = await import('/src/content/dynamic-contract.mjs');
      let cache = (await loadProfile())!;
      const programId = 'fixture-course', nodeId = 'rectangle-area';
      cache = applyDynamic(cache, { kind: 'propose', program: { id: programId, createdAt: at, providerKind: 'local', request, proposal: plan, materials: {}, progress: {} } }, at, programId);
      cache = applyDynamic(cache, { kind: 'accept', programId, curriculum: plan }, at, programId);
      cache = applyDynamic(cache, { kind: 'material', programId, nodeId, material: {
        id: 'fixture-material', createdAt: at, providerKind: 'local', content,
        validation: { version: 1, at, referencePassed: true, negativeRejected: true, activitySetVersion: 1 },
      } }, at, 'fixture-material');
      const check = { passed: true, error: null, rows: formulaCases(content.practice).map(row => ({ ...row, actual: row.expected, passed: true })) };
      cache = applyDynamic(cache, { kind: 'activity-attempt', programId, nodeId, activityId: 'repair-area', code, check }, at, 'fixture-private-attempt');
      const synced = portableState(cache);
      cache.settings = { ...cache.settings, cloudSyncAccountId: accountId, cloudStateRevision: 7 };
      if (mode === 'pending') {
        Object.assign(cache.settings, { wordWrap: true, localMutationVersion: 2, lastSyncedMutationVersion: 1, lastSyncedSnapshot: JSON.stringify(synced) });
      } else {
        delete cache.settings.localMutationVersion;
        delete cache.settings.lastSyncedMutationVersion;
        delete cache.settings.lastSyncedSnapshot;
      }
      await new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('codepath-ai');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result, tx = db.transaction('profile', 'readwrite');
          tx.objectStore('profile').put(cache, 'scope:account:' + accountId);
          tx.oncomplete = () => { db.close(); resolve(); };
          tx.onerror = () => { db.close(); reject(tx.error); };
        };
      });
      return { ...synced, settings: { ...synced.settings, fontSize: 20 } };
    }, { accountId, at, code, mode, plan: tenLessonCurriculum, request: learningRequest, content: activityMaterial() });
    expect(attempt(cloud!)?.code).toBe('');
    signedIn = true;
    await page.reload();

    const cachedLocal = async () => (await readRecords(page)).profile.local as Profile;
    await expect.poll(async () => (await cachedLocal()).settings.cloudSyncAccountId).toBe(accountId);
    expect(attempt(await cachedLocal())).toMatchObject({ id: 'fixture-private-attempt', code });
    await expect.poll(() => uploaded.length).toBeGreaterThan(0);
    expect((await cachedLocal()).settings.fontSize).toBe(20);
    if (mode === 'pending') expect((await cachedLocal()).settings.wordWrap).toBe(true);
    expect(uploaded.some(state => attempt(state)?.id === 'fixture-private-attempt')).toBe(true);
    expect(JSON.stringify(uploaded)).not.toContain('private-device-fixture');
    await page.reload();
    expect(attempt(await cachedLocal())).toMatchObject({ id: 'fixture-private-attempt', code });
  });
}
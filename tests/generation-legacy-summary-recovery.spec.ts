import { expect, test } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';
import { curriculum, learningRequest } from './dynamic-fixtures.mjs';

test.use({ locale: 'ru-RU', reducedMotion: 'reduce', serviceWorkers: 'block', video: 'off', trace: 'off' });
const owner = '10000000-0000-0000-0000-000000000001';
const oldId = '10000000-0000-0000-0000-000000000002';
const healthyId = '10000000-0000-0000-0000-000000000003';
const healthyServerId = '10000000-0000-0000-0000-000000000004';
const fixturePage = '/fixture-generation-storage.html';

test('old duplicate-kind rejection does not block reconnecting an unrelated local job', async ({ page, context, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const jobCalls: { method: string; id: string; owner?: string; session?: string }[] = [];
  const unexpected: string[] = [];
  await context.route('**/*', route => {
    const req = route.request(), url = new URL(req.url()), method = req.method();
    if (url.origin !== origin) { unexpected.push(method + ' ' + url.pathname); return route.abort(); }
    if (url.pathname === fixturePage) return route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Synthetic storage fixture</title>' });
    if (url.pathname.startsWith('/api/accounts/') && method === 'GET') return route.fulfill({ json: { configured: false, user: null, csrf: null } });
    if (url.pathname === '/api/feedback/config' && method === 'GET') return route.fulfill({ json: { configured: false, enabled: false } });
    if (url.pathname === '/api/tutor/status' && method === 'GET') return route.fulfill({ json: { configured: true, available: true, state: 'configured', providerKind: 'local', session: 'fixture-session' } });
    if (url.pathname.startsWith('/api/tutor/jobs/')) {
      const id = url.pathname.split('/').at(-1)!;
      const headers = req.headers();
      jobCalls.push({ method, id, owner: headers['x-codepath-job-owner'], session: headers['x-codepath-session'] });
      if (method === 'POST' && id === oldId) {
        const rows = req.postDataJSON().studyFacts?.topics[0]?.activityKinds;
        expect(rows?.map((row: { kind: string }) => row.kind)).toEqual(['single-choice', 'single-choice']);
        return route.fulfill({ status: 400, json: { error: 'Недопустимая сводка обучения' } });
      }
      if (method === 'GET' && id === healthyServerId) return route.fulfill({ json: {
        id, state: 'generated', result: { source: 'external-model', providerKind: 'local', content: curriculum },
      } });
    }
    if (url.pathname.startsWith('/api/') || method !== 'GET') { unexpected.push(method + ' ' + url.pathname); return route.abort(); }
    return route.continue();
  });

  await seedSyntheticProfile(page);
  // Leave the app stopped while creating the exact on-disk state its old
  // job admission sequence could write before and after a strict API 400.
  await page.goto(fixturePage);
  const seed = await page.evaluate(async ({ owner, oldId, healthyId, healthyServerId, curriculum, learningRequest }) => {
    const { loadProfile, saveProfile, loadSourceDraft } = await import('/src/storage/database.ts');
    const { writeGenerationRegistry } = await import('/src/ai/generation-jobs.ts');
    const { admitGenerationJob } = await import('/src/state/generation-context.tsx');
    const profile = (await loadProfile())!;
    profile.aiSetup = { mode: 'local', modelId: 'qwen3-4b-q4km' };
    await saveProfile(profile);
    const createdAt = Date.now();
    const nodeId = 'rectangle-area';
    const legacy = {
      id: oldId, serverId: oldId, session: 'legacy-fixture-session', createdAt, phase: 'waiting-model' as const,
      target: { kind: 'guidance' as const, programId: 'legacy-finished-course', nodeId, automatic: true },
      input: { intent: 'curriculum-next' as const, request: learningRequest, curriculum, nodeId, revisionNote: '',
        guidance: { completedNodeIds: [nodeId], reinforcedNodeIds: [] },
        studyFacts: { version: 1 as const, topics: [{ nodeId, title: 'Площадь', attempts: 0, passed: 0,
          independent: 0, assisted: 0, quizMistakes: 1, errors: [], taskAttempts: 3, activityKinds: [
            { kind: 'single-choice' as const, attempts: 2, passed: 1, assistedAttempts: 0 },
            { kind: 'single-choice' as const, attempts: 1, passed: 1, assistedAttempts: 1 },
          ],
        }] },
      },
    };
    const healthy = { id: healthyId, serverId: healthyServerId, session: 'unrelated-fixture-session', createdAt, phase: 'generating' as const,
      target: { kind: 'plan' as const }, input: { intent: 'curriculum-plan' as const, request: learningRequest, curriculum: null, nodeId: null, revisionNote: '' },
    };
    await writeGenerationRegistry({ version: 1, owner, jobs: [legacy, healthy] });
    const rejected = await admitGenerationJob(legacy, owner);
    await writeGenerationRegistry({ version: 1, owner, jobs: [rejected, healthy] });
    const raw = (await loadSourceDraft('generation', 'jobs-v1'))!.source;
    return { raw: JSON.parse(raw), rejected };
  }, { owner, oldId, healthyId, healthyServerId, curriculum, learningRequest });
  expect(seed.rejected.phase).toBe('failed');
  expect(seed.raw.jobs[0].input.studyFacts.topics[0].activityKinds).toHaveLength(2);
  expect(jobCalls).toEqual([{ method: 'POST', id: oldId, owner, session: 'legacy-fixture-session' }]);

  await page.goto('/#/progress');
  await page.reload();
  await expect.poll(() => page.evaluate(async healthyId => {
    const { loadProfile } = await import('/src/storage/database.ts');
    return Boolean((await loadProfile())?.dynamicLearning?.programs[healthyId]);
  }, healthyId), { timeout: 8000, message: 'Unrelated accepted model answer should resume by its original server ID' }).toBe(true);
  await expect.poll(() => page.evaluate(async healthyId => {
    const { readGenerationRegistry } = await import('/src/ai/generation-jobs.ts');
    return (await readGenerationRegistry()).jobs.find(job => job.id === healthyId)?.phase;
  }, healthyId)).toBe('done');

  const after = await page.evaluate(async () => {
    const { loadProfile } = await import('/src/storage/database.ts');
    const { readGenerationRegistry } = await import('/src/ai/generation-jobs.ts');
    const profile = (await loadProfile())!;
    return { profileConsent: profile.aiConsent, setup: profile.aiSetup, account: profile.settings.cloudSyncAccountId,
      value: await readGenerationRegistry() };
  });
  const repaired = structuredClone(seed.rejected);
  repaired.input.studyFacts.topics[0].activityKinds = [{ kind: 'single-choice', attempts: 3, passed: 2, assistedAttempts: 1 }];
  expect(after.value).toEqual({ version: 1, owner, jobs: [repaired, { ...seed.raw.jobs[1], phase: 'done' }] });
  expect(after.profileConsent).toMatchObject({ enabled: true, at: '2026-10-19T00:00:00Z' });
  expect(after.setup).toEqual({ mode: 'local', modelId: 'qwen3-4b-q4km' });
  expect(after.account).toBeUndefined();
  expect(jobCalls.filter(call => call.method === 'POST')).toEqual([{ method: 'POST', id: oldId, owner, session: 'legacy-fixture-session' }]);
  expect(jobCalls.filter(call => call.method !== 'POST').length).toBeGreaterThan(0);
  expect(jobCalls.slice(1).every(call => call.method === 'GET' && call.id === healthyServerId && call.owner === owner && call.session === 'unrelated-fixture-session')).toBe(true);
  expect(unexpected).toEqual([]);
});

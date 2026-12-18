import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';
import { activityMaterial, curriculum, learningRequest } from './dynamic-fixtures.mjs';

test.use({ locale: 'ru-RU', serviceWorkers: 'block', reducedMotion: 'reduce', video: 'off', trace: 'off' });
const at = '2026-12-17T16:00:00.000Z';
const latest = '2026-12-17T16:05:00.000Z';
const code = 'def solve(width, height):\n    return width * height  # submitted fixture';
const draft = 'def solve(width, height):\n    return width * height  # unsent fixture draft';
const draftId = 'dynamic:local-course:rectangle-area:local-material:activity-v1:repair-area';

async function isolate(context: BrowserContext, baseURL: string) {
  const origin = new URL(baseURL).origin;
  const unexpected: string[] = [];
  await context.route('**/*', route => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin !== origin || request.method() !== 'GET') {
      unexpected.push(request.method() + ' ' + url.pathname);
      return route.abort();
    }
    if (url.pathname === '/api/tutor/status') return route.fulfill({ json: { configured: true, available: true, state: 'configured', providerKind: 'local', session: 'synthetic-tutor' } });
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { configured: false, user: null, csrf: null, available: false, session: null } });
    return route.continue();
  });
  return unexpected;
}

function upload(page: Page, file: string) {
  return page.getByLabel('Файл истории CodePath', { exact: true }).setInputFiles({
    name: 'codepath-progress.json',
    mimeType: 'application/json',
    buffer: Buffer.from(file),
  });
}

const read = (page: Page) => page.evaluate(async ({ draftId }) => {
  const { loadProfile, loadSourceDraft } = await import('/src/storage/database.ts');
  const profile = (await loadProfile())!;
  return {
    programIds: Object.keys(profile.dynamicLearning?.programs ?? {}).sort(),
    local: profile.dynamicLearning?.programs['local-course']?.progress['rectangle-area']?.activities,
    importedClassic: profile.completed['css-color'],
    theme: profile.settings.theme,
    account: profile.settings.cloudSyncAccountId,
    revision: profile.settings.cloudStateRevision,
    consent: profile.aiConsent,
    setup: profile.aiSetup,
    draft: (await loadSourceDraft('python', draftId))?.source,
  };
}, { draftId });

async function importAndReload(page: Page, file: string) {
  await expect(page.getByRole('button', { name: 'Импортировать', exact: true })).toBeEnabled();
  await Promise.all([page.waitForEvent('load'), upload(page, file)]);
  await expect(page.getByRole('heading', { name: 'Ваше пространство', exact: true })).toBeVisible();
}

test('an older exported history adds a course without rewinding the learner task or discarding private local code', async ({ page, context, baseURL }) => {
  const unexpected = await isolate(context, baseURL!);
  await seedSyntheticProfile(page, { theme: 'dark' });
  const file = await page.evaluate(async ({ at, latest, code, draft, draftId, curriculum, learningRequest, content }) => {
    const { loadProfile, saveProfile, saveSourceDraft } = await import('/src/storage/database.ts');
    const { exportedProfile } = await import('/src/storage/profile-transfer.ts');
    const { applyDynamic } = await import('/src/learning/dynamic.ts');
    const { formulaCases } = await import('/src/content/dynamic-contract.mjs');
    let local = (await loadProfile())!;
    function program(profile: typeof local, id: string, title: string) {
      const plan = { ...curriculum, title };
      profile = applyDynamic(profile, { kind: 'propose', program: { id, createdAt: at, providerKind: 'local', request: learningRequest, proposal: plan, progress: {}, materials: {} } }, at, id);
      return applyDynamic(profile, { kind: 'accept', programId: id, curriculum: plan }, at, id);
    }
    const programId = 'local-course', nodeId = 'rectangle-area';
    local = program(local, programId, 'Мой локальный курс');
    local = applyDynamic(local, { kind: 'material', programId, nodeId, material: {
      id: 'local-material', createdAt: at, providerKind: 'local', content,
      validation: { version: 1, at, referencePassed: true, negativeRejected: true, activitySetVersion: 1 },
    } }, at, 'local-material');
    local = applyDynamic(local, { kind: 'activity-answer', programId, nodeId, activityId: 'read-return', answers: [0] }, at, 'initial-answer');

    const backup = program(local, 'imported-course', 'Курс из файла');
    const exported = exportedProfile({ ...backup, completed: { ...backup.completed, 'css-color': at }, settings: { ...backup.settings, theme: 'light' } });
    const file = JSON.stringify({
      ...exported,
      settings: { ...exported.settings, cloudSyncAccountId: 'untrusted-fixture', cloudStateRevision: 99 },
      aiConsent: { enabled: false, at, automaticErrors: { enabled: true, at } },
      aiSetup: { mode: 'none', modelId: 'qwen3-0.6b-q8' },
    });

    local.aiConsent = { enabled: true, at, automaticErrors: { enabled: false, at } };
    local.aiSetup = { mode: 'local', modelId: 'qwen3-4b-q4km' };
    const check = { passed: true, error: null, rows: formulaCases(content.practice).map(row => ({ ...row, actual: row.expected, passed: true })) };
    local = applyDynamic(local, { kind: 'activity-attempt', programId, nodeId, activityId: 'repair-area', code, check }, latest, 'private-submission');
    await saveProfile(local);
    await saveSourceDraft('python', draftId, draft);
    return file;
  }, { at, latest, code, draft, draftId, curriculum, learningRequest, content: activityMaterial() });
  await page.reload();
  expect(await read(page)).toMatchObject({ theme: 'dark', programIds: ['local-course'], draft, local: { currentId: 'repair-area' } });

  await importAndReload(page, file);
  const merged = await read(page);
  expect(merged.programIds).toEqual(['imported-course', 'local-course']);
  expect(merged.draft).toBe(draft);
  expect(merged.theme).toBe('light');
  expect(merged.importedClassic).toBe(at);
  expect(merged.account).toBeUndefined();
  expect(merged.revision).toBeUndefined();
  expect(merged.consent).toEqual({ enabled: true, at, automaticErrors: { enabled: false, at } });
  expect(merged.setup).toEqual({ mode: 'local', modelId: 'qwen3-4b-q4km' });
  expect(merged.local?.currentId).toBe('repair-area');
  expect(merged.local?.entries['read-return'].attempts).toHaveLength(1);
  expect(merged.local?.entries['repair-area'].attempts).toEqual([expect.objectContaining({ id: 'private-submission', code, passed: true })]);

  // Older versions had no dynamicLearning field at all.
  const legacy = JSON.parse(file);
  delete legacy.dynamicLearning;
  await importAndReload(page, JSON.stringify(legacy));
  expect(await read(page)).toEqual(merged);

  await page.goto('/#/studio/local-course/rectangle-area/practice');
  await expect(page.getByRole('heading', { name: 'Исправь вычисление', exact: true })).toBeVisible();
  await expect(page.locator('.monaco-editor .view-lines')).toContainText('# unsent fixture draft');
  expect(unexpected).toEqual([]);
});

test('when individually valid histories exceed the combined course limit import is atomic', async ({ page, context, baseURL }) => {
  const unexpected = await isolate(context, baseURL!);
  await seedSyntheticProfile(page, { theme: 'dark' });
  const { file, localIds } = await page.evaluate(async ({ at, curriculum, learningRequest }) => {
    const { createProfile, loadProfile, saveProfile } = await import('/src/storage/database.ts');
    const { exportedProfile } = await import('/src/storage/profile-transfer.ts');
    const { applyDynamic } = await import('/src/learning/dynamic.ts');
    function courses(profile: ReturnType<typeof createProfile>, prefix: string) {
      for (let i = 0; i < 16; i++) {
        const id = prefix + i;
        profile = applyDynamic(profile, { kind: 'propose', program: { id, createdAt: at, providerKind: 'local', request: learningRequest, proposal: curriculum, progress: {}, materials: {} } }, at, id);
      }
      return profile;
    }
    const local = courses((await loadProfile())!, 'local-');
    const backup = courses({ ...createProfile(), settings: { ...local.settings, theme: 'light' } }, 'backup-');
    await saveProfile(local);
    return { file: JSON.stringify(exportedProfile(backup)), localIds: Object.keys(local.dynamicLearning!.programs).sort() };
  }, { at, curriculum, learningRequest });
  await page.reload();
  await expect(page.getByRole('button', { name: 'Импортировать', exact: true })).toBeEnabled();
  await upload(page, file);
  await expect(page.getByRole('alert').filter({ hasText: 'Достигнут лимит истории обучения' })).toBeVisible({ timeout: 5000 });
  expect(await read(page)).toMatchObject({ programIds: localIds, theme: 'dark' });
  await page.reload();
  expect(await read(page)).toMatchObject({ programIds: localIds, theme: 'dark' });
  expect(unexpected).toEqual([]);
});

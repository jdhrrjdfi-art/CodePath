import { expect, test } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';
import { activityMaterial, curriculum, learningRequest } from './dynamic-fixtures.mjs';

test.use({ locale: 'ru-RU', reducedMotion: 'reduce', serviceWorkers: 'block', video: 'off', trace: 'off' });
const programId = 'review-save-fixture';
const nodeId = 'rectangle-area';
const activityId = 'write-area';
const materialId = 'fixture-material';
const source = 'console.log(42); // synthetic submitted source';
const laterDraft = 'console.log(43); // edited while the result was pending';
const practice = '#/studio/' + programId + '/' + nodeId + '/practice';

test('final reviewed exercise becomes complete only after storage commits and retries saving without a second review', async ({ page, context, baseURL }) => {
  let available = true, modelReviews = 0;
  const origin = new URL(baseURL!).origin;
  const unexpected: string[] = [];
  await context.route('**/*', route => {
    const req = route.request(), url = new URL(req.url()), method = req.method();
    if (url.origin !== origin) { unexpected.push(method + ' ' + url.pathname); return route.abort(); }
    if (url.pathname === '/api/tutor/status' && method === 'GET') return route.fulfill({ json: {
      available, configured: available, providerKind: 'local', session: available ? 'synthetic-tutor' : null,
      state: available ? 'configured' : 'server-unavailable',
    } });
    if (url.pathname === '/api/tutor' && method === 'POST') {
      modelReviews++;
      expect(req.postDataJSON()).toMatchObject({ intent: 'activity-review', review: { code: source } });
      return route.fulfill({ json: { source: 'external-model', providerKind: 'local',
        review: { passed: true, feedback: 'Синтетический ответ подходит.' },
      } });
    }
    if (url.pathname.startsWith('/api/') && method === 'GET') return route.fulfill({ json: { configured: false, enabled: false, user: null, csrf: null } });
    if (method !== 'GET') { unexpected.push(method + ' ' + url.pathname); return route.abort(); }
    return route.continue();
  });

  await seedSyntheticProfile(page);
  const content = activityMaterial();
  content.activitySet.items = content.activitySet.items.filter(item => item.kind !== 'remove-line');
  await page.evaluate(async ({ at, programId, nodeId, activityId, materialId, source, curriculum, learningRequest, content }) => {
    const { loadProfile, saveProfile, saveSourceDraft } = await import('/src/storage/database.ts');
    const { applyDynamic } = await import('/src/learning/dynamic.ts');
    let profile = (await loadProfile())!;
    const request = { ...learningRequest, subject: { kind: 'language' as const, key: 'javascript', title: 'JavaScript' } };
    const launch = (action: Parameters<typeof applyDynamic>[1]) => { profile = applyDynamic(profile, action, at, crypto.randomUUID()); };
    launch({ kind: 'propose', program: { id: programId, createdAt: at, providerKind: 'local', request, proposal: curriculum, progress: {}, materials: {} } });
    launch({ kind: 'accept', programId, curriculum });
    launch({ kind: 'material', programId, nodeId, material: { id: materialId, createdAt: at, providerKind: 'local',
      content: { ...content, practice: { kind: 'model-review-v1', language: 'JavaScript' } },
    } });
    for (const item of content.activitySet.items) {
      if (item.id === activityId) continue;
      if (item.kind === 'repair-code') launch({ kind: 'activity-attempt', programId, nodeId, activityId: item.id,
        code: 'console.log(42);', check: { assessment: 'model', feedback: 'Сохранённая проверка фикстуры.', passed: true, error: null, rows: [] },
      });
      else launch({ kind: 'activity-answer', programId, nodeId, activityId: item.id, answers: item.answers });
    }
    launch({ kind: 'activity-select', programId, nodeId, activityId });
    // This legacy/manual course already has review consent. Leave model setup
    // unspecified so unrelated automatic guidance does not run in this fixture.
    await saveProfile(profile);
    await saveSourceDraft('dynamic', ['review', programId, nodeId, materialId, activityId].join(':'), source);
  }, { at: '2026-12-17T20:00:00.000Z', programId, nodeId, activityId, materialId, source, curriculum, learningRequest, content });
  await page.addInitScript(({ programId, nodeId }) => {
    const put = IDBObjectStore.prototype.put, get = IDBObjectStore.prototype.get;
    const gate = { state: 'unarmed', entered: false };
    Object.defineProperty(window, 'codePathFixtureVerdictGate', { value: gate });
    IDBObjectStore.prototype.put = function (value, key) {
      const request = put.call(this, value, key);
      if (this.name === 'profile' && key === 'local' && gate.state === 'hold' && !gate.entered &&
        value?.dynamicLearning?.programs[programId]?.progress[nodeId]?.activities?.completedAt) {
        gate.entered = true;
        // Hold the actual IndexedDB transaction open across browser/React turns.
        const keepOpen = () => {
          if (gate.state === 'abort') this.transaction.abort();
          else if (gate.state !== 'commit') get.call(this, key).onsuccess = keepOpen;
        };
        get.call(this, key).onsuccess = keepOpen;
      }
      return request;
    };
  }, { programId, nodeId });

  await page.goto('/' + practice);
  await page.reload();
  const panel = page.getByRole('region', { name: 'Задания персональной темы', exact: true });
  const completed = panel.getByText('Выполнено 5 из 5', { exact: true });
  const incomplete = panel.getByText('Выполнено 4 из 5', { exact: true });
  const exit = panel.getByRole('link', { name: 'Вернуться к программе', exact: true });
  const check = panel.getByRole('button', { name: 'Проверить', exact: true });
  const gate = () => page.evaluate(() => (window as Window & { codePathFixtureVerdictGate: { entered: boolean } }).codePathFixtureVerdictGate.entered);
  await expect(incomplete).toBeVisible();
  await expect(check).toBeEnabled();
  await page.evaluate(() => { (window as Window & { codePathFixtureVerdictGate: { state: string } }).codePathFixtureVerdictGate.state = 'hold'; });
  await check.click();
  await expect.poll(gate).toBe(true);
  await expect(completed).toHaveCount(0, { timeout: 2000 });
  await expect(exit).toHaveCount(0);
  expect(modelReviews).toBe(1);

  await page.evaluate(() => { (window as Window & { codePathFixtureVerdictGate: { state: string } }).codePathFixtureVerdictGate.state = 'abort'; });
  await expect(panel.getByText(/Результат проверки не сохранён/)).toBeVisible();
  await expect(incomplete).toBeVisible();
  await expect(panel.locator('.monaco-editor .view-lines')).toContainText('// synthetic submitted source');
  const editor = panel.getByRole('textbox', { name: /Редактор javascript/i });
  await editor.focus();
  await editor.press('ControlOrMeta+A');
  await editor.evaluate((element, text) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', text);
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
  }, laterDraft);
  await expect(panel.locator('.monaco-editor .view-lines')).toContainText('// edited while the result was pending');
  await expect(panel.getByText('Сохраняем…', { exact: true })).toHaveCount(0);
  await panel.getByRole('button', { name: 'Повторить сохранение', exact: true }).click();
  await expect(completed).toBeVisible();
  await expect(exit).toBeVisible();
  expect(modelReviews).toBe(1);

  available = false;
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Подключи ИИ, чтобы начать занятие', exact: true })).toBeVisible();
  available = true;
  await page.getByRole('button', { name: 'Проверить снова', exact: true }).click();
  await expect(completed).toBeVisible();
  await expect(exit).toBeVisible();
  await expect(panel.locator('.monaco-editor .view-lines')).toContainText('// edited while the result was pending');
  await expect(panel.getByText(/Синтетический ответ подходит/)).toHaveCount(0);
  const saved = await page.evaluate(async ({ programId, nodeId, activityId }) => {
    const { loadProfile } = await import('/src/storage/database.ts');
    const progress = (await loadProfile())?.dynamicLearning?.programs[programId]?.progress[nodeId]?.activities;
    return { completedAt: progress?.completedAt, attempts: progress?.entries[activityId]?.attempts };
  }, { programId, nodeId, activityId });
  expect(saved.completedAt).toBeTruthy();
  expect(saved.attempts).toEqual([expect.objectContaining({ passed: true, code: source })]);
  expect(modelReviews).toBe(1);
  expect(unexpected).toEqual([]);
});

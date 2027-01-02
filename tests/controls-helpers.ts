import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { createProfile } from '../src/storage/database';

export async function seedSyntheticProfile(page: Page, overrides: { theme?: 'dark' | 'light' | 'system'; interfaceLanguage?: 'ru' | 'en' } = {}) {
  // Boot the real IndexedDB schema first, then install a synthetic profile.
  // Opening Settings on a brand-new context correctly routes to onboarding.
  await page.goto('/');
  await expect(page.locator('#root')).toBeVisible();
  const at = '2026-10-19T00:00:00Z';
  const profile = createProfile();
  profile.languageLearning = { python: { version: 1, path: { skillIds: ["python.print"], currentSkillId: "python.print" }, goal: { kind: "projects", description: "Synthetic goal" }, activityGoals: [{ period: "day", target: 2, enabled: true }] } };
  profile.aiConsent = { enabled: true, at };
  profile.selectedCourseId = 'web-workshop';
  profile.learningPreferences = { version: 1, interests: [{ kind: 'language', languageId: 'python' }], dailyGoal: { kind: 'preset', id: 'ten-fifteen' }, onboarding: { status: 'completed', at } };
  profile.settings = { theme: overrides.theme ?? 'light', interfaceLanguage: overrides.interfaceLanguage ?? 'ru', fontSize: 18, wordWrap: false };
  profile.completed = { 'hello-web': at, 'python-first-program': at };
  profile.attempts = [{ lessonId: 'hello-web', at, passed: true, failedTests: [] }];
  profile.lessonLearning = { 'python-first-program': { contentVersion: 1, phase: 'understanding', completedStepIds: ['what-is-python', 'execution', 'print', 'try-it'], currentStepId: 'try-it', understandingPassedAt: at, editorGuide: { status: 'completed', at } } };
  profile.lessonPractice = { 'python-first-program': { schemaVersion: 1, versions: { '2': { version: 2, currentExerciseId: 'change-greeting', exercises: { 'change-greeting': { help: { hintLevel: 3, solutionViewedAt: at } } } } } } };
  await page.evaluate(async (profile) => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('codepath-ai');
    request.onsuccess = () => {
      const db = request.result;
      const transaction = db.transaction(['profile', 'drafts'], 'readwrite');
      transaction.objectStore('profile').put(profile, 'local');
      transaction.objectStore('profile').put({ fixture: true }, 'other-user-record');
      const drafts = transaction.objectStore('drafts');
      for (const key of ['source:python:playground', 'source:cpp:playground', 'source:python:python-first-program', 'source:python:python-first-program:exercise-v2:change-greeting', 'source:python:python-first-program:reinforcement-v1:change-greeting']) drafts.put({ version: 1, languageId: key.includes('cpp') ? 'cpp' : 'python', source: 'synthetic fixture code' }, key);
      drafts.put({ html: '<h1>Synthetic web draft</h1>', css: '', javascript: '' }, 'playground');
      transaction.oncomplete = () => { db.close(); resolve(); };
      transaction.onerror = () => { db.close(); reject(transaction.error); };
    };
    request.onerror = () => reject(request.error);
  }), profile);
  await page.goto('/index.html#/settings');
  await expect(page.getByRole('heading', { name: overrides.interfaceLanguage==='en'?'Your workspace':'Ваше пространство', exact: true })).toBeVisible();
  return profile;
}

export async function readRecords(page: Page) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try { return await page.evaluate(async () => new Promise<{ version: number; profile: Record<string, unknown>; drafts: Record<string, unknown> }>((resolve, reject) => {
    const request = indexedDB.open('codepath-ai');
    request.onsuccess = () => {
      const db = request.result;
      const transaction = db.transaction(['profile', 'drafts'], 'readonly');
      const result = { version: db.version, profile: {} as Record<string, unknown>, drafts: {} as Record<string, unknown> };
      const draftEntries: [IDBValidKey, unknown][] = [];
      for (const store of ['profile', 'drafts'] as const) {
        const cursor = transaction.objectStore(store).openCursor();
        cursor.onsuccess = () => { if (cursor.result) { if(store==='drafts')draftEntries.push([cursor.result.key,cursor.result.value]);else result.profile[String(cursor.result.key)]=cursor.result.value; cursor.result.continue(); } };
      }
      transaction.oncomplete = () => {
        const accountId=(result.profile.local as {settings?:{cloudSyncAccountId?:string}}|undefined)?.settings?.cloudSyncAccountId;
        const scope=accountId?'account:'+accountId:'guest';
        const legacyOwner=result.profile['meta:draft-legacy-scope']??scope;
        for(const [key,value]of draftEntries)if(typeof key==='string'&&legacyOwner===scope)result.drafts[key]=value;
        for(const [key,value]of draftEntries)if(Array.isArray(key)&&key[0]==='scope'&&key[1]===scope)result.drafts[String(key[2])]=value;
        db.close(); resolve(result);
      };
      transaction.onerror = () => { db.close(); reject(transaction.error); };
    };
    request.onerror = () => reject(request.error);
    })); }
    catch (reason) {
      if (attempt > 0 || !String(reason).includes('Execution context was destroyed')) throw reason;
      await page.waitForLoadState('load');
    }
  }
  throw new Error('IndexedDB read could not stabilize after navigation');
}

export async function writePython(page: Page, source: string) {
  const editor = page.getByRole('region', { name: 'Редактор кода' }).getByRole('textbox', { name: 'Редактор python', exact: true });
  await expect(editor.first()).toBeVisible();
  // The visible Monaco lines are the actual pointer surface; the accessible
  // edit context sits beneath that layer and is intentionally not click-through.
  await page.locator('.monaco-editor .view-lines').first().click();
  await page.keyboard.press('Control+A');
  await editor.first().evaluate((element, text) => {
    const clipboardData = new DataTransfer(); clipboardData.setData('text/plain', text);
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
  }, source);
  await expect(page.locator('.monaco-editor .view-line')).toHaveText(source.split(/\r?\n/));
}

export async function firstPythonPractice(page: Page) {
  await page.goto('/#/learn/python-first-program/theory');
  for (let step = 0; step < 3; step++) await page.getByRole('button', { name: 'Далее', exact: true }).click();
  await page.getByRole('button', { name: 'Проверить понимание', exact: true }).click();
  await page.getByRole('radio', { name: 'Привет! в первой строке, 5 во второй', exact: true }).check();
  await page.getByRole('button', { name: 'Ответить', exact: true }).click();
  await page.getByRole('button', { name: 'Перейти к практике', exact: true }).click();
  await page.getByRole('button', { name: 'Пропустить', exact: true }).click();
}

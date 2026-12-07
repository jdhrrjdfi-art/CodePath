import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { createProfile } from '../src/storage/database';

export async function seedSyntheticProfile(page: Page) {
  await page.goto('/#/settings');
  await expect(page.getByRole('heading', { name: 'Ваше пространство', exact: true })).toBeVisible();
  const at = '2026-10-19T00:00:00Z';
  const profile = createProfile();
  profile.languageLearning = { python: { version: 1, path: { skillIds: ["python.print"], currentSkillId: "python.print" }, goal: { kind: "projects", description: "Synthetic goal" }, activityGoals: [{ period: "day", target: 2, enabled: true }] } };
  profile.aiConsent = { enabled: true, at };
  profile.selectedCourseId = 'web-workshop';
  profile.learningPreferences = { version: 1, interests: [{ kind: 'language', languageId: 'python' }], dailyGoal: { kind: 'preset', id: 'ten-fifteen' }, onboarding: { status: 'completed', at } };
  profile.settings = { theme: 'light', fontSize: 18, wordWrap: false };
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
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Ваше пространство', exact: true })).toBeVisible();
  return profile;
}

export async function readRecords(page: Page) {
  return page.evaluate(async () => new Promise<{ version: number; profile: Record<string, unknown>; drafts: Record<string, unknown> }>((resolve, reject) => {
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
  }));
}

export async function writePython(page: Page, source: string) {
  const editor = page.getByRole('region', { name: 'Редактор кода' }).getByRole('textbox', { name: 'Редактор python', exact: true });
  await editor.click();
  await page.keyboard.press('Control+A');
  await page.keyboard.insertText(source);
  await expect(page.locator('.monaco-editor .view-lines')).toContainText(source);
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

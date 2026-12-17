import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';
import { executionLanguages } from '../src/content/execution-contract.mjs';

test.use({ locale: 'ru-RU', reducedMotion: 'reduce', serviceWorkers: 'block', video: 'off', trace: 'off' });
const cleanSource = 'console.log("original stored draft");';
const temporarySource = 'console.log("temporary work");';

async function isolate(context: BrowserContext, base: string) {
  const origin = new URL(base).origin;
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname.startsWith('/api/accounts/')) return route.fulfill({ json: url.pathname.endsWith('/config') ? { configured: false } : { user: null, csrf: null } });
    if (url.pathname === '/api/tutor/executions') return route.fulfill({ json: { session: 'fixture', languages: executionLanguages.map(item => ({ ...item, available: false })) } });
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { available: false, session: null } });
    return route.continue();
  });
}

async function saveSource(page: Page, language: string, source: string) {
  return page.evaluate(async ({ language, source }) => {
    const { saveSourceDraft } = await import('/src/storage/database.ts');
    await saveSourceDraft(language, 'playground', source);
  }, { language, source });
}
function readSource(page: Page, language: string) {
  return page.evaluate(async language => {
    const { loadSourceDraft } = await import('/src/storage/database.ts');
    return (await loadSourceDraft(language, 'playground'))?.source;
  }, language);
}
async function expectEditorSource(page: Page, source: string) {
  await expect.poll(async () => (await page.locator('.monaco-editor .view-lines').textContent())?.replace(/\s+/g, '')).toContain(source.replace(/\s+/g, ''));
}
async function pasteSource(page: Page, language: string, source: string) {
  const editor = page.getByRole('textbox', { name: 'Редактор ' + language, exact: true });
  await editor.focus();
  await editor.press('ControlOrMeta+A');
  await editor.evaluate((element, value) => {
    const payload = new DataTransfer();
    payload.setData('text/plain', value);
    element.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: payload }));
  }, source);
  await expectEditorSource(page, source);
}

test('an unread original draft is not overwritten by temporary editor changes', async ({ page, context, baseURL }) => {
  await isolate(context, baseURL!);
  await seedSyntheticProfile(page);
  await saveSource(page, 'javascript', cleanSource);
  await page.addInitScript(() => {
    const get = IDBObjectStore.prototype.get, put = IDBObjectStore.prototype.put;
    let puts = 0;
    Object.defineProperty(window, 'syntheticDraftPuts', { get: () => puts });
    const target = (key: IDBValidKey) => Array.isArray(key) && key.at(-1) === 'source:javascript:playground';
    IDBObjectStore.prototype.get = function (key) {
      const request = get.call(this, key);
      if (this.name === 'drafts' && target(key) && !sessionStorage.getItem('fixture-draft-read-allowed')) {
        queueMicrotask(() => this.transaction.abort());
      }
      return request;
    };
    IDBObjectStore.prototype.put = function (value, key) {
      if (this.name === 'drafts' && key && target(key)) puts++;
      return put.call(this, value, key);
    };
  });
  await page.goto('/#/playground/javascript');
  await expect(page.locator('.source-workspace .editor-status')).toContainText('Не удалось');
  await pasteSource(page, 'javascript', temporarySource);
  await expect(page.getByText('Сохраняем…', { exact: true })).toHaveCount(0);
  await page.evaluate(() => sessionStorage.setItem('fixture-draft-read-allowed', '1'));
  expect(await readSource(page, 'javascript')).toBe(cleanSource);
  expect(await page.evaluate(() => (window as Window & { syntheticDraftPuts: number }).syntheticDraftPuts)).toBe(0);
  await page.reload();
  await expectEditorSource(page, cleanSource);
});

test('rapid language and project switches keep edits in their own files after reload', async ({ page, context, baseURL }) => {
  await isolate(context, baseURL!);
  await seedSyntheticProfile(page);
  const js = 'console.log("JS draft");';
  const ts = 'console.log("TS draft");';
  await page.goto('/#/playground/javascript');
  await pasteSource(page, 'javascript', js);
  await page.goto('/#/playground/typescript');
  await pasteSource(page, 'typescript', ts);
  await page.goto('/#/playground/javascript');
  await page.reload();
  await expectEditorSource(page, js);
  expect(await readSource(page, 'javascript')).toBe(js);
  expect(await readSource(page, 'typescript')).toBe(ts);

  const projects = await page.evaluate(async () => {
    const { createProject } = await import('/src/learning/projects.ts');
    const { loadProjectLibrary, saveProjectLibrary } = await import('/src/storage/database.ts');
    const base = await loadProjectLibrary('guest');
    const projects = [createProject('Fixture Alpha', 'javascript'), createProject('Fixture Beta', 'javascript')];
    await saveProjectLibrary({ ...base, revision: base.revision + 1, projects }, base.revision, 'guest');
    return projects.map(({ id }) => id);
  });
  await page.goto('/#/playground/projects');
  const nav = page.getByRole('navigation', { name: 'Сохранённые проекты' });
  const alpha = 'console.log("Alpha edited");', beta = 'console.log("Beta edited");';
  await nav.getByRole('button', { name: 'Fixture Alpha', exact: true }).click();
  await pasteSource(page, 'javascript', alpha);
  await nav.getByRole('button', { name: 'Fixture Beta', exact: true }).click();
  await pasteSource(page, 'javascript', beta);
  await nav.getByRole('button', { name: 'Fixture Alpha', exact: true }).click();
  await expectEditorSource(page, alpha);
  await expect.poll(() => page.evaluate(async ids => {
    const { loadProjectLibrary } = await import('/src/storage/database.ts');
    const library = await loadProjectLibrary('guest');
    return ids.map(id => { const project = library.projects.find(item => item.id === id)!; return project.files[project.entry]; });
  }, projects)).toEqual([alpha, beta]);
  await page.reload();
  await nav.getByRole('button', { name: 'Fixture Beta', exact: true }).click();
  await expectEditorSource(page, beta);
});
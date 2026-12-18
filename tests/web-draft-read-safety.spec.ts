import { test, expect } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';

test.use({ userAgent: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36', serviceWorkers: 'block', trace: 'off', video: 'off' });

test('a failed read cannot replace any of the three saved web files with starter code', async ({ page, context, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 503, json: {} });
    return route.continue();
  });
  const original = { html: '<p>saved html</p>', css: 'p{color:red}', javascript: 'console.log("saved JS");' };
  await seedSyntheticProfile(page);
  await page.evaluate(async files => {
    const { saveDraft } = await import('/src/storage/database.ts');
    await saveDraft('playground', files);
  }, original);
  await page.addInitScript(() => {
    const get = IDBObjectStore.prototype.get;
    IDBObjectStore.prototype.get = function(key) {
      const request = get.call(this, key);
      if (this.name === 'drafts' && Array.isArray(key) && key.at(-1) === 'playground'
          && !sessionStorage.getItem('fixture-allow-draft-read')) {
        queueMicrotask(() => this.transaction.abort());
      }
      return request;
    };
  });
  await page.goto('/#/playground/web');
  const editor = page.locator('textarea.mobile-code-input');
  const temporary = '<p>scratch that must not destroy prior work</p>';
  await editor.fill(temporary);
  await expect(editor).toHaveValue(temporary);
  const readFiles = () => page.evaluate(async () => {
    sessionStorage.setItem('fixture-allow-draft-read','yes');
    const { loadDraft } = await import('/src/storage/database.ts');
    return loadDraft('playground');
  });
  expect(await readFiles()).toEqual(original);
  await expect(page.locator('.editor-status')).toContainText('Правки временные');
  await page.locator('[data-reset-code]').click();
  await page.getByRole('button',{name:'Вернуть заготовку'}).click();
  expect(await readFiles()).toEqual(original);
  await page.reload();
  await expect(editor).toHaveValue(original.html);
  await page.getByRole('tab',{name:'style.css'}).click();
  await expect(editor).toHaveValue(original.css);
  await page.getByRole('tab',{name:'script.js'}).click();
  await expect(editor).toHaveValue(original.javascript);
  await editor.fill('console.log("new JS");');
  await expect.poll(readFiles).toEqual({...original,javascript:'console.log("new JS");'});
});

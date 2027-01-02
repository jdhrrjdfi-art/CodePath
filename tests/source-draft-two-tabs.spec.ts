import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';
import { executionLanguages } from '../src/content/execution-contract.mjs';

test.use({ locale: 'ru-RU', reducedMotion: 'reduce', serviceWorkers: 'block', video: 'off', trace: 'off' });
const cleanSource = 'console.log("original stored draft");';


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


test('an old editor tab cannot silently replace a newer saved playground draft', async ({ page, context, baseURL }) => {
  await isolate(context, baseURL!);
  await seedSyntheticProfile(page);
  await saveSource(page, 'javascript', cleanSource);
  await page.goto('/#/playground/javascript');
  const stale=await context.newPage();
  await stale.goto('/#/playground/javascript');
  await expectEditorSource(page,cleanSource);
  await expectEditorSource(stale,cleanSource);
  const fresh='console.log("newer saved version");', unsaved='console.log("my stale tab edits");';
  await pasteSource(page,'javascript',fresh);
  await expect.poll(()=>readSource(page,'javascript')).toBe(fresh);
  await pasteSource(stale,'javascript',unsaved);
  expect(await readSource(page,'javascript')).toBe(fresh);
  await expect(stale.locator('.source-workspace .editor-status')).toContainText(/другой вкладке|another tab/i);
  await expectEditorSource(stale,unsaved);
  await pasteSource(stale,'javascript','console.log("continued scratch work");');
  expect(await readSource(stale,'javascript')).toBe(fresh);
  await stale.reload();
  await expectEditorSource(stale,fresh);
  await pasteSource(stale,'javascript','console.log("after reload");');
  await expect.poll(()=>readSource(page,'javascript')).toBe('console.log("after reload");');
});

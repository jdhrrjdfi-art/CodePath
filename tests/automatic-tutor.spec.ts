import { expect, test, type Page } from '@playwright/test';
import { seedSyntheticProfile, writePython } from './controls-helpers';
import { readStoredProfile } from './onboarding-helpers';

const reply = { source: 'external-model', providerKind: 'cloud', text: 'Контролируемый тест: сравни приветствие с условием. Это не живая модель.', recommendations: [] };
const acceptHelp = async (page: Page) => { const tab = page.getByRole('button', { name: 'ИИ', exact: true }); if (await tab.isVisible()) await tab.click(); await page.getByRole('button', { name: 'Да, подскажи', exact: true }).click(); };
async function refreshConnection(page: Page) {
  const other = await page.context().newPage();
  try { await other.goto('/#/settings?section=ai'); await expect(other.locator('.ai-connection')).toBeVisible(); }
  finally { await other.close(); }
}
async function revokeConsent(page: Page) {
  const other = await page.context().newPage();
  try { await other.goto('/#/settings?section=ai'); await other.getByRole('checkbox', { name: /Разрешаю ИИ-обработку/ }).uncheck();
    await expect.poll(async () => (await readStoredProfile(other)).aiConsent?.enabled).toBe(false);
  } finally { await other.close(); }
}

async function openPractice(page: Page) {
  await page.context().route('**/api/tutor/status', route => route.fulfill({ json: { available: true, configured: true, engine: 'openrouter', providerKind: 'cloud', state: 'configured', session: 'synthetic-auto-error' } }));
  await seedSyntheticProfile(page);
  await page.evaluate(async () => {
    const { loadProfile, saveProfile } = await import('/src/storage/database.ts');
    const profile = await loadProfile();
    profile!.aiConsent = { enabled: true, at: '2026-10-21T00:00:00Z' };
    profile!.lessonPractice!['python-first-program'].versions['2'].exercises['change-greeting'].help = { hintLevel: 0 };
    await saveProfile(profile!);
  });
  await page.reload();
  await page.goto('/#/learn/python-first-program/practice');
  await expect.poll(async () => (await readStoredProfile(page)).aiConsent?.automaticErrors?.enabled).toBe(true);
  await expect(page.locator('.tutor-workbench')).toBeVisible();
}

async function failCheck(page: Page, code = 'print("Привет, друг!")') {
  await writePython(page, code);
  await page.getByRole('button', { name: 'Проверить', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Давай я помогу?', exact: true })).toBeVisible();
}

test('chosen AI mode sends one automatic error explanation without another confirmation', async ({page}) => {
 test.setTimeout(90000);const sent:any[]=[];
 await page.route('**/api/tutor',route=>{sent.push(route.request().postDataJSON());return route.fulfill({json:reply});});
 await openPractice(page);
 await page.evaluate(async()=>{const {loadProfile,saveProfile}=await import('/src/storage/database.ts');const profile=(await loadProfile())!;const at=new Date().toISOString();profile.aiSetup={mode:'local',modelId:'qwen3-8b-q4km'};profile.aiConsent={enabled:true,at,automaticErrors:{enabled:true,at}};await saveProfile(profile);});
 await page.reload();await writePython(page,'print("Привет, друг!")');await page.getByRole('button',{name:'Проверить',exact:true}).click();
 await expect.poll(()=>sent.length).toBe(1);expect(sent[0].exercise.code).toBe('print("Привет, друг!")');
 await expect(page.getByRole('button',{name:'Да, подскажи',exact:true})).toHaveCount(0);
});

test('visible error mentor requires per-error acceptance, sends one real check snapshot and preserves reload/progress', async ({ page }) => {
  test.setTimeout(90000);
  const sent: any[] = [];
  await page.route('**/api/tutor', route => { sent.push(route.request().postDataJSON()); return route.fulfill({ json: reply }); });
  await openPractice(page);
  expect(sent).toHaveLength(0);
  await expect(page.getByRole('textbox', { name: 'Твой вопрос', exact: true })).toBeVisible();
  await failCheck(page);
  expect(sent).toHaveLength(0);
  await acceptHelp(page);
  await expect(page.getByRole('heading', { name: 'Ответ ИИ · облачная модель · OpenRouter', exact: true })).toBeVisible();
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({ intent: 'help', languageId: 'python', facts: [], completedLessonIds: [], solutionRequested: false, exercise: { code: 'print("Привет, друг!")', stdout: 'Привет, друг!\n', error: '' } });
  expect(sent[0].goal).toBeUndefined(); expect(sent[0].exercise.checks.some((check: any) => !check.passed)).toBe(true);
  let profile = await readStoredProfile(page);
  expect(profile.attempts.at(-1)!.passed).toBe(false);
  expect(profile.lessonPractice!['python-first-program'].versions['2'].exercises['change-greeting'].help.hintLevel).toBe(1);
  expect(profile.lessonPractice!['python-first-program'].versions['2'].exercises['change-greeting'].help.solutionViewedAt).toBeUndefined();
  await page.getByRole('button',{name:/Включить (светлую|тёмную) тему/,exact:true}).click();
  await refreshConnection(page);
  await expect(page.locator('.tutor-answer')).toBeVisible(); expect(sent).toHaveLength(1);
  await page.reload();
  await expect.poll(async () => (await readStoredProfile(page)).aiConsent?.automaticErrors?.enabled).toBe(true);
  await expect(page.locator('.monaco-editor')).toContainText('Привет, друг!');
  await expect(page.locator('.tutor-answer')).toHaveCount(0); expect(sent).toHaveLength(1);
  await writePython(page, 'print("Привет, мир!")');
  await page.getByRole('button', { name: 'Проверить', exact: true }).click();
  await expect(page.locator('.test-success')).toBeVisible(); expect(sent).toHaveLength(1);
  profile = await readStoredProfile(page);
  expect(profile.attempts.at(-1)!.assistance!.hintLevel).toBe(1);
  expect(profile.completed['hello-web']).toBeTruthy();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({ path: 'test-results/automatic-tutor-desktop.png', fullPage: true });
});

test('automatic error request is cancelled on edits; stale replies, quota and status refresh never auto-retry', async ({ page }) => {
  test.setTimeout(90000);
  const sent: any[] = [];
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/tutor', async route => {
    sent.push(route.request().postDataJSON());
    if (sent.length === 1) { await pending; await route.fulfill({ json: reply }).catch(() => {}); }
    else await route.fulfill({ status: 429, json: { error: 'Квота провайдера недоступна.' } });
  });
  await openPractice(page);
  await failCheck(page); await acceptHelp(page); await expect.poll(() => sent.length).toBe(1);
  await writePython(page, 'print("Новая попытка")');
  release();
  await expect(page.locator('.tutor-pending')).toHaveCount(0);
  await expect(page.locator('.tutor-answer')).toHaveCount(0);
  await expect(page.locator('.monaco-editor')).toContainText('Новая попытка');
  expect((await readStoredProfile(page)).lessonPractice!['python-first-program'].versions['2'].exercises['change-greeting'].help.hintLevel).toBe(0);
  await page.getByRole('button', { name: 'Проверить', exact: true }).click();
  await acceptHelp(page);
  await expect(page.getByRole('alert').filter({ hasText: 'Квота провайдера' })).toBeVisible();
  await refreshConnection(page);
  await expect(page.locator('.tutor-pending')).toHaveCount(0); expect(sent).toHaveLength(2);
  await expect(page.getByRole('button', { name: 'Проверить', exact: true })).toBeEnabled();
});

test('revoking general consent cancels pending automatic analysis and does not restore code consent on reload', async ({ page }) => {
  test.setTimeout(90000);
  let sent = 0; let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/tutor', async route => { sent++; await pending; await route.fulfill({ json: reply }).catch(() => {}); });
  await openPractice(page);
  await failCheck(page); await acceptHelp(page); await expect.poll(() => sent).toBe(1);
  await revokeConsent(page);
  release();
  await expect.poll(async () => (await readStoredProfile(page)).aiConsent?.enabled).toBe(false);
  await expect(page.locator('.tutor-pending')).toHaveCount(0);
  await expect(page.locator('.tutor-answer')).toHaveCount(0);
  await page.reload(); await expect.poll(async () => (await readStoredProfile(page)).aiConsent?.enabled).toBe(false);
  expect((await readStoredProfile(page)).aiConsent?.enabled).toBe(false); expect(sent).toBe(1);
});

test('mobile syntax errors on Run open the same mentor without grading, and both themes remain usable', async ({ page }) => {
  test.setTimeout(90000);
  let sent: any;
  await page.route('**/api/tutor', route => { sent = route.request().postDataJSON(); return route.fulfill({ json: reply }); });
  await openPractice(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Мой код', exact: true }).click();
  const before = (await readStoredProfile(page)).attempts.length;
  await writePython(page, 'print(1 + )');
  await page.getByRole('button', { name: 'Запустить', exact: true }).click();
  expect(sent).toBeUndefined();
  await acceptHelp(page);
  await expect(page.locator('.tutor-answer')).toBeVisible();
  await expect(page.locator('.tutor-answer h3')).toBeInViewport();
  expect(sent.exercise.code).toBe('print(1 + )'); expect(sent.exercise.error).toContain('SyntaxError');
  expect((await readStoredProfile(page)).attempts).toHaveLength(before);
  for (const theme of ['dark', 'light']) {
    if ((await readStoredProfile(page)).settings.theme !== theme) await page.getByRole('button',{name:/Включить (светлую|тёмную) тему/,exact:true}).click();
    await expect(page.locator('.tutor-answer')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: 'test-results/automatic-tutor-mobile-' + theme + '.png', fullPage: true });
  }
  await page.getByRole('button', { name: 'Мой код', exact: true }).click();
  await expect(page.locator('.monaco-editor')).toBeVisible();
  await writePython(page, 'print("После ИИ снова пишу код")');
  await page.getByRole('button', { name: 'Запустить', exact: true }).click();
  await expect(page.getByRole('log', { name: 'Вывод программы Python', exact: true })).toContainText('После ИИ снова пишу код');
});

test('missing model never fabricates an automatic answer or disables real checks', async ({ page }) => {
  let sent = 0;
  await page.route('**/api/tutor', route => { sent++; return route.abort(); });
  await openPractice(page);
  await page.context().route('**/api/tutor/status', route => route.fulfill({ json: { available: false, configured: false, session: null, engine: 'openrouter', providerKind: 'cloud', state: 'not-configured' } }));
  await page.reload();
  await failCheck(page);
  await expect(page.getByRole('button', { name: 'Да, подскажи', exact: true })).toBeDisabled();
  expect(sent).toBe(0);
  await expect(page.locator('.tutor-answer')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Проверить', exact: true })).toBeEnabled();
});

test('explicit cancellation stops analysis once; navigation and reload do not replay it', async ({ page }) => {
  let sent = 0; let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/tutor', async route => { sent++; await pending; await route.fulfill({ json: reply }).catch(() => {}); });
  await openPractice(page);
  await failCheck(page); await acceptHelp(page); await expect.poll(() => sent).toBe(1);
  await page.getByRole('button', { name: 'Отменить запрос', exact: true }).click();
  release();
  await expect(page.locator('.tutor-pending')).toHaveCount(0);
  await refreshConnection(page);
  await expect(page.locator('.tutor-answer')).toHaveCount(0); expect(sent).toBe(1);
  await page.goto('/#/progress'); await page.goto('/#/learn/python-first-program/practice');
  await expect.poll(async () => (await readStoredProfile(page)).aiConsent?.automaticErrors?.enabled).toBe(true); expect(sent).toBe(1);
});

test('revoking consent in another tab cancels pending help and cannot be resurrected by a stale check', async ({ page, context }) => {
  test.setTimeout(60000);
  let sent = 0; let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/tutor', async route => { sent++; await pending; await route.fulfill({ json: reply }).catch(() => {}); });
  await openPractice(page);
  await failCheck(page); await acceptHelp(page); await expect.poll(() => sent).toBe(1);
  const other = await context.newPage();
  await other.goto('/#/settings?section=ai');
  await other.getByRole('checkbox', { name: /Разрешаю ИИ-обработку/ }).uncheck();
  try {
    await expect.poll(async () => (await readStoredProfile(page)).aiConsent?.enabled).toBe(false);
    await expect(page.locator('.tutor-pending')).toHaveCount(0);
    await writePython(page, 'print("Новая ошибка")');
    await page.getByRole('button', { name: 'Проверить', exact: true }).click();
    await expect(page.locator('.tutor-answer')).toHaveCount(0);
    expect((await readStoredProfile(page)).aiConsent?.enabled).toBe(false);
    expect(sent).toBe(1);
  } finally { release(); await other.close(); }
  await expect(page.locator('.tutor-answer')).toHaveCount(0);
});

test('explicit cancellation tells the learner what happened instead of silently dropping the spinner', async ({ page }) => {
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/tutor', async route => { await pending; await route.fulfill({ json: reply }).catch(() => {}); });
  await openPractice(page);  await failCheck(page);
  await acceptHelp(page);
  await page.getByRole('button', { name: 'Отменить запрос', exact: true }).click();
  release();
  await expect(page.getByRole('status').filter({ hasText: 'Запрос отменён' })).toBeVisible({ timeout: 2500 });
});

test('slow model reports a timeout, preserves the failed check and never automatically retries', async ({ page }) => {
  test.setTimeout(60000);
  let sent = 0; let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/tutor', async route => { sent++; await pending; await route.fulfill({ json: reply }).catch(() => {}); });
  await openPractice(page); await failCheck(page);
  const before = (await readStoredProfile(page)).attempts.length;
  await page.clock.install();
  await acceptHelp(page); await expect.poll(() => sent).toBe(1);
  await page.clock.fastForward(66000);
  await expect(page.getByRole('alert').filter({ hasText: 'Наставник не успел ответить' })).toBeVisible();
  await expect(page.locator('.tutor-pending')).toHaveCount(0);
  release(); await refreshConnection(page);
  await expect(page.locator('.tutor-answer')).toHaveCount(0);
  expect(sent).toBe(1);
  expect((await readStoredProfile(page)).attempts).toHaveLength(before);
  await expect(page.locator('.monaco-editor')).toContainText('Привет, друг!');
  await expect(page.getByRole('button', { name: 'Проверить', exact: true })).toBeEnabled();
});

test('without BroadcastChannel a returning tab rereads permission and rejects a revoked pending answer', async ({ page, context }) => {
  test.setTimeout(60000);
  await context.addInitScript(() => { Object.defineProperty(window, 'BroadcastChannel', { value: undefined, configurable: true }); });
  let sent = 0; let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/tutor', async route => { sent++; await pending; await route.fulfill({ json: reply }).catch(() => {}); });
  await openPractice(page);  await failCheck(page);
  await acceptHelp(page);
  await expect.poll(() => sent).toBe(1);
  const other = await context.newPage();
  await other.goto('/#/settings?section=ai');
  await other.getByRole('checkbox', { name: /Разрешаю ИИ-обработку/ }).uncheck();
  await expect.poll(async () => (await readStoredProfile(other)).aiConsent?.enabled).toBe(false);
  try {
    await page.bringToFront();
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect.poll(async () => (await readStoredProfile(page)).aiConsent?.enabled).toBe(false);
    await expect(page.locator('.tutor-pending')).toHaveCount(0);
  } finally { release(); await other.close(); }
  await expect(page.locator('.tutor-answer')).toHaveCount(0);
  expect(sent).toBe(1);
});

test('failed permission persistence blocks automatic sending and reports the storage problem', async ({ page }) => {
  let sent = 0;
  await page.route('**/api/tutor', route => { sent++; return route.fulfill({ json: reply }); });
  await openPractice(page); await failCheck(page);
  await page.evaluate(async () => {
    const { loadProfile, saveProfile } = await import('/src/storage/database.ts');
    const stored = await loadProfile();
    await saveProfile({ ...stored!, version: 999 } as unknown as typeof stored & { version: 1 });
  });
  await acceptHelp(page);
  await expect(page.locator('.tutor-panel [role=alert]')).toBeVisible();
  await expect(page.locator('.tutor-pending')).toHaveCount(0);
  await expect(page.locator('.tutor-answer')).toHaveCount(0);
  expect(sent).toBe(0);
  expect((await readStoredProfile(page)).version).toBe(999);
  await expect(page.locator('.monaco-editor')).toContainText('Привет, друг!');
});

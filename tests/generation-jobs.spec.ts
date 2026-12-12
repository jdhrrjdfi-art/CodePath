import {openLearningOptions} from './learning-options-helpers';
import { expect, test } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';
import { createTutorServer } from '../server/app.mjs';
import { activityMaterial, tenLessonCurriculum as curriculum } from './dynamic-fixtures.mjs';
import {resumeLegacyMaterial} from './generation-job-mock';
import { readRecords, seedSyntheticProfile } from './controls-helpers';
import { readStoredProfile } from './onboarding-helpers';

async function backend(context: BrowserContext, respond: (context: any, signal: AbortSignal) => Promise<unknown>) {
  await context.route('**/api/accounts/**',route=>{
    const path=new URL(route.request().url()).pathname;
    return route.fulfill({json:path.endsWith('/config')?{configured:false,clientId:''}:path.endsWith('/me')?{user:null,csrf:null}:{ok:true}});
  });
  const origin = new URL(test.info().project.use.baseURL!).origin;
  const server = createTutorServer({ origin, provider: { kind: 'local', respond }, generationTimeoutMs: 30000 });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + (server.address() as { port: number }).port;
  await context.route(/\/api\/tutor(?:\/status|\/jobs\/[a-f0-9-]+)?$/, async route => {
    try { const response = await route.fetch({ url: base + new URL(route.request().url()).pathname }); await route.fulfill({ response }); }
    catch { await route.abort().catch(() => {}); }
  });
  return async () => { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); };
}
async function begin(page: Page) {
  await page.goto('/#/studio');
  await page.getByRole('combobox', { name: 'Что изучать', exact: true }).selectOption('language:python');
  await openLearningOptions(page);
  await page.getByRole('button', { name: 'Продолжить обучение', exact: true }).click();
}
async function write(page: Page, source: string) {
  const editor = page.getByRole('textbox', { name: 'Редактор python', exact: true });
  await editor.focus(); await editor.press('ControlOrMeta+A');
  await editor.evaluate((element, text) => { const data = new DataTransfer(); data.setData('text/plain', text); element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); }, source);
  await expect.poll(async () => Object.values((await readRecords(page)).drafts).some((draft: any) => draft.source === source)).toBe(true);
}
async function expectJobError(page:Page,text:string,canRetry=true,role:'alert'|'status'='alert'){
  const region=page.getByRole('region',{name:'Состояние генерации',exact:true});
  await expect(region.getByRole(role)).toContainText(text);
  if(canRetry)await expect(region.getByRole('button',{name:'Повторить',exact:true})).toBeVisible();
}
async function revokeAiConsent(page:Page){
  await page.goto('/#/settings');
  await page.evaluate(async()=>{
    const {loadProfile,saveProfile}=await import('/src/storage/database.ts');
    const profile=(await loadProfile())!;
    if(!profile.aiSetup)await saveProfile({...profile,aiSetup:{mode:'api',modelId:'qwen3-4b-q4km',api:{provider:'cloudflare',model:'@cf/qwen/qwen3.8-27b',apiBase:'',accountId:''}}});
  });
  await page.reload();
  await page.goto('/#/settings?section=ai');
  const consent=page.getByRole('checkbox',{name:/Разрешаю ИИ-обработку/});
  await expect(consent).toBeChecked();
  await page.screenshot({path:'test-results/cp041-ai-consent-settings.png',fullPage:true});
  await consent.uncheck();
  await expect.poll(async()=>(await readStoredProfile(page)).aiConsent?.enabled).toBe(false);
}
async function nextActivity(page:Page,kind:'single'|'multiple',answers:string[]){
  for(const answer of answers) await page.getByRole(kind==='single'?'radio':'checkbox',{name:answer,exact:true}).check();
  await page.getByRole('button',{name:'Проверить',exact:true}).click();
  await page.getByRole('button',{name:'Следующее задание',exact:true}).click();
}
test('server jobs survive routes, reload and browser tab switching; a real editor runs, rejects, saves and preserves old progress', async ({ page, context }) => {
  test.setTimeout(180000);
  let resolvePlan!: (value: unknown) => void, resolveMaterial!: (value: unknown) => void;
  let calls = 0, aborted = 0;
  const close = await backend(context, async (input, signal) => {
    calls++; signal.addEventListener('abort', () => aborted++);
    return new Promise(resolve => { if (input.intent === 'curriculum-plan') resolvePlan = resolve; else resolveMaterial = resolve; });
  });
  try {
    const before = await seedSyntheticProfile(page); await begin(page);
    await expect.poll(() => calls).toBe(1);
    await page.goto('/#/progress'); await page.reload();
    const other = await context.newPage(); await other.goto('about:blank'); await other.bringToFront();
    resolvePlan(curriculum); await page.waitForTimeout(1200);
    await expect(page).toHaveURL(/#\/progress$/); await expect(page.locator('main')).toHaveAttribute('data-page', 'progress');
    await page.bringToFront();
    await expect.poll(async () => Object.keys((await readStoredProfile(page)).dynamicLearning?.programs ?? {}).length).toBe(1);
    const generatedProgramId = Object.keys((await readStoredProfile(page)).dynamicLearning!.programs)[0];
    const topicUrl = new URL('/#/studio/' + generatedProgramId + '/rectangle-area', test.info().project.use.baseURL).toString();
    await resumeLegacyMaterial(page,Object.keys((await readStoredProfile(page)).dynamicLearning!.programs)[0]);
    await expect.poll(() => calls).toBe(2);
    await page.goto(topicUrl);
    await page.reload();
    await page.goto('/#/settings'); resolveMaterial(activityMaterial());
    await expect.poll(async () => Object.keys((await readStoredProfile(page)).dynamicLearning?.materials ?? {}).length, { timeout: 60000 }).toBe(1);
    await page.goto(topicUrl);
    await page.getByRole('link', { name: 'Перейти к заданиям', exact: true }).click();
    await nextActivity(page,'single',['Через return']);
    await nextActivity(page,'multiple',['Функция может возвращать число','Аргументы могут изменяться при каждом вызове']);
    await nextActivity(page,'single',['print не возвращает площадь из функции']);
    await expect(page.getByRole('heading',{name:'Исправь вычисление',exact:true})).toBeVisible();
    await expect(page.locator('.monaco-editor')).toBeVisible();
    await expect.poll(() => page.locator('.monaco-editor .view-lines').first().evaluate(element => getComputedStyle(element).fontSize)).toBe('18px');
    await write(page, 'def solve(width, height):\n    return height * width\nprint(solve(3, 4))');
    await page.getByRole('button', { name: 'Запустить', exact: true }).click();
    await expect(page.getByRole('log', { name: 'Вывод задания' })).toHaveText('12\n');
    await write(page, 'def solve(width, height):\n    return 12');
    await page.getByRole('button', { name: 'Проверить', exact: true }).click();
    await expect(page.getByText('Программа работает, но возвращает другое значение.', { exact: false })).toBeVisible();
    const correct = 'def solve(width, height):\n    return height * width'; await write(page, correct);
    await page.getByRole('button', { name: 'Проверить', exact: true }).click(); await expect(page.getByText('Восемь тестовых входов пройдены', { exact: true })).toBeVisible();
    await page.goto('/#/playground/python');
    await write(page, 'print("ordinary Python works")');
    await page.getByRole('button', { name: 'Запустить', exact: true }).click();
    await expect(page.getByText('ordinary Python works', { exact: true })).toBeVisible();
    await page.goto(topicUrl); await page.reload();
    await page.getByRole('link', { name: 'Перейти к заданиям', exact: true }).click();
    await expect(page.getByRole('heading',{name:'Исправь вычисление',exact:true})).toBeVisible();
    await expect(page.locator('.monaco-editor')).toContainText('return height * width');
    const after = await readStoredProfile(page); expect(after.completed).toEqual(before.completed); expect(after.attempts).toEqual(before.attempts);
    expect(calls).toBe(2); expect(aborted).toBe(0); await other.close();
  } finally { await close(); }
});
test('English generation and cancellation statuses follow a locale change without reporting cancellation as a failure',async({page,context})=>{
 let calls=0,aborted=0;
 const close=await backend(context,async(_input,signal)=>{calls++;signal.addEventListener('abort',()=>aborted++);return new Promise(()=>{});});
 try{
  await seedSyntheticProfile(page);await begin(page);await expect.poll(()=>calls).toBe(1);
  await page.evaluate(async()=>{const {loadProfile,saveProfile}=await import('/src/storage/database.ts');const profile=(await loadProfile())!;await saveProfile({...profile,settings:{...profile.settings,interfaceLanguage:'en'}});});
  await page.reload();
  await expect(page.getByRole('status').filter({hasText:'Model is creating material'})).toBeVisible();
  await page.getByRole('button',{name:'Stop',exact:true}).click();
  await expect(page.getByRole('status').filter({hasText:'Preparation stopped'})).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect.poll(()=>aborted).toBe(1);expect(calls).toBe(1);
 }finally{await close();}
});
test('two app tabs attach to one pending request, including after reload', async ({ page, context }) => {
  let finish!: (value: unknown) => void, calls = 0;
  const close = await backend(context, async () => { calls++; return new Promise(resolve => { finish = resolve; }); });
  try {
    await seedSyntheticProfile(page);
    const second = await context.newPage(); await second.goto('/#/studio');
    await expect(second.getByRole('combobox', { name: 'Что изучать', exact: true })).toBeVisible();
    await page.bringToFront();
    await begin(page); await expect.poll(() => calls).toBe(1);
    await expect(second.getByRole('button', { name: 'Готовим программу', exact: true })).toBeDisabled();
    await expect(second.getByRole('region', { name: 'Состояние генерации', exact: true })).toBeVisible();
    await second.reload();
    await expect(second.getByRole('button', { name: 'Готовим программу', exact: true })).toBeDisabled();
    expect(calls).toBe(1); finish(curriculum);
    await expect.poll(async () => Object.keys((await readStoredProfile(page)).dynamicLearning?.programs ?? {}).length).toBe(1);
    expect(calls).toBe(1); await second.close();
  } finally { await close(); }
});
test('explicit cancellation and consent revocation abort jobs without publishing; errors never receive a false completion', async ({ page, context }) => {
  let calls = 0, aborted = 0;
  const close = await backend(context, async (_input, signal) => { calls++; signal.addEventListener('abort', () => aborted++); return new Promise(() => {}); });
  try {
    const before = await seedSyntheticProfile(page); await begin(page); await expect.poll(() => calls).toBe(1);
    await page.getByRole('button', { name: 'Остановить', exact: true }).click();
    await expect.poll(() => aborted).toBe(1);
    await expect(page.getByRole('status').filter({ hasText: 'Подготовка остановлена' })).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
  await openLearningOptions(page);
    await page.getByRole('button', { name: 'Продолжить обучение', exact: true }).click(); await expect.poll(() => calls).toBe(2);
    await revokeAiConsent(page);
    await expect.poll(() => aborted).toBe(2); await page.reload();
    expect((await readStoredProfile(page)).dynamicLearning).toBeUndefined();
    expect((await readStoredProfile(page)).completed).toEqual(before.completed);
    expect(calls).toBe(2);
  } finally { await close(); }
});
test('model failure remains an error on reload and no automatic second generation occurs', async ({ page, context }) => {
  let calls = 0;
  const close = await backend(context, async () => { calls++; throw new Error('Controlled model unavailable'); });
  try {
    await seedSyntheticProfile(page); await begin(page);
    await expectJobError(page,'Модель не ответила');
    await page.reload(); await expectJobError(page,'Модель не ответила');
    expect(calls).toBe(1); expect((await readStoredProfile(page)).dynamicLearning).toBeUndefined();
  } finally { await close(); }
});

test('an unconfirmed cancellation cannot restart validation or publish a later model response', async ({ page, context }) => {
  let finish!: (value: unknown) => void;
  const close = await backend(context, async () => new Promise(resolve => { finish = resolve; }));
  try {
    await seedSyntheticProfile(page); await begin(page); await expect.poll(() => typeof finish).toBe('function');
    await context.route(/\/api\/tutor\/jobs\/[a-f0-9-]+$/, async route => {
      if (route.request().method() === 'DELETE') await route.abort(); else await route.fallback();
    });
    await page.getByRole('button', { name: 'Остановить', exact: true }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Отмена пока не подтверждена' })).toBeVisible();
    await expectJobError(page,'Сервер не подтвердил отмену',false);
    finish(curriculum); await page.waitForTimeout(1600); await page.reload();
    await expect(page.getByText('Останавливаем задачу', { exact: true })).toBeVisible();
    expect((await readStoredProfile(page)).dynamicLearning).toBeUndefined();
  } finally { await close(); }
});

test('server restart is reported honestly and reload does not submit the old task to a new model instance', async ({ page, context }) => {
  let calls = 0;
  let close = await backend(context, async () => { calls++; return new Promise(() => {}); });
  try {
    await seedSyntheticProfile(page); await begin(page); await expect.poll(() => calls).toBe(1);
    await close();
    close = await backend(context, async () => { calls++; return curriculum; });
    await page.reload();
    await expectJobError(page,'Возможно, сервер перезапущен');
    await page.waitForTimeout(1200); expect(calls).toBe(1);
    expect((await readStoredProfile(page)).dynamicLearning).toBeUndefined();
    await page.getByRole('combobox', { name: 'Что изучать', exact: true }).selectOption('language:python');
    await openLearningOptions(page);
    await page.getByRole('button', { name: 'Продолжить обучение', exact: true }).click();
    await expect.poll(() => calls).toBe(2);
    await expect.poll(async () => Object.keys((await readStoredProfile(page)).dynamicLearning?.programs ?? {}).length).toBe(1);
    await expect(page).toHaveURL(/#\/studio\/[a-f0-9-]+\/rectangle-area$/);
  } finally { await close(); }
});

test('revoking consent in another app tab cancels the model and prevents a stale tab from submitting again', async ({ page, context }) => {
  let calls = 0, aborted = 0;
  const close = await backend(context, async (_input, signal) => { calls++; signal.addEventListener('abort', () => aborted++); return new Promise(() => {}); });
  try {
    await seedSyntheticProfile(page); await begin(page); await expect.poll(() => calls).toBe(1);
    const other = await context.newPage(); await revokeAiConsent(other);
    await expect.poll(() => aborted).toBe(1);
    await expect.poll(async()=>(await readStoredProfile(page)).aiConsent?.enabled).toBe(false);
  await openLearningOptions(page);
  await expect(page.getByRole('button', { name: 'Продолжить обучение', exact: true })).toBeDisabled();
    await expectJobError(page,'согласие отозвано',false,'status');
    await page.screenshot({ path: 'test-results/cp041-generation-consent-revoked.png', fullPage: true });
    expect(calls).toBe(1); expect((await readStoredProfile(page)).dynamicLearning).toBeUndefined(); await other.close();
  } finally { await close(); }
});

test('a confirmed reset of a synthetic generating profile aborts the task and cannot resurrect job handles or code', async ({ page, context }) => {
  let aborted = 0, calls = 0;
  const close = await backend(context, async (_input, signal) => { calls++; signal.addEventListener('abort', () => aborted++); return new Promise(() => {}); });
  try {
    await seedSyntheticProfile(page); await begin(page); await expect.poll(() => calls).toBe(1);
    await page.goto('/#/settings'); await page.getByRole('button', { name: 'Сбросить все данные', exact: true }).click();
    await page.getByRole('textbox', { name: 'Введи СБРОС для подтверждения', exact: true }).fill('СБРОС');
    await page.getByRole('button', { name: 'Подтвердить полный сброс', exact: true }).click();
    await expect(page.getByRole('heading', { name: /Научиться программировать/ })).toBeVisible();
    await page.getByRole('button',{name:'Начать настройку',exact:true}).click();
    await expect(page.getByRole('heading', { name: 'Что хочешь освоить?', exact: true })).toBeVisible();
    await expect.poll(() => aborted).toBe(1);
    await page.reload(); expect((await readRecords(page)).drafts).toEqual({});
    expect((await readRecords(page)).profile).toEqual({ __codepath_storage_epoch__: expect.any(String) }); expect(calls).toBe(1);
  } finally { await close(); }
});

test('reload during material preflight reconnects to the existing generated answer without submitting another job', async ({ page, context }) => {
  test.setTimeout(90000); let calls = 0; const submittedJobs:string[]=[];
  page.on('request',request=>{if(request.method()==='POST'&&new URL(request.url()).pathname.startsWith('/api/tutor/jobs/'))submittedJobs.push(request.url());});
  const close = await backend(context, async input => { calls++; return input.intent === 'curriculum-plan' ? curriculum : activityMaterial(); });
  try {
    await seedSyntheticProfile(page); await begin(page);
    await expect.poll(() => calls).toBe(1);
    await expect.poll(async () => Object.keys((await readStoredProfile(page)).dynamicLearning?.programs ?? {}).length).toBe(1);
    const programId=Object.keys((await readStoredProfile(page)).dynamicLearning!.programs)[0];
    await expect(page).toHaveURL(new RegExp('#/studio/'+programId+'/rectangle-area$'));
    const generated = page.waitForResponse(async response => response.request().method() === 'GET' && response.url().includes('/api/tutor/jobs/') && (await response.json().catch(() => ({}))).state === 'generated');
    await resumeLegacyMaterial(page,programId); await generated;
    const callsBeforeReload=calls,submittedBeforeReload=submittedJobs.length;
    await page.goto('/#/progress'); await page.reload();
    await expect.poll(async () => Object.keys((await readStoredProfile(page)).dynamicLearning?.materials ?? {}).length, { timeout: 60000 }).toBe(1);
    await expect(page).toHaveURL(/#\/progress$/);
    expect(calls).toBe(callsBeforeReload);
    expect(submittedJobs).toHaveLength(submittedBeforeReload);
    expect(new Set(submittedJobs).size).toBe(submittedJobs.length);
  } finally { await close(); }
});

test('retry cancellation confirms the same job without starting another generation',async({page,context})=>{
  let count=0;
  const close=await backend(context,async()=>{count++;return new Promise(()=>{});});
  try{
    await seedSyntheticProfile(page);
    await begin(page);
    await expect.poll(()=>count).toBe(1);
    let dropped=false;
    await context.route(/\/api\/tutor\/jobs\/[a-f0-9-]+$/,async route=>{
      if(!dropped&&route.request().method()==='DELETE'){dropped=true;await route.abort();}
      else await route.fallback();
    });
    await page.getByRole('button',{name:'Остановить',exact:true}).click();
    await expect(page.getByRole('alert').filter({hasText:'Отмена пока не подтверждена'})).toBeVisible();
    await page.getByRole('button',{name:'Повторить отмену',exact:true}).click();
    await expect(page.getByRole('status').filter({hasText:'Подготовка остановлена'})).toBeVisible();
    expect(count).toBe(1);
  }finally{await close();}
});

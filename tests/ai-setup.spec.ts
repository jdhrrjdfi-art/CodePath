import { expect, test, type Page } from '@playwright/test';
import { readStoredProfile } from './onboarding-helpers';
import { seedSyntheticProfile } from './controls-helpers';

async function useAndroidRemote(page: Page) {
  await page.addInitScript(() => Object.defineProperty(navigator, 'userAgent', {
    configurable: true,
    value: navigator.userAgent + ' CodePathAndroidRemote/1',
  }));
}
async function useAndroidDevice(page: Page, initial: { downloadState?: string; downloadError?: string } = {}) {
  await page.addInitScript(({ downloadState, downloadError }) => {
    Object.defineProperty(navigator, 'userAgent', { configurable: true, value: navigator.userAgent + ' CodePathAndroidApp/1' });
    const models = [
      { id: 'qwen3-4b-q4km', title: 'Qwen3-4B-Q4_K_M', bytes: 2497280256, installed: true, selected: true, eligible: true },
      { id: 'qwen3-06b-q8', title: 'Qwen3-0.6B-Q8_0', bytes: 804753632, installed: false, eligible: true },
      { id: 'qwen3-1.7b-q4km', title: 'Qwen3-1.7B-Q4_K_M', bytes: 1282439264, installed: false, eligible: true },
      { id: 'qwen3-1.7b-q8', title: 'Qwen3-1.7B-Q8_0', bytes: 2165039200, installed: false, eligible: true },
    ];
    let transferState = downloadState ?? null;
    let transferBytes = transferState === 'verifying' ? models[1].bytes : transferState === 'failed' ? 804753632 : Math.round(804753632 * .37);
    let transferId = transferState ? models[1].id : null;
    const send = (target: { onmessage: ((event: MessageEvent<string>) => void) | null }, message: unknown) => queueMicrotask(() => target.onmessage?.({ data: JSON.stringify(message) } as MessageEvent<string>));
    const channel = {
      onmessage: null as ((event: MessageEvent<string>) => void) | null,
      postMessage(raw: string) {
        const message = JSON.parse(raw) as { id: string; action: string; modelId?: string };
        const reply = (state: string, payload?: unknown) => send(channel, { id: message.id, state, ...(payload === undefined ? {} : { payload }) });
        (window as Window & { __deviceModelMessages?: unknown[] }).__deviceModelMessages ??= [];
        (window as Window & { __deviceModelMessages: unknown[] }).__deviceModelMessages.push(message);
        if (message.action === 'catalog') {
          const visibleModels = models.map(model => ({ ...model, selected: model.id === 'qwen3-4b-q4km', downloadState: model.id === transferId ? transferState : undefined, downloadedBytes: model.id === transferId ? transferBytes : undefined }));
          reply('catalog', { models: visibleModels, selectedModelId: 'qwen3-4b-q4km', downloadModelId: transferId, downloadActive: ['downloading', 'verifying'].includes(transferState ?? ''), downloadError });
        } else if (message.action === 'download') {
          transferId = message.modelId ?? models[1].id; transferState = 'downloading'; transferBytes = Math.round(models[1].bytes * .37);
          reply('downloading', { modelId: transferId, downloadedBytes: transferBytes, totalBytes: models[1].bytes });
        } else if (message.action === 'pause') {
          transferState = 'paused'; reply('paused', { modelId: transferId, downloadedBytes: transferBytes, totalBytes: models[1].bytes });
        } else if (message.action === 'select') reply('selected', { modelId: message.modelId });
        else if (message.action === 'remove') reply('removed', { modelId: message.modelId });
      },
    };
    (window as Window & { CodePathDeviceAssistant?: typeof channel }).CodePathDeviceAssistant = channel;
    (window as Window & { __setDeviceModelProgress?: (percent: number) => void }).__setDeviceModelProgress = percent => {
      transferState = 'downloading'; transferBytes = Math.round(models[1].bytes * percent / 100);
      const active = (window as Window & { __deviceModelMessages?: { id: string; action: string }[] }).__deviceModelMessages?.findLast(item => item.action === 'download');
      if (active) send(channel, { id: active.id, state: 'downloading', payload: { modelId: transferId, downloadedBytes: transferBytes, totalBytes: models[1].bytes } });
    };
  }, initial);
}

async function setupBackend(page: Page) {
  const selections: Record<string, unknown>[] = [];
  const downloads: string[] = [];
  let job: { modelId: string; state: string; percent: number; downloadedBytes: number; totalBytes: number } | null = null;
  const models = [
    { id: 'qwen3-4b-q4km', title: 'Qwen3-4B-Q4_K_M', bytes: 2497280256, installed: true },
    { id: 'qwen3-06b-q8', title: 'Qwen3-0.6B-Q8_0', bytes: 804753632, installed: false },
    { id: 'qwen3-1.7b-q4km', title: 'Qwen3-1.7B-Q4_K_M', bytes: 1282439264, installed: false },
    { id: 'qwen3-1.7b-q8', title: 'Qwen3-1.7B-Q8_0', bytes: 2165039200, installed: false },
  ];
  await page.route('**/api/**', async route => {
    const url = new URL(route.request().url());
    if(url.pathname==='/api/tutor/status')return route.fulfill({json:{available:true,serverNow:Date.now()}});
    if (route.request().method() === 'GET' && url.pathname === '/api/tutor/setup') return route.fulfill({ json: { models, download: job, mode: 'local', modelId: models[0].id, session: 'test-only-session', engine: 'embedded' } });
    if (url.pathname === '/api/tutor/setup/select') { selections.push(route.request().postDataJSON()); return route.fulfill({ json: { mode: selections.at(-1)!.mode } }); }
    if (url.pathname === '/api/tutor/setup/download') { const { modelId } = route.request().postDataJSON(); const totalBytes=models.find(item=>item.id===modelId)!.bytes;downloads.push(modelId);job={modelId,state:'downloading',percent:37,downloadedBytes:Math.round(totalBytes*.37),totalBytes};return route.fulfill({json:job}); }
    if (url.pathname === '/api/tutor/setup/pause') { job!.state = 'paused'; return route.fulfill({ json: job }); }
    return route.fulfill({ json: { available: false } });
  });
  return { selections, downloads, setJob: (value: {modelId:string;state:string;percent:number}|null) => { if(!value){job=null;return;}const totalBytes=models.find(item=>item.id===value.modelId)!.bytes;job={...value,totalBytes,downloadedBytes:Math.round(totalBytes*value.percent/100)}; } };
}
async function ensurePythonSelected(page: Page) {
  const option = page.getByRole('button', { name: 'Python', exact: true });
  if (!(await option.count())) {
    await page.getByRole('button', { name: 'Группа: ИИ и данные', exact: true }).click();
    await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  }
  if (await option.getAttribute('aria-pressed') !== 'true') await option.click();
  await expect(option).toHaveAttribute('aria-pressed', 'true');
}
test('guest cannot connect a server API or save its key',async({page})=>{
 await setupBackend(page);await seedSyntheticProfile(page);const before=await readStoredProfile(page);
 await page.goto('/#/onboarding?step=ai');await page.getByRole('radio',{name:/Через API/}).click();await page.getByLabel('API-ключ',{exact:true}).fill('synthetic-new-key');await page.getByLabel('Модель',{exact:true}).fill('example/model');
 await expect(page.getByRole('button',{name:'Подключить',exact:true})).toBeDisabled();
 await expect(page.getByText('Войди в аккаунт для подключения API',{exact:true})).toBeVisible();
 const after=await readStoredProfile(page);expect(after.aiSetup).toEqual(before.aiSetup);expect(JSON.stringify(after)).not.toContain('synthetic-new-key');
});
test('inferred API provider remains disabled for a guest and mode change clears the transient key',async({page})=>{
 const backend=await setupBackend(page);await seedSyntheticProfile(page);await page.goto('/#/onboarding?step=ai');await page.getByRole('radio',{name:/Через API/}).click();
 await expect(page.getByRole('combobox',{name:'Провайдер'})).toHaveCount(0);
 await page.getByLabel('API-ключ',{exact:true}).fill('AIza'+'placeholder');
 await expect(page.getByText('Google Gemini',{exact:true})).toBeVisible();
 await page.getByRole('radio',{name:/На сервере/}).click();
 await page.getByRole('radio',{name:/Через API/}).click();
 await expect(page.getByLabel('API-ключ',{exact:true})).toHaveValue('');
 await page.getByLabel('Модель',{exact:true}).fill('google/model');
 await expect(page.getByRole('button',{name:'Подключить',exact:true})).toBeDisabled();
 expect(backend.selections).toEqual([]);
 expect(JSON.stringify(await readStoredProfile(page))).not.toContain('placeholder');
});

test('installed model requires no download and all four models are shown', async ({ page }) => {
  await useAndroidDevice(page);
  await seedSyntheticProfile(page);
  const before = await readStoredProfile(page);
  await page.goto('/#/onboarding?step=ai');
  await expect(page.locator('.native-model-options .ai-setup-model')).toHaveCount(4);
  await expect(page.getByRole('button', { name: 'Скачать модель', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: /Qwen3-4B-Q4_K_M/ }).click();
  await expect(page.getByRole('button', { name: 'Завершить настройку', exact: true })).toBeEnabled();
  const messages = await page.evaluate(() => (window as Window & { __deviceModelMessages?: { action: string }[] }).__deviceModelMessages ?? []);
  expect(messages.some(message => message.action === 'download')).toBe(false);
  expect(messages.some(message => message.action === 'select')).toBe(true);
  const after = await readStoredProfile(page);
  expect(after.onboardingDraft).toEqual(before.onboardingDraft);
  expect(after.completed).toEqual(before.completed);
  await expect(page.locator('.ai-setup')).not.toContainText(/демо|предпросмотр|В EXE/);
  // Preview URLs have no setup history. Exercise Back from a real setup step.
  await page.goto('/#/onboarding');
  await ensurePythonSelected(page);
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await expect(page.locator('.setup-actions-inner')).toHaveAttribute('data-step', 'ai');
  await page.goBack();
  await expect(page.locator('.setup-actions-inner')).toHaveAttribute('data-step', 'interests');
  await expect(page.locator('.sidebar')).toHaveCount(0);
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await expect(page.locator('.setup-actions-inner')).toHaveAttribute('data-step', 'ai');
});

test('device transfer progress and pause come from the Android bridge, not a client timer', async ({ page }) => {
  await useAndroidDevice(page);
  await page.goto('/#/onboarding?step=ai');
  await page.getByRole('button', { name: /Qwen3-0.6B-Q8_0/ }).click();
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '37');
  await page.waitForTimeout(500);
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '37');
  await expect(page.getByText('Определяем время загрузки…')).toBeVisible();
  await page.waitForTimeout(1650); // The estimate waits for a real multi-second sample.
  await page.evaluate(() => (window as Window & { __setDeviceModelProgress?: (percent: number) => void }).__setDeviceModelProgress?.(45));
  const estimate = page.locator('.native-model-transfer > div:first-child > span');
  await expect(estimate).toHaveText(/\d+\s*(с|сек\.?)$/);
  await page.locator('.language-switch').getByRole('button', { name: 'EN - English', exact: true }).click();
  await expect(estimate).toHaveText(/\d+\s*sec/);
  await page.getByRole('button', { name: /Пауза|Pause/, exact: true }).click();
  await expect(page.getByRole('button', { name: /Продолжить загрузку|Resume download/ })).toBeVisible();
  const downloads = await page.evaluate(() => (window as Window & { __deviceModelMessages?: { action: string }[] }).__deviceModelMessages?.filter(message => message.action === 'download').length ?? 0);
  expect(downloads).toBe(1);
});
test('model remains below 100 percent until file verification completes',async({page})=>{
 await useAndroidDevice(page, { downloadState: 'verifying' });
 await page.goto('/#/onboarding?step=ai');
 await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow','99');
 await expect(page.locator('.native-model-transfer')).toBeVisible();
 await expect(page.getByRole('button',{name:'Использовать модель'})).toHaveCount(0);
});
test('a failed final verification does not display a completed download',async({page})=>{
 await useAndroidDevice(page, { downloadState: 'failed', downloadError: 'Загрузка прервана' });
 await page.goto('/#/onboarding?step=ai');
 await expect(page.getByRole('alert')).toContainText('Загрузка прервана');
 await expect(page.getByRole('progressbar')).toHaveCount(0);
});

test('API key is submitted only on connect, cleared afterwards and never saved to profile', async ({ page }) => {
  await useAndroidRemote(page);
  const backend = await setupBackend(page);
  await seedSyntheticProfile(page);
  await page.goto('/#/onboarding?step=ai');
  await page.getByRole('radio', { name: /Через API/ }).click();
  const key = page.getByLabel('API-ключ', { exact: true });
  await expect(key).toHaveAttribute('type', 'password');
  await key.fill('placeholder');
  expect(backend.selections).toHaveLength(0);
  await page.getByRole('button', { name: 'Подключить', exact: true }).click();
  await expect(key).toHaveValue('');
  expect(backend.selections[0]).toMatchObject({ mode: 'api', provider: 'openrouter', apiKey: 'placeholder' });
  expect(JSON.stringify(await readStoredProfile(page))).not.toContain('placeholder');
  await page.locator('.language-switch').getByRole('button', { name: 'EN - English', exact: true }).click();
  await expect(page.getByLabel('API key', { exact: true })).toHaveValue('');
  await expect(page.getByText('The key stays in server memory until restart', { exact: true })).toBeVisible();
});

for(const provider of ['google','anthropic','compatible'])test(provider+' connection requires model and consent, clears its key and preserves history',async({page})=>{
  await useAndroidRemote(page);
  const backend=await setupBackend(page);
  await seedSyntheticProfile(page);
  const before=await readStoredProfile(page);
  await page.goto('/#/onboarding');
  await ensurePythonSelected(page);
  await page.getByRole('button',{name:'Продолжить',exact:true}).click();
  await page.getByRole('radio',{name:/Через API/}).click();
  await page.getByLabel('Провайдер',{exact:true}).selectOption(provider);
  if(provider==='compatible')await page.getByLabel('Адрес API',{exact:true}).fill('https://api.example.com/v1');
  await page.getByLabel('API-ключ',{exact:true}).fill('placeholder');
  const connect=page.getByRole('button',{name:'Подключить',exact:true});
  await expect(connect).toBeDisabled();
  if (provider !== 'compatible') await page.locator('.model-choice summary').click();
  const modelInput = page.getByLabel('ID модели',{exact:true});
  await modelInput.fill('');
  await expect(connect).toBeDisabled();
  await modelInput.fill('chosen-model');
  await expect(connect).toBeDisabled();
  await page.getByRole('checkbox',{name:'Разрешаю запросы по тарифу моего API-провайдера',exact:true}).check();
  await connect.click();
  await expect(page.getByLabel('API-ключ',{exact:true})).toHaveValue('');
  expect(backend.selections).toEqual([expect.objectContaining({provider,model:'chosen-model',paidAllowed:true})]);
  const after=await readStoredProfile(page);
  expect(after.completed).toEqual(before.completed);
  expect(JSON.stringify(after)).not.toContain('placeholder');
  await page.getByRole('button',{name:'Завершить настройку',exact:true}).click();
  await expect.poll(async()=>(await readStoredProfile(page)).aiSetup?.api?.provider).toBe(provider);
  await page.goto('/#/onboarding?step=ai');
  await expect(page.getByLabel('Провайдер',{exact:true})).toHaveValue(provider);
  if (provider !== 'compatible') await page.locator('.model-choice summary').click();
  await expect(page.getByLabel('ID модели',{exact:true})).toHaveValue('chosen-model');
  await expect(page.getByLabel('API-ключ',{exact:true})).toHaveValue('');
  expect(backend.selections).toHaveLength(1);
});

test('a rejected API address never persists URL credentials or keys',async({page})=>{
  await useAndroidRemote(page);
  await setupBackend(page);await seedSyntheticProfile(page);
  await page.goto('/#/onboarding?step=ai');
  await page.getByRole('radio',{name:/Через API/}).click();
  await page.getByLabel('Провайдер',{exact:true}).selectOption('compatible');
  const rejectedAddress=new URL('https://api.example.com/v1');rejectedAddress.username='placeholder';rejectedAddress.password='placeholder';
  await page.getByLabel('Адрес API',{exact:true}).fill(rejectedAddress.href);
  await page.getByLabel('API-ключ',{exact:true}).fill('placeholder');await page.getByLabel('ID модели',{exact:true}).fill('chosen-model');
  await page.getByRole('checkbox',{name:'Разрешаю запросы по тарифу моего API-провайдера',exact:true}).check();
  await page.route('**/api/tutor/setup/select',route=>route.fulfill({status:400,json:{error:'Invalid API address'}}));
  await page.getByRole('button',{name:'Подключить',exact:true}).click();
  await expect(page.getByRole('alert')).toBeVisible();
  const profile=await readStoredProfile(page);expect(profile.onboardingDraft?.ai?.api).toBeUndefined();expect(JSON.stringify(profile)).not.toContain('placeholder');
  await expect(page.getByRole('button',{name:'Завершить настройку',exact:true})).toBeDisabled();
});

test('external local servers retain the chosen model without storing keys, while subscription stays unavailable',async({page})=>{
  await useAndroidRemote(page);
  const backend=await setupBackend(page);await seedSyntheticProfile(page);
  await page.goto('/#/onboarding?step=ai');
  await page.getByRole('radio',{name:/Локальный сервер/}).click();
  await page.getByLabel('Приложение',{exact:true}).selectOption('ollama');
  await expect(page.getByLabel('Адрес локального сервера',{exact:true})).toHaveValue('http://127.0.0.1:11434');
  await page.getByLabel('ID модели',{exact:true}).fill('chosen-local-model');
  await page.getByLabel('Ключ локального сервера, если нужен',{exact:true}).fill('placeholder');
  await page.getByRole('button',{name:'Подключить',exact:true}).click();
  await expect(page.getByRole('button',{name:'Завершить настройку',exact:true})).toBeEnabled();
  expect(backend.selections).toEqual([expect.objectContaining({mode:'external',engine:'ollama',model:'chosen-local-model'})]);
  await expect(page.getByLabel('Ключ локального сервера, если нужен',{exact:true})).toHaveValue('');
  expect(JSON.stringify(await readStoredProfile(page))).not.toContain('placeholder');
  await expect(page.getByRole('radio',{name:/Встроенный ИИ по подписке/})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Завершить настройку',exact:true})).toBeEnabled();
  expect(backend.selections).toHaveLength(1);
});

test('onboarding requires a connected AI before completion', async ({ page }) => {
  await useAndroidRemote(page);
  const backend = await setupBackend(page);
  await page.goto('/');
  await page.getByRole('button',{name:'Начать настройку',exact:true}).click();
  await ensurePythonSelected(page);
  await expect(page.getByRole('radio', { name: 'Уже знаком с основами', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await expect(page.locator('.setup-actions-inner')).toHaveAttribute('data-step', 'ai');
  await expect(page.getByRole('radio', { name: /Пока без ИИ/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Завершить настройку', exact: true })).toBeDisabled();
  await page.getByRole('radio', { name: /Через API/ }).click();
  await page.getByLabel('API-ключ', { exact: true }).fill('synthetic-test-key');
  await page.locator('.model-choice summary').click();
  await page.getByLabel('ID модели', { exact: true }).fill('test/model');
  await page.getByRole('checkbox', { name: 'Разрешаю запросы по тарифу моего API-провайдера', exact: true }).check();
  await page.getByRole('button', { name: 'Подключить', exact: true }).click();
  await expect(page.getByLabel('API-ключ', { exact: true })).toHaveValue('');
  await page.getByRole('button', { name: 'Завершить настройку', exact: true }).click();
  await expect(page.locator('.setup-screen')).toHaveCount(0);
  expect(backend.selections).toEqual([expect.objectContaining({ mode: 'api', model: 'test/model' })]);
  expect((await readStoredProfile(page)).learningPreferences.experience).toBe('beginner');
});

test('installed Android switches between the real tutor protocol and on-device AI without sending local requests', async ({page},info)=>{
  await page.setViewportSize({width:360,height:780});
  await useAndroidDevice(page);
  await page.addInitScript(()=>{
    const sent: string[] = [];
    const bridge = {
      onmessage: null as null | ((event: MessageEvent<string>)=>void),
      postMessage(raw: string) {
        const {id,method,path,...request}=JSON.parse(raw);
        sent.push(method+' '+path);
        const body = method==='GET'
          ? {available:true,configured:true,session:'v1.test-signature',engine:'cloudflare',model:'auto',providerKind:'cloud',budgetApplies:true}
          : {ok:request['X-CodePath-Session']==='v1.test-signature' && request.body==='{}'};
        queueMicrotask(()=>bridge.onmessage?.(new MessageEvent('message',{data:JSON.stringify({id,status:200,body})})));
      },
    };
    Object.assign(window,{CodePathTutor:bridge,androidSent:sent});
  });
  await page.route('**/api/tutor**', route=>route.abort());
  await seedSyntheticProfile(page,{theme:'dark'});
  const section=page.locator('#ai-settings');
  const button=(name:string)=>section.getByRole('button',{name,exact:true});
  await button('Подключить').click();
  await expect.poll(async()=>(await readStoredProfile(page)).aiSetup?.api?.provider).toBe('cloudflare');
  await expect(section.getByText('Подключено',{exact:true})).toBeVisible();
  await page.screenshot({path:info.outputPath('server.png')});
  const send=()=>page.evaluate(async()=>{
    const service=await import('/src/ai/tutor-fetch.ts');
    try {
      const r=await service.fetchTutor('/api/tutor',{method:'POST',headers:{'X-CodePath-Session':'v1.test-signature'},body:'{}'});
      return (await r.json()).ok;
    } catch { return false; }
  });
  expect(await send()).toBe(true);
  await button('Через API').click();
  await expect(section.locator('input[type=password]')).toBeVisible();
  await expect(button('Подключить')).toBeDisabled();
  await button('На устройстве').click();
  await section.getByRole('button',{name:/Qwen3-4B-Q4_K_M/}).click();
  await expect.poll(async()=>(await readStoredProfile(page)).aiSetup?.mode).toBe('local');
  expect(await send()).toBe(false);
  expect(await page.evaluate(()=>Reflect.get(window,'androidSent').filter((s:string)=>s.startsWith('POST')))).toEqual(['POST /api/tutor']);
  await page.reload();
  await expect(button('На устройстве')).toHaveAttribute('aria-pressed','true');
  await button('На сервере').click();
  await button('Подключить').click();
  await expect.poll(async()=>(await readStoredProfile(page)).aiSetup?.mode).toBe('api');
  await button('Отключить ИИ').click();
  await expect.poll(async()=>(await readStoredProfile(page)).aiSetup?.mode).toBe('none');
  await page.reload();
  await expect(button('Подключить')).toBeVisible();
  expect(await send()).toBe(false);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(360);
});

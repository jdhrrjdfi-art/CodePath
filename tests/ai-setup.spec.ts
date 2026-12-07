import { expect, test, type Page } from '@playwright/test';
import { readStoredProfile } from './onboarding-helpers';
import { seedSyntheticProfile } from './controls-helpers';

async function useAndroidRemote(page: Page) {
  await page.addInitScript(() => Object.defineProperty(navigator, 'userAgent', {
    configurable: true,
    value: navigator.userAgent + ' CodePathAndroidRemote/1',
  }));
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
test('guest cannot connect a server API or save its key',async({page})=>{
 await setupBackend(page);await seedSyntheticProfile(page);const before=await readStoredProfile(page);
 await page.goto('/#/onboarding?step=ai');await page.getByRole('radio',{name:/Через API/}).click();await page.getByLabel('API-ключ',{exact:true}).fill('synthetic-new-key');await page.getByLabel('Модель',{exact:true}).fill('example/model');
 await expect(page.getByRole('button',{name:'Подключить',exact:true})).toBeDisabled();
 await expect(page.getByText('Войди в аккаунт для подключения API',{exact:true})).toBeVisible();
 const after=await readStoredProfile(page);expect(after.aiSetup).toEqual(before.aiSetup);expect(JSON.stringify(after)).not.toContain('synthetic-new-key');
});
test('changing API provider clears the transient key and remains disabled for a guest',async({page})=>{
 const backend=await setupBackend(page);await seedSyntheticProfile(page);await page.goto('/#/onboarding?step=ai');await page.getByRole('radio',{name:/Через API/}).click();
 await page.getByLabel('API-ключ',{exact:true}).fill('placeholder');
 await page.getByRole('combobox',{name:'Провайдер',exact:true}).click();await page.getByRole('option',{name:'Google Gemini',exact:true}).click();
 await expect(page.getByLabel('API-ключ',{exact:true})).toHaveValue('');
 await page.getByLabel('Модель',{exact:true}).fill('google/model');
 await expect(page.getByRole('button',{name:'Подключить',exact:true})).toBeDisabled();
 expect(backend.selections).toEqual([]);
 expect(JSON.stringify(await readStoredProfile(page))).not.toContain('placeholder');
});

test('installed model requires no download and all four models are shown', async ({ page }) => {
  await useAndroidRemote(page);
  const backend = await setupBackend(page);
  await seedSyntheticProfile(page);
  const before = await readStoredProfile(page);
  await page.goto('/#/onboarding?step=ai');
  await page.getByRole('radio', { name: /На сервере CodePath/ }).click();
  await page.locator('.ai-model-family > summary').click();
  await expect(page.locator('.ai-setup-model')).toHaveCount(4);
  await expect(page.locator('.ai-setup-download')).toContainText('Файлы модели на сервере');
  await expect(page.getByRole('button', { name: 'Скачать модель', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Использовать модель' })).toHaveCount(0);
  await page.getByRole('radio', { name: /Qwen3 4B/ }).click();
  await expect(page.getByRole('button', { name: 'Завершить', exact: true })).toBeEnabled();
  expect(backend.downloads).toEqual([]);
  expect(backend.selections).toEqual([{ mode: 'local', modelId: 'qwen3-4b-q4km' }]);
  const after = await readStoredProfile(page);
  expect(after.onboardingDraft).toEqual(before.onboardingDraft);
  expect(after.completed).toEqual(before.completed);
  await expect(page.locator('.ai-setup')).not.toContainText(/демо|предпросмотр|В EXE/);
  await page.getByRole('button', { name: 'Назад', exact: true }).click();
  await expect(page.locator('.setup-actions-inner')).toHaveAttribute('data-step', 'interests');
  await expect(page.locator('.sidebar')).toHaveCount(0);
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await expect(page.locator('.setup-actions-inner')).toHaveAttribute('data-step', 'ai');
});

test('download uses server progress and pause instead of a client timer', async ({ page }) => {
  await useAndroidRemote(page);
  const backend = await setupBackend(page);
  await page.goto('/#/onboarding?step=ai');
  await page.getByRole('radio', { name: /На сервере CodePath/ }).click();
  await page.locator('.ai-model-family > summary').click();
  await page.getByRole('radio', { name: /Qwen3 0.6B/ }).click();
  await page.getByRole('button', { name: 'Скачать модель', exact: true }).click();
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '37');
  await page.waitForTimeout(500);
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '37');
  await expect(page.getByText('Определяем время загрузки…')).toBeVisible();
  await page.waitForTimeout(1650); // The estimate waits for a real multi-second sample.
  backend.setJob({ modelId: 'qwen3-06b-q8', state: 'downloading', percent: 45 });
  await expect(page.getByText(/Осталось примерно/)).toBeVisible();
  await page.getByRole('button', { name: 'Пауза', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Продолжить загрузку' })).toBeVisible();
  expect(backend.downloads).toEqual(['qwen3-06b-q8']);
});
test('model remains below 100 percent until file verification completes',async({page})=>{
 await useAndroidRemote(page);
 const backend=await setupBackend(page);
 backend.setJob({modelId:'qwen3-06b-q8',state:'verifying',percent:100});
 await page.goto('/#/onboarding?step=ai');await page.getByRole('radio',{name:/На сервере CodePath/}).click();
 await page.locator('.ai-model-family > summary').click();await page.getByRole('radio',{name:/Qwen3 0.6B/}).click();
 await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow','99');
 await expect(page.locator('.ai-setup-download')).toContainText('Проверяем целостность файла');
 await expect(page.getByRole('button',{name:'Использовать модель'})).toHaveCount(0);
});
test('a failed final verification does not display a completed download',async({page})=>{
 await useAndroidRemote(page);
 const backend=await setupBackend(page);backend.setJob({modelId:'qwen3-06b-q8',state:'failed',percent:100});
 await page.goto('/#/onboarding?step=ai');await page.getByRole('radio',{name:/На сервере CodePath/}).click();
 await page.locator('.ai-model-family > summary').click();await page.getByRole('radio',{name:/Qwen3 0.6B/}).click();
 await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow','99');
 await expect(page.getByRole('alert')).toContainText('Загрузка прервана');
 await expect(page.getByRole('button',{name:'Использовать модель'})).toHaveCount(0);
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
  await expect(page.getByRole('heading', { name: 'API connection' })).toBeVisible();
});

for(const provider of ['google','anthropic','compatible'])test(provider+' connection requires model and consent, clears its key and preserves history',async({page})=>{
  await useAndroidRemote(page);
  const backend=await setupBackend(page);
  await seedSyntheticProfile(page);
  const before=await readStoredProfile(page);
  await page.goto('/#/onboarding');
  await page.locator('.language-group-card').first().click();
  await page.getByRole('button',{name:'Продолжить',exact:true}).click();
  await page.getByRole('button',{name:'Python',exact:true}).click();
  await page.getByRole('button',{name:'Продолжить',exact:true}).click();
  await page.getByRole('radio',{name:/Через API/}).click();
  await page.getByLabel('Провайдер',{exact:true}).selectOption(provider);
  if(provider==='compatible')await page.getByLabel('Адрес API',{exact:true}).fill('https://api.example.com/v1');
  await page.getByLabel('API-ключ',{exact:true}).fill('placeholder');
  const connect=page.getByRole('button',{name:'Подключить',exact:true});
  await expect(connect).toBeDisabled();
  await page.getByLabel('ID модели',{exact:true}).fill('chosen-model');
  await expect(connect).toBeDisabled();
  await page.getByRole('checkbox',{name:'Разрешаю запросы по тарифу моего API-провайдера',exact:true}).check();
  await connect.click();
  await expect(page.getByLabel('API-ключ',{exact:true})).toHaveValue('');
  expect(backend.selections).toEqual([expect.objectContaining({provider,model:'chosen-model',paidAllowed:true})]);
  const after=await readStoredProfile(page);
  expect(after.completed).toEqual(before.completed);
  expect(JSON.stringify(after)).not.toContain('placeholder');
  await page.getByRole('button',{name:'Завершить',exact:true}).click();
  await expect.poll(async()=>(await readStoredProfile(page)).aiSetup?.api?.provider).toBe(provider);
  await page.goto('/#/onboarding?step=ai');
  await expect(page.getByLabel('Провайдер',{exact:true})).toHaveValue(provider);
  await expect(page.getByLabel('ID модели',{exact:true})).toHaveValue('chosen-model');
  await expect(page.getByLabel('API-ключ',{exact:true})).toHaveValue('');
  expect(backend.selections).toHaveLength(1);
});

test('a rejected API address never persists URL credentials or keys',async({page})=>{
  await useAndroidRemote(page);
  await setupBackend(page);await seedSyntheticProfile(page);
  await page.goto('/#/onboarding');await page.locator('.language-group-card').first().click();
  await page.getByRole('button',{name:'Продолжить',exact:true}).click();
  await page.getByRole('button',{name:'Python',exact:true}).click();
  await page.getByRole('button',{name:'Продолжить',exact:true}).click();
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
  await expect(page.getByRole('button',{name:'Завершить',exact:true})).toBeDisabled();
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
  await expect(page.getByRole('button',{name:'Завершить',exact:true})).toBeEnabled();
  expect(backend.selections).toEqual([expect.objectContaining({mode:'external',engine:'ollama',model:'chosen-local-model'})]);
  await expect(page.getByLabel('Ключ локального сервера, если нужен',{exact:true})).toHaveValue('');
  expect(JSON.stringify(await readStoredProfile(page))).not.toContain('placeholder');
  await expect(page.getByRole('radio',{name:/Встроенный ИИ по подписке/})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Завершить',exact:true})).toBeEnabled();
  expect(backend.selections).toHaveLength(1);
});

test('three-step onboarding can disable AI before completion', async ({ page }) => {
  await useAndroidRemote(page);
  const backend = await setupBackend(page);
  await page.goto('/');
  await page.locator('.language-group-card').first().click();
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await page.getByRole('button', { name: 'Python', exact: true }).click();
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await expect(page.locator('.setup-actions-inner')).toHaveAttribute('data-step', 'ai');
  await page.getByRole('radio', { name: /Пока без ИИ/ }).click();
  await page.getByRole('button', { name: 'Продолжить без ИИ' }).click();
  await page.getByRole('button', { name: 'Завершить', exact: true }).click();
  await expect(page.locator('.setup-screen')).toHaveCount(0);
  expect(backend.selections).toEqual([{ mode: 'none' }]);
});

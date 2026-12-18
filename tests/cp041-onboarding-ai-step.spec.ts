import { test, expect, type Page } from '@playwright/test';
import { seedSyntheticProfile } from './controls-helpers';

async function openAiStep(page: Page, width: number) {
  await seedSyntheticProfile(page);
  await page.evaluate(async () => {
    const { loadProfile, saveProfile } = await import('/src/storage/database.ts');
    const profile = (await loadProfile())!;
    profile.learningPreferences!.onboarding = null;
    profile.onboardingDraft = undefined;
    await saveProfile(profile);
  });
  await page.setViewportSize({ width, height: 900 });
  await page.goto('/#/onboarding');
  await page.getByRole('button', { name: 'Начать настройку' }).click();
  await page.getByRole('button', { name: /Веб-разработка|Web development/ }).click();
  await page.getByRole('button', { name: /Продолжить|Continue/ }).click();
  await page.getByRole('button', { name: 'JavaScript', exact: true }).click();
  await page.getByRole('button', { name: /Продолжить|Continue/ }).click();
  await expect(page.getByRole('heading', { name: /Как подключим помощника|How would you like to use AI/ })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.onboardingDirection)).toBeUndefined();
}

test('AI setup has no outer tile or step meter; setup stays blocked until a connection exists in Russian and English', async ({ page }, info) => {
  await page.route('**/api/tutor/status?model=auto&routes=1', route => route.fulfill({ json: { available: false, busy: false } }));
  await openAiStep(page, 1440);

  const surface = page.locator('#ai-settings.onboarding-ai-settings');
  await expect(surface).toBeVisible();
  const presentation = await surface.evaluate(element => {
    const style = getComputedStyle(element);
    return { border: style.borderTopWidth, background: style.backgroundColor, blur: style.backdropFilter };
  });
  expect(presentation).toEqual({ border: '0px', background: 'rgba(0, 0, 0, 0)', blur: 'none' });
  const outer = await page.locator('.setup-surface').evaluate(element => {
    const style = getComputedStyle(element);
    return { border: style.borderTopWidth, background: style.backgroundColor, blur: style.backdropFilter };
  });
  expect(outer).toEqual({ border: '0px', background: 'rgba(0, 0, 0, 0)', blur: 'none' });
  await expect(surface.getByRole('radio')).toHaveCount(2);
  const desktopColumns = await surface.locator('.ai-setup-options').evaluate(element => getComputedStyle(element).gridTemplateColumns.split(' ').filter(Boolean).length);
  expect(desktopColumns).toBe(2);
  await expect(surface.getByRole('radio', { name: /На этом устройстве|On this device/ })).toHaveCount(0);
  await expect(page.locator('.setup-stage-label, .onboarding-progress-track')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Проверить снова' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Завершить настройку' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Продолжить без ИИ' })).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('cp041-onboarding-ai-desktop.png'), fullPage: true });

  await page.getByRole('button', { name: 'EN - English' }).click();
  await expect(page.getByRole('button', { name: 'Check again' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Finish setup' })).toBeDisabled();
});

test('a successful mocked AI connection enables onboarding completion on mobile', async ({ page }, info) => {
  let available = false;
  await page.route('**/api/tutor/status?model=auto&routes=1', route => route.fulfill({ json: { available, session: available ? 'synthetic' : null, engine: 'cloudflare', model: 'auto', service: { routes: [{ cooldownUntil: 0 }] } } }));
  await openAiStep(page, 390);
  await expect(page.getByRole('radio',{name:/На сервере/})).toBeChecked();
  await expect(page.getByRole('button', {name:'Завершить настройку'})).toBeDisabled();
  available = true;
  await page.getByRole('button', {name:'Проверить снова'}).click();
  await expect(page.getByText('Подключено', { exact: true })).toBeVisible();
  await page.getByRole('radio', { name: /Через API/ }).click();
  await expect(page.locator('#ai-settings input')).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Завершить настройку' })).toBeDisabled();
  await page.getByLabel('API-ключ').fill('unknown-fixture');
  await expect(page.getByText(/Не удалось распознать ключ/)).toBeVisible();
  await page.getByRole('radio', { name: /На сервере/ }).click();
  await expect(page.getByRole('button', { name: 'Завершить настройку' })).toBeEnabled();
  await expect(page.locator('#ai-settings input')).toHaveCount(0);
  const grid = await page.locator('.ai-setup-options').evaluate(element => getComputedStyle(element).gridTemplateColumns);
  expect(grid.split(' ').filter(Boolean).length).toBe(1);
  await page.screenshot({ path: info.outputPath('cp041-onboarding-ai-mobile-connected.png'), fullPage: true });
  await page.getByRole('button', { name: 'Завершить настройку' }).click();
  await expect.poll(() => page.evaluate(async () => (await (await import('/src/storage/database.ts')).loadProfile())?.learningPreferences?.onboarding?.status)).toBe('completed');
});

test('multiple languages and custom choice persist across onboarding reload', async ({page})=>{
  await page.setViewportSize({width:320,height:844});
  await page.goto('/');
  await page.getByRole('button',{name:'Начать настройку'}).click();
  await page.getByRole('button',{name:/Веб-разработка/}).click();
  await page.getByRole('button',{name:'Продолжить'}).click();
  await expect(page.locator('.setup-stage-label, .experience-picker, .custom-interest')).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Назад',exact:true})).toHaveCount(0);
  for(const name of ['JavaScript','Python','Любой язык']) await page.getByRole('button',{name,exact:true}).click();
  await page.getByPlaceholder('Например, Zig').fill('Gleam');
  await page.getByRole('button',{name:'Добавить',exact:true}).click();
  await expect(page.getByRole('button',{name:'Gleam'})).toHaveAttribute('aria-pressed','true');
  await page.reload();
  for(const name of ['JavaScript','Python','Gleam']) await expect(page.getByRole('button',{name,exact:true})).toHaveAttribute('aria-pressed','true');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

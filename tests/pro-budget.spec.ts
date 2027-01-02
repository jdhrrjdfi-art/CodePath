import {expect,test} from '@playwright/test';

test('existing learning profile shows Pro and a themed token budget while sandbox stays in navigation',async({page})=>{
  await page.route('**/api/accounts/**',route=>route.fulfill({json:{configured:false}}));
  await page.route('**/api/tutor/status',route=>route.fulfill({json:{available:true,configured:true,providerKind:'cloud',engine:'cloudflare',state:'configured',session:'synthetic-session',hourly:{used:13200,limit:60000,resetAt:Date.now()+42*60000}}}));
  await page.goto('/');
  await page.evaluate(async()=>{
    const {createProfile,saveProfile}=await import('/src/storage/database.ts');
    const profile=createProfile();profile.selectedCourseId='python-basics';
    profile.learningPreferences={version:1,interests:[{kind:'language',languageId:'python'}],dailyGoal:null,onboarding:{status:'completed',at:new Date().toISOString()}};
    profile.aiSetup={mode:'api',modelId:'qwen3-4b-q4km',api:{provider:'cloudflare',model:'@cf/qwen/qwen3.8-27b',apiBase:'',accountId:''}};
    await saveProfile(profile);
  });
  await page.reload();
  const trigger=page.getByRole('button',{name:'CodePath Pro'});
  await expect(trigger).toBeVisible();
  await expect(page.locator('main .pro-promotion')).toHaveCount(0);
  await trigger.click();
  const dialog=page.getByRole('dialog',{name:'CodePath Pro'});
  await expect(dialog.getByText('350 ₽')).toBeVisible();
  await dialog.getByRole('button',{name:'Закрыть: CodePath Pro'}).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('navigation',{name:'Основная навигация'}).getByRole('link',{name:'Песочница'})).toBeVisible();
  await expect(page.locator('.sidebar-hour-limit')).toContainText('78%');
  await expect(page.locator('.sidebar-limit-track')).toHaveAttribute('aria-valuenow','78');
  expect(await page.locator('.sidebar-limit-heading span').evaluate(element=>element.getBoundingClientRect().height)).toBeLessThan(22);
  await page.evaluate(async()=>{const {loadProfile,saveProfile}=await import('/src/storage/database.ts');const profile=await loadProfile();profile.aiSetup={mode:'local',modelId:'qwen3-4b-q4km'};await saveProfile(profile);});
  await page.reload();
  await expect(page.locator('.sidebar-hour-limit')).toContainText('Лимит CodePath не расходуется');
  await page.evaluate(async()=>{const {loadProfile,saveProfile}=await import('/src/storage/database.ts');const profile=await loadProfile();profile.aiSetup={mode:'api',modelId:'qwen3-4b-q4km',api:{provider:'openai',model:'user-model',apiBase:'',accountId:''}};await saveProfile(profile);});
  await page.reload();
  await expect(page.locator('.sidebar-hour-limit')).toContainText('Лимит CodePath не расходуется');
});

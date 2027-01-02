import {expect,test} from '@playwright/test';

test('statistics and Pro dialog render with saved learning data',async({page})=>{
  await page.route('**/api/accounts/**',route=>route.fulfill({json:{configured:false}}));
  await page.route('**/api/tutor/status',route=>route.fulfill({json:{available:true,hourly:{used:10,limit:50,resetAt:Date.now()+600000}}}));
  await page.goto('/');
  await page.evaluate(async()=>{
    const {createProfile,saveProfile}=await import('/src/storage/database.ts');
    const profile=createProfile();
    profile.learningPreferences={version:1,interests:[{kind:'language',languageId:'python'}],dailyGoal:null,onboarding:{status:'completed',at:new Date().toISOString()}};
    profile.activeLearningSeconds={[new Date().toLocaleDateString('en-CA')]:180};
    await saveProfile(profile);
  });
  await page.reload();
  await page.goto('/#/progress');
  await expect(page.getByRole('heading',{name:'Твоя статистика'})).toBeVisible();
  await expect(page.getByText('3 мин')).toBeVisible();
  await page.getByRole('button',{name:'Месяц'}).click();
  await expect(page.getByRole('button',{name:'Месяц'})).toHaveAttribute('aria-pressed','true');
  await expect(page.getByText('Оценки за уроки пока не сохранялись')).toBeVisible();
  await page.goto('/#/');
  await page.getByRole('button',{name:'CodePath Pro'}).click();
  await expect(page.getByRole('dialog',{name:'CodePath Pro'})).toContainText('350 ₽');
  await expect(page.getByRole('dialog',{name:'CodePath Pro'})).toContainText('Расширенная аналитика обучения');
  await expect(page.locator('body')).toHaveJSProperty('scrollWidth',await page.locator('body').evaluate(element=>element.clientWidth));
});

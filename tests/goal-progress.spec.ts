import {test,expect} from '@playwright/test';
import {seedSyntheticProfile} from './controls-helpers';
import {readStoredProfile} from './onboarding-helpers';

test('progress and knowledge share compact language cards without automatic AI reports',async({page})=>{
 let reports=0;
 await page.route('**/api/tutor',route=>{reports++;return route.fulfill({status:503,json:{error:'No automatic model request expected'}});});
 await seedSyntheticProfile(page);
 const before=await readStoredProfile(page);
 for(const path of ['progress','knowledge']){
  await page.goto('/#/'+path);
  await expect(page.locator('.learning-overview-card')).toHaveCount(1);
  await expect(page.getByRole('heading',{name:'Python',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Продолжить обучение',exact:true})).toHaveCount(1);
  await expect(page.locator('.ai-periods,.goal-progress-layout,.tutor-workbench,.activity-goals')).toHaveCount(0);
  await expect(page.getByRole('progressbar',{name:'Прогресс программы',exact:true})).toBeVisible();
  const topics=page.locator('.learning-overview-topics');
  await expect(topics).toHaveJSProperty('open',false);
  await topics.getByText('Темы',{exact:true}).click();
  await expect(topics.locator('li').first()).toBeVisible();
  await expect(topics).not.toContainText('written');
  await topics.getByText('Темы',{exact:true}).click();
  await expect(topics).toHaveJSProperty('open',false);
  await expect(topics.locator('li').first()).not.toBeVisible();
  await page.screenshot({path:'artifacts/simple-progress/'+path+'.png',fullPage:true,animations:'disabled'});
 }
 await page.getByRole('button',{name:/English/}).click();
 await expect(page.getByRole('heading',{name:'My knowledge',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Continue learning',exact:true})).toBeVisible();
 expect(reports).toBe(0);
 expect((await readStoredProfile(page)).completed).toEqual(before.completed);
 expect((await readStoredProfile(page)).attempts).toEqual(before.attempts);
});

test('prepared progress opens the current lesson with one action in both themes and narrow screens',async({page})=>{
 await seedSyntheticProfile(page);
 await page.evaluate(async()=>{const {loadProfile,saveProfile}=await import('/src/storage/database.ts');const p=(await loadProfile())!;p.aiSetup={mode:'none',modelId:'qwen3-4b-q4km'};await saveProfile(p);});
 await page.reload();
 for(const theme of ['light','dark'] as const){
  await page.setViewportSize({width:390,height:844});await page.goto('/#/settings');
  await page.getByRole('button',{name:theme==='light'?'Светлая':'Тёмная',exact:true}).click();
  await page.goto('/#/progress');
  await expect(page.locator('.learning-overview-card')).toContainText('0 / 10 занятий завершено');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
 await page.getByRole('button',{name:'Продолжить обучение',exact:true}).click();
 await expect(page).toHaveURL(/#\/prepared\//);
 await expect(page.locator('.dynamic-activities')).toBeVisible();
});

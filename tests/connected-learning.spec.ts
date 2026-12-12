import {test,expect} from '@playwright/test';
import {seedSyntheticProfile} from './controls-helpers';

test('direct lesson waits for a tutor session and retries without losing the route',async({page})=>{
  let connected=false;
  await page.route('**/api/tutor/status*',route=>route.fulfill({json:connected
    ? {available:true,providerKind:'cloud',session:'synthetic-session'}
    : {available:false,session:null}}));
  await seedSyntheticProfile(page);
  await page.goto('/#/learn/python-first-program/theory');
  await expect(page.getByRole('heading',{name:'Подключи ИИ, чтобы начать занятие'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Первая программа на Python'})).toHaveCount(0);
  connected=true;
  await page.getByRole('button',{name:'Проверить снова'}).click();
  await expect(page.getByRole('heading',{name:'Первая программа на Python'})).toBeVisible();
  await expect(page).toHaveURL(/python-first-program/);
});

test('another course can be opened and remains selected after reload',async({page})=>{
  await seedSyntheticProfile(page);
  await page.goto('/#/learn');
  const alternative=page.locator('.path-course-card:not(.is-active)').first();
  const original=await page.locator('.path-course-card.is-active h3').innerText();
  const title=await alternative.locator('h3').innerText({timeout:8000});
  await alternative.getByRole('link',{name:'Все уроки'}).click();
  await expect(page.locator('.course-details h1')).toHaveText(title);
  await page.goto('/#/learn');
  await expect(page.locator('.path-course-card.is-active h3')).toHaveText(original);
  await alternative.getByRole('button',{name:'Изучать',exact:true}).click();
  await expect(page.locator('.path-course-card.is-active h3')).toHaveText(title);
  await page.reload();
  await expect(page.locator('.path-course-card.is-active h3')).toHaveText(title);
});

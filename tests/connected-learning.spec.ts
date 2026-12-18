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

test('home keeps a study suggestion and replaces a skipped setting with another preference',async({page})=>{
  await seedSyntheticProfile(page);
  await page.evaluate(async()=>{
    const {loadProfile,saveProfile}=await import('/src/storage/database.ts');
    const profile=(await loadProfile())!;
    profile.learningPreferences!.interests=[{kind:'language',languageId:'javascript'},{kind:'language',languageId:'python'}];
    await saveProfile(profile);
  });
  await page.goto('/#/');
  await page.reload();
  const cards=page.locator('.home-advice-card');
  const settings=cards.locator('a[href^="#/settings?section="]');
  await expect(cards).toHaveCount(3);
  await expect(settings).toHaveCount(2);
  const skipped=await settings.first().getAttribute('href');
  await cards.filter({has:page.locator('a[href^="#/settings"]')}).first().getByRole('button',{name:'Скрыть рекомендацию'}).click();
  await expect(cards.locator('a[href="'+skipped+'"]')).toHaveCount(0);
  await expect(settings).toHaveCount(2);
  await settings.first().click();
  await expect(page.locator('#settings-'+new URLSearchParams(page.url().split('?').at(-1)).get('section'))).toBeInViewport();
});

test('course overview offers explicit enrollment and keeps the chosen course on My Path',async({page})=>{
  await seedSyntheticProfile(page);
  await page.goto('/#/learn');
  const card=page.locator('.path-course-card:not(.is-active)').first();
  const title=await card.locator('h3').innerText();
  await card.getByRole('link',{name:'Все уроки'}).click();
  await expect(page.getByText('Обзор курса',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Изучать',exact:true}).click();
  await expect(page.locator('.page-intro .eyebrow')).toHaveText('Изучаю');
  await page.reload();
  await page.goto('/#/learn');
  await expect(page.locator('.path-course-card.is-active h3')).toHaveText(title);
});

test('skipping a sole language suggests related practice without enrolling',async({page})=>{
  await seedSyntheticProfile(page);
  await page.evaluate(async()=>{
    const {loadProfile,saveProfile}=await import('/src/storage/database.ts');
    const profile=(await loadProfile())!;
    profile.learningPreferences!.interests=[{kind:'language',languageId:'javascript'}];
    delete profile.selectedCourseId;
    await saveProfile(profile);
  });
  await page.goto('/#/');await page.reload();
  const cards=page.locator('.home-advice-card');
  await cards.filter({hasText:'JavaScript'}).first().getByRole('button',{name:'Скрыть рекомендацию'}).click();
  await expect(cards).toHaveCount(3);
  await expect(cards.first().locator('h3')).toHaveText('Веб-практикум');
  await cards.first().getByRole('link').click();
  await expect(page.locator('.course-details h1')).toHaveText('Веб-практикум');
  expect(await page.evaluate(async()=>{const {loadProfile}=await import('/src/storage/database.ts');return (await loadProfile())?.learningPreferences?.interests;})).toEqual([{kind:'language',languageId:'javascript'}]);
});

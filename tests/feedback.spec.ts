import {test,expect} from '@playwright/test';
import {seedSyntheticProfile} from './controls-helpers';

test('unconfigured feedback has no placeholder or network submission on Welcome',async({page})=>{
  const posts:string[]=[];
  await page.route('**/api/feedback/**',route=>{
    if (route.request().method()!=='GET')posts.push(route.request().url());
    return route.fulfill({json:{bot:null}});
  });
  await page.goto('/');
  await expect(page.getByRole('button',{name:'Начать настройку'})).toBeVisible();
  await expect(page.locator('.feedback-launcher,.feedback-dialog')).toHaveCount(0);
  expect(posts).toHaveLength(0);
});

test('configured feedback only links to the validated bot across routes',async({page})=>{
  await page.route('**/api/feedback/config',route=>route.fulfill({json:{bot:'ExampleBot'}}));
  await seedSyntheticProfile(page,{theme:'light'});
  await page.getByText('EN',{exact:true}).first().click();
  await expect(page.locator('html')).toHaveAttribute('lang','en');
  for(const width of [1280,390]) {
    await page.setViewportSize({width,height:844});
    for(const route of ['settings','learn','progress','playground']){
      await page.goto('/#/'+route);
      const launcher=page.locator('a.feedback-launcher');
      await expect(launcher).toBeVisible();
      await expect(launcher).toHaveAttribute('href','https://t.me/ExampleBot?start=cp_en');
      await expect(launcher).toHaveAttribute('rel','noopener noreferrer');
      await expect(launcher).toHaveAccessibleName('Feedback (Telegram)');
      if(width===390){
        const button=await launcher.boundingBox();
        const nav=await page.locator('.mobile-nav').boundingBox();
        expect(button!.y+button!.height).toBeLessThan(nav!.y);
      }
    }
  }
});

test('an invalid bot value cannot redirect a user to another origin',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.route('**/api/feedback/config',route=>route.fulfill({json:{bot:'example.invalid/bot'}}));
  await page.goto('/');
  await expect(page.getByRole('button',{name:'Начать настройку'})).toBeVisible();
  await expect(page.locator('.feedback-launcher,.feedback-dialog')).toHaveCount(0);
});

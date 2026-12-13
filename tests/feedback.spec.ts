import {test,expect} from '@playwright/test';
import {seedSyntheticProfile} from './controls-helpers';

test('offline feedback on Welcome stays local and the dialog restores focus',async({page,context})=>{
  await page.setViewportSize({width:390,height:844});
  await context.grantPermissions(['clipboard-write','clipboard-read']);
  const posts:string[]=[];
  await page.route('**/api/feedback/**',route=>{
    if (route.request().method()!=='GET')posts.push(route.request().url());
    return route.fulfill({json:{bot:null}});
  });
  await page.goto('/');
  const launcher=page.locator('button.feedback-launcher');
  await launcher.click();
  const dialog=page.locator('dialog.feedback-dialog');
  await expect(dialog).toBeVisible();
  await dialog.locator('select').selectOption('2');
  await dialog.locator('textarea').fill('Включить поиск');
  await dialog.getByRole('button',{name:'Скопировать обращение'}).click();
  await expect(dialog.getByRole('status')).toHaveText('Скопировано');
  // Native Windows clipboards use CRLF.
  expect((await page.evaluate(()=>navigator.clipboard.readText())).replaceAll('\r\n','\n')).toBe('Идея функции\n\nВключить поиск');
  expect(posts).toHaveLength(0);
  await page.keyboard.press('Escape');
  await expect(launcher).toBeFocused();
  await launcher.click();
  await expect(dialog.locator('textarea')).toHaveValue('');
  expect(await dialog.evaluate(dialog=>dialog.scrollWidth <= dialog.clientWidth)).toBe(true);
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
  await page.locator('button.feedback-launcher').click();
  await expect(page.locator('dialog.feedback-dialog')).toBeVisible();
  await expect(page.locator('a.feedback-launcher')).toHaveCount(0);
  expect(await page.locator('dialog.feedback-dialog').evaluate(e=>getComputedStyle(e).animationName)).toBe('none');
});

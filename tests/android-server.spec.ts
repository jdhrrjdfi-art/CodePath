import {test,expect} from '@playwright/test';
import {seedSyntheticProfile} from './controls-helpers';
test('Android shared-server mode does not present blocked Google sign-in as working',async({browser})=>{
 const context=await browser.newContext({userAgent:'Mozilla/5.0 CodePathAndroidRemote/1'}),page=await context.newPage();let googleRequests=0;
 try{
   await seedSyntheticProfile(page);
   await page.route('https://accounts.google.com/**',route=>{googleRequests++;return route.abort();});
   await page.route('**/api/accounts/**',route=>route.fulfill({json:route.request().url().endsWith('/config')?{configured:true,clientId:'123456789-test.apps.googleusercontent.com',emailConfigured:true}:{user:null,csrf:null}}));
   await page.goto('/#/settings');await page.reload();
   await expect(page.getByRole('status').filter({hasText:'В этой APK вход Google ещё не подключён'}).first()).toBeVisible();
   await page.getByRole('button',{name:'Войти по почте',exact:true}).first().click();
   await expect(page.getByRole('textbox',{name:'Твоя почта',exact:true})).toBeVisible();
   expect(googleRequests).toBe(0);
 }finally{await context.close();}
});

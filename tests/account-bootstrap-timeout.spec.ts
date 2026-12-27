import {expect, test} from '@playwright/test';
import {seedSyntheticProfile} from './controls-helpers';

test.use({serviceWorkers:'block'});

test('stalled account discovery unlocks retry and recovers the existing session', async ({page, context, baseURL}) => {
  const origin=new URL(baseURL!).origin;
  let stall=false, recover=false, reads=0, held=0;
  let release!:()=>void;
  const gate=new Promise<void>(resolve=>{release=resolve;});
  await context.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin)return route.abort();
    if(url.pathname==='/api/accounts/config')return route.fulfill({json:{configured:true,emailConfigured:true}});
    if(url.pathname==='/api/accounts/me'){
      reads++;
      const stale=stall&&!recover;
      if(stale){held++; await gate;}
      const user=recover&&!stale?{id:'returning',username:'Returning',admin:false}:null;
      return route.fulfill({json:{user,csrf:user?'fixture':null}}).catch(()=>{});
    }
    if(url.pathname==='/api/accounts/progress')return route.fulfill({json:{progress:{version:1,completed:{},attempts:[],lessonLearning:{},lessonPractice:{}},state:null,stateRevision:0}});
    if(url.pathname.startsWith('/api/'))return route.fulfill({json:{}});
    return route.continue();
  });
  try{
    await seedSyntheticProfile(page);
    stall=true;
    await page.goto('/#/progress');
    await expect.poll(()=>held).toBeGreaterThan(0);
    const trigger=page.locator('.topbar button.profile-identity');
    await expect(trigger).toBeVisible({timeout:16000});
    await trigger.click();
    const dialog=page.getByRole('dialog');
    await expect(dialog.getByRole('alert')).toHaveText('Сервис аккаунтов временно недоступен');
    const before=reads;recover=true;
    await dialog.getByRole('button',{name:'Повторить подключение',exact:true}).click();
    await expect.poll(()=>reads).toBeGreaterThan(before);
    await expect(trigger).toContainText('Returning');
    release();
    await expect(trigger).toContainText('Returning');
  }finally{release();}
});

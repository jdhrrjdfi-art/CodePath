import {expect,test} from '@playwright/test';
import {seedSyntheticProfile} from './controls-helpers';
import {readStoredProfile} from './onboarding-helpers';

test('a setting saved in an older tab cannot erase days of recorded study time',async({page,context,baseURL})=>{
  const origin=new URL(baseURL!).origin;
  await context.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin)return route.abort();
    if(url.pathname.startsWith('/api/'))return route.fulfill({json:{configured:false,available:false,user:null,csrf:null}});
    return route.continue();
  });
  await seedSyntheticProfile(page,{theme:'dark'});
  const stale=await context.newPage();
  await stale.goto('/#/settings');
  const light=stale.locator('.theme-option').filter({hasText:'Светлая'});
  await expect(light).toBeVisible();
  const days={'2026-12-17':900,'2026-12-18':45};
  await page.evaluate(async days=>{
    const {loadProfile,saveLearningProfile}=await import('/src/storage/database.ts');
    const profile=(await loadProfile())!;
    await saveLearningProfile({...profile,activeLearningSeconds:days});
  },days);
  await light.click();
  await expect.poll(async()=>(await readStoredProfile(page)).settings.theme).toBe('light');
  expect((await readStoredProfile(page)).activeLearningSeconds).toEqual(days);
});

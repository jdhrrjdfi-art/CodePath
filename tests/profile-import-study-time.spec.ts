import {expect,test} from '@playwright/test';
import {seedSyntheticProfile} from './controls-helpers';
import {readStoredProfile} from './onboarding-helpers';

test('history import retains device study time across legacy, overlapping and repeated backups',async({page,baseURL})=>{
  const origin=new URL(baseURL!).origin;
  await page.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin)return route.abort();
    if(url.pathname.startsWith('/api/'))return route.fulfill({json:{configured:false,user:null}});
    return route.continue();
  });
  const history=await seedSyntheticProfile(page,{interfaceLanguage:'en'});
  const device={'2026-10-10':180,'2026-10-11':360,'2026-10-12':60};
  await page.evaluate(async seconds=>{
    const {loadProfile,saveProfile}=await import('/src/storage/database.ts');
    await saveProfile({...await loadProfile(),activeLearningSeconds:seconds});
  },device);
  await page.reload();
  const upload=async(data:unknown)=>{
    const input=page.locator('input[type=file][accept=".json,application/json"]');
    await Promise.all([page.waitForEvent('load'),input.setInputFiles({name:'synthetic.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))})]);
    await expect(page.getByRole('heading',{name:'Your workspace',exact:true})).toBeVisible();
    return (await readStoredProfile(page)).activeLearningSeconds;
  };
  const legacy={...history};
  delete legacy.activeLearningSeconds;
  expect(await upload(legacy)).toEqual(device);
  const overlapping={...legacy,activeLearningSeconds:{'2026-10-11':200,'2026-10-12':120,'2026-10-13':420}};
  const expected={...device,'2026-10-12':120,'2026-10-13':420};
  expect(await upload(overlapping)).toEqual(expected);
  expect(await upload(overlapping)).toEqual(expected);
  // A bad counter cannot turn the union into NaN and partially replace the profile.
  const damaged={...legacy,activeLearningSeconds:{'2026-10-11':'broken'}};
  await page.locator('input[type=file][accept=".json,application/json"]').setInputFiles({
    name:'invalid.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(damaged))
  });
  await expect(page.getByRole('alert').filter({hasText:'Invalid history file'})).toBeVisible();
  expect((await readStoredProfile(page)).activeLearningSeconds).toEqual(expected);
});

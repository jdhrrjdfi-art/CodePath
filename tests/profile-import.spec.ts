import {test,expect} from '@playwright/test';
import {mockAiSetup} from './onboarding-helpers';
test.beforeEach(async({page})=>{await mockAiSetup(page);});
test('a guest imports a legacy history file and restores settings without importing account access',async({page})=>{
  await page.route('**/api/accounts/**',route=>route.fulfill({json:{configured:false}}));
  await page.goto('/#/settings');
  const value={version:1,completed:{'hello-web':'2026-10-24T12:00:00Z'},attempts:[{lessonId:'hello-web',at:'2026-10-24T12:00:00Z',passed:true,failedTests:[]}],settings:{theme:'light',interfaceLanguage:'en',fontSize:20,wordWrap:false,demoAccount:true,cloudSyncAccountId:'forged-account'},aiConsent:{enabled:true,at:'2026-10-24T12:00:00Z'}};
  const refreshed=page.waitForEvent('load');
  await page.locator('input[type=file][accept=".json,application/json"]').setInputFiles({name:'codepath-progress.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(value))});
  await refreshed;
  await expect(page.locator('html')).toHaveAttribute('data-theme','light');
  await expect(page.locator('html')).toHaveAttribute('lang','en');
  const stored=await page.evaluate(()=>new Promise<Record<string,unknown>>(resolve=>{
    const request=indexedDB.open('codepath-ai');request.onsuccess=()=>{const db=request.result,get=db.transaction('profile').objectStore('profile').get('local');get.onsuccess=()=>{resolve(get.result);db.close();};};
  }));
  const settings=stored.settings as Record<string,unknown>;
  expect(settings.fontSize).toBe(20);expect(settings.demoAccount).toBeUndefined();expect(settings.cloudSyncAccountId).toBeUndefined();expect((stored.aiConsent as {enabled?:boolean}|undefined)?.enabled).not.toBe(true);
  expect(stored.completed).toEqual(Object.fromEntries(Object.entries(value.completed).map(([id, at])=>[id,new Date(at).toISOString()])));
  const attempts=stored.attempts as typeof value.attempts;
  expect(attempts.map(attempt=>({...attempt,at:new Date(attempt.at).toISOString()}))).toEqual(value.attempts.map(attempt=>({...attempt,at:new Date(attempt.at).toISOString()})));
});

test('an invalid history file leaves the guest profile unchanged',async({page})=>{
  await page.route('**/api/accounts/**',route=>route.fulfill({json:{configured:false}}));
  await page.goto('/#/settings');
  await page.locator('input[type=file][accept=".json,application/json"]').setInputFiles({name:'broken.json',mimeType:'application/json',buffer:Buffer.from('{"broken":true}')});
  await expect(page.getByRole('alert')).toHaveText('Это не файл истории CodePath');
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
});

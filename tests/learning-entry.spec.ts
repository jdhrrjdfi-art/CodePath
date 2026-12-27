import {expect,test} from '@playwright/test';
import {seedSyntheticProfile} from './controls-helpers';

for(const entry of ['home-advice-card','path-personal-program','interest-home-card']){
  test('one canonical Python request via '+entry,async({page})=>{
    const requests:string[]=[];
    await page.route('**/api/tutor/status*',route=>route.fulfill({json:{available:true,session:'synthetic-session',providerKind:'cloud'}}));
    await page.route('**/api/tutor/jobs/*',route=>{
      const req=route.request();
      if(req.method()==='POST')requests.push(req.postDataJSON().learningRequest.subject.key);
      return route.fulfill({status:202,json:{state:'generating',id:req.url().split('/').at(-1)}});
    });
    await seedSyntheticProfile(page);
    await page.goto(entry==='path-personal-program'?'/#/learn':'/#/');
    const action=page.locator('.'+entry).filter({hasText:'Python'}).getByRole('button',{name:'Продолжить обучение'});
    await action.click();
    await expect.poll(()=>requests).toEqual(['python']);
    await page.goto('/#/learn');
    await expect(page.locator('.path-personal-program .generation-progress')).toBeVisible();
    await expect(page.locator('.path-personal-program').getByRole('button',{name:'Продолжить обучение'})).toBeDisabled();
    expect(requests).toEqual(['python']);
  });
}
test('uses local recommendations when AI advice fails and can refresh with AI',async({page})=>{
  let count=0;
  await page.route('**/api/tutor/status*',route=>route.fulfill({json:{available:true,session:'synthetic-session',providerKind:'cloud'}}));
  await page.route('**/api/tutor',route=>{
    const [choice]=route.request().postDataJSON().adviceRequest.candidates;
    return ++count===1?route.fulfill({status:503,json:{}}):route.fulfill({json:{source:'external-model',providerKind:'cloud',advice:[{id:choice.id,reason:'Повтори вывод текста'}]}});
  });
  await seedSyntheticProfile(page);
  await page.evaluate(async()=>{
    const {loadProfile,saveProfile}=await import('/src/storage/database.ts');
    const profile=(await loadProfile())!;
    profile.aiSetup={mode:'api',modelId:'qwen3-4b-q4km',api:{provider:'cloudflare',model:'test',accountId:'',apiBase:''}};
    await saveProfile(profile);
  });
  await page.goto('/#/');
  await page.locator('.advice-refresh').click();
  await expect.poll(() => count).toBe(1);
  await expect(page.locator('.home-advice-card')).toHaveCount(3);
  await expect(page.locator('.home-advice')).not.toContainText('Повтори вывод текста');
  await page.locator('.advice-refresh').click();
  await expect(page.locator('.home-advice')).toContainText('Повтори вывод текста');
  await expect(page.locator('.home-advice-card')).toHaveCount(3);
  expect(count).toBe(2);
});

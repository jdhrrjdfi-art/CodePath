import {test,expect} from '@playwright/test';
import {seedSyntheticProfile} from './controls-helpers';
import {readStoredProfile} from './onboarding-helpers';

test('dismissing every suggestion cycles the eligible deck and survives reload', async ({page})=>{
  await page.setViewportSize({width:390,height:844});
  await seedSyntheticProfile(page);
  await page.goto('/#/');
  const cards=page.locator('.home-advice-card');
  const settings=cards.filter({has:page.locator('a[href^="#/settings"]')});
  const titles=()=>cards.locator('h3').allTextContents();
  await expect(cards).toHaveCount(3);
  for(let n=0;n<14;n++){
    const target=n%2===0?cards.first():settings.first();
    const skipped=await target.locator('h3').innerText();
    await target.locator('.advice-dismiss').click();
    await expect.poll(titles).not.toContain(skipped);
    await expect(cards).toHaveCount(3);
    await expect(settings).toHaveCount(2);
    expect(new Set(await titles()).size).toBe(3);
  }
  await expect.poll(async()=>(await readStoredProfile(page)).settings.dismissedRecommendations?.length).toBeGreaterThan(5);
  const before=await titles();
  await page.reload();
  await expect.poll(titles).toEqual(before);
  await expect(page.locator('.advice-refresh')).toBeEnabled();
});

test('learning recommendations persist preferences and affect the next request',async({page})=>{
  await page.route('**/api/tutor/status*',r=>r.fulfill({json:{available:true,session:'mock-session',providerKind:'cloud'}}));
  const requests:Array<{learningRequest:{style:string},revisionNote:string}>=[];
  await page.route('**/api/tutor/jobs/*',route=>{
    const r=route.request();
    if(r.method()==='POST')requests.push(r.postDataJSON());
    return route.fulfill({status:202,json:{id:r.url().split('/').at(-1),state:'generating'}});
  });
  await seedSyntheticProfile(page);
  for(const [key,value] of [['study-style','concise'],['lesson-length','15']]){
    await page.goto('/#/');
    await page.locator('.home-advice-card a[href="#/settings?section='+key+'"]').click();
    const section=page.locator('#settings-'+key);
    await expect(section).toBeInViewport();
    await expect.poll(async()=>{
      const box=await section.boundingBox();
      return Math.abs(box!.y+box!.height/2-(await page.evaluate(()=>innerHeight))/2);
    }).toBeLessThan(100);
    await section.getByRole('combobox').click();
    await page.locator('[role=option][data-value="'+value+'"]').click();
    await expect.poll(async()=>{const p=await readStoredProfile(page);return String(key==='study-style'?p.settings.studyStyle:p.settings.lessonMinutes)}).toBe(value);
  }
  await page.reload();
  await page.goto('/#/');
  await page.locator('.interest-home-card').first().getByRole('button',{name:'Продолжить обучение'}).click();
  await expect.poll(()=>requests.length).toBe(1);
  expect(requests[0].learningRequest.style).toBe('concise');
  expect(JSON.parse(requests[0].revisionNote).targetMinutesPerLesson).toBe(15);
});

test('legacy explored settings rotate and failed refresh falls back to actual attempts',async({page})=>{
  await page.route('**/api/tutor/status*',r=>r.fulfill({json:{available:true,session:'synthetic-session',providerKind:'cloud'}}));
  let attempts=0;
  await page.route('**/api/tutor',r=>{
    attempts=r.request().postDataJSON().adviceRequest.facts[0]?.attempts;
    return r.fulfill({status:503,json:{}});
  });
  await seedSyntheticProfile(page);
  await page.evaluate(async()=>{
    const {loadProfile,saveProfile}=await import('/src/storage/database.ts');
    const profile=(await loadProfile())!;
    profile.aiSetup={mode:'api',modelId:'qwen3-4b-q4km',api:{provider:'cloudflare',model:'auto',accountId:'',apiBase:''}};
    const keys=['study-style','lesson-length','custom-accent','custom-background','fonts','motion'];
    Object.assign(profile.settings,{studyStyle:'concise',lessonMinutes:15,exploredFeatures:keys,
      dismissedSuggestions:keys,dismissedRecommendations:keys.map(key=>'feature:'+key)});
    profile.attempts=[{lessonId:'python-first-program',at:new Date().toISOString(),passed:false,failedTests:[]}];
    await saveProfile(profile);
  });
  await page.goto('/#/');
  const cards=page.locator('.home-advice-card'),settings=cards.filter({has:page.locator('a[href^="#/settings"]')});
  for(let i=0;i<5;i++){
    await expect(settings).toHaveCount(2);
    const title=await settings.first().locator('h3').innerText();
    await settings.first().locator('.advice-dismiss').click();
    await expect(settings).not.toContainText([title]);
  }
  await page.locator('.advice-refresh').click();
  await expect.poll(()=>attempts).toBe(1);
  await expect(cards).toHaveCount(3);
  await expect(page.locator('.home-advice')).not.toContainText('Не удалось');
});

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

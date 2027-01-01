import {test,expect} from '@playwright/test';
import {seedSyntheticProfile} from './controls-helpers';
import {readStoredProfile} from './onboarding-helpers';

test('cross hides settings permanently, exhausting the deck keeps the study card', async ({page})=>{
  await page.setViewportSize({width:390,height:844});
  await seedSyntheticProfile(page);
  await page.goto('/#/');
  const cards=page.locator('.home-advice-card:not([inert])');
  const settings=cards.filter({has:page.locator('a[href^="#/settings"]')});
  await expect(settings).toHaveCount(2);
  const hidden=new Set<string>();
  const study=cards.locator('.home-advice-title h3');
  const initial=await study.innerText();
  await settings.evaluateAll(rows=>Promise.allSettled(rows.flatMap(row=>row.getAnimations().map(a=>a.finished))));
  for(let left=3;left>=0;left--){
    const row=settings.first();
    const title=await row.locator('h3').innerText();
    await row.locator('.advice-dismiss').scrollIntoViewIfNeeded();
    const neighbour=()=>settings.nth(1).evaluate(n=>({id:n.getAttribute('data-advice-group'),y:n.getBoundingClientRect().top-n.parentElement!.getBoundingClientRect().top}));
    const other=left>=2 ? await neighbour() : null;
    hidden.add(title);
    await row.locator('.advice-dismiss').click();
    await expect(page.locator('.home-advice-card[inert]')).toHaveCount(0);
    await expect(settings).toHaveCount(Math.min(2,left));
    const titles=await settings.locator('h3').allTextContents();
    expect(titles.filter(t=>hidden.has(t))).toEqual([]);
    if(other) {
      const after=await neighbour();
      expect(after.id).toBe(other.id);
      expect(Math.abs(after.y-other.y)).toBeLessThan(2);
    }
    await expect(study).toHaveText(initial);
  }
  expect(hidden.size).toBe(4);
  await expect.poll(async()=>(await readStoredProfile(page)).settings.dismissedSuggestions?.length).toBe(4);
  await page.reload();
  await expect(cards).toHaveCount(1);
  await expect(settings).toHaveCount(0);
  await expect(page.locator('.advice-refresh')).toBeEnabled();
  for(let n=0;n<7;n++){
    const skipped=await study.innerText();
    await cards.first().locator('.advice-dismiss').click();
    await expect(study).not.toHaveText(skipped);
    await expect(settings).toHaveCount(0);
  }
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

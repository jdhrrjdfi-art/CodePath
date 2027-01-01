import {test,expect} from '@playwright/test';
import {seedSyntheticProfile} from './controls-helpers';
import {readStoredProfile} from './onboarding-helpers';

test('dismissed settings rotate after alternatives without moving their neighbour', async ({page})=>{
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
  for(let step=0;step<8;step++){
    const index=step%2;
    const row=settings.nth(index);
    const title=await row.locator('h3').innerText();
    await row.locator('.advice-dismiss').scrollIntoViewIfNeeded();
    const neighbour=()=>settings.nth(1-index).evaluate(n=>({id:n.getAttribute('data-advice-group'),y:n.getBoundingClientRect().top-n.parentElement!.getBoundingClientRect().top}));
    const other=await neighbour();
    hidden.add(title);
    await row.locator('.advice-dismiss').click();
    await expect(page.locator('.home-advice-card[inert]')).toHaveCount(0);
    await expect(settings).toHaveCount(2);
    const titles=await settings.locator('h3').allTextContents();
    expect(titles).not.toContain(title);
    expect(new Set(titles).size).toBe(2);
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
  await expect(cards).toHaveCount(3);
  await expect(settings).toHaveCount(2);
  await expect(page.locator('.advice-refresh')).toBeEnabled();
  for(let n=0;n<7;n++){
    const skipped=await study.innerText();
    await cards.first().locator('.advice-dismiss').click();
    await expect(study).not.toHaveText(skipped);
    await expect(settings).toHaveCount(2);
  }
});

test('settings recommendation opens the background chooser and saves the selected background',async({page})=>{
  await seedSyntheticProfile(page);
  await page.goto('/#/');
  await page.locator('.home-advice-card a[href="#/settings?section=custom-background"]').click();
  const section=page.locator('#settings-custom-background');
  await expect(section).toBeInViewport();
  const choice=section.locator('.background-option[aria-pressed=false]').first();
  const index=await choice.evaluate(el=>Array.from(el.parentElement!.children).indexOf(el));
  await choice.click();
  await page.reload();
  await expect(section.locator('.background-option').nth(index)).toHaveAttribute('aria-pressed','true');
});

test('saved learning preferences from earlier profiles affect the next request',async({page})=>{
  await page.route('**/api/tutor/status*',r=>r.fulfill({json:{available:true,session:'mock-session',providerKind:'cloud'}}));
  const requests:Array<{learningRequest:{style:string},revisionNote:string}>=[];
  await page.route('**/api/tutor/jobs/*',route=>{
    const r=route.request();
    if(r.method()==='POST')requests.push(r.postDataJSON());
    return route.fulfill({status:202,json:{id:r.url().split('/').at(-1),state:'generating'}});
  });
  await seedSyntheticProfile(page);
  await page.evaluate(async()=>{
    const {loadProfile,saveProfile}=await import('/src/storage/database.ts');
    const profile=(await loadProfile())!;
    profile.settings.studyStyle='concise';
    profile.settings.lessonMinutes=15;
    await saveProfile(profile);
  });
  await expect.poll(async()=>{
    const {settings}=await readStoredProfile(page);
    return [settings.studyStyle,settings.lessonMinutes];
  }).toEqual(['concise',15]);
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

import {test,expect} from '@playwright/test';
import {seedSyntheticProfile} from './controls-helpers';
import {readStoredProfile} from './onboarding-helpers';
import {curriculum,learningRequest,activityMaterial} from './dynamic-fixtures.mjs';

for (const width of [360,1280]) test('guest identity opens an anchored menu at '+width,async({page})=>{
  await page.setViewportSize({width,height:844});
  await page.route('**/api/accounts/config',r=>r.fulfill({json:{configured:true,clientId:'',emailConfigured:true}}));
  await page.route('**/api/accounts/me',r=>r.fulfill({json:{user:null,csrf:null}}));
  await seedSyntheticProfile(page);
  await page.goto('/#/');
  await page.locator('.profile-identity').click();
  const menu=page.locator('.account-profile-popover');
  await expect(menu).toBeVisible();
  await expect(menu).not.toHaveClass(/account-guest-screen/);
  const bounds=await menu.boundingBox();
  expect(bounds!.width).toBeLessThanOrEqual(Math.min(420,width));
  expect(bounds!.y).toBeGreaterThanOrEqual(0);
  await expect(menu.getByRole('button',{name:'Войти',exact:true})).toHaveCount(0);
  await expect(menu.getByRole('button',{name:'Регистрация',exact:true})).toHaveCount(0);
  await menu.getByRole('button',{name:'Войти по почте',exact:true}).click();
  await expect(page.getByRole('dialog').getByRole('heading',{name:'Войти по почте',exact:true})).toBeVisible();
  await expect(page.getByRole('dialog').getByRole('textbox',{name:'Твоя почта'})).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).not.toBeVisible();
});

test('onboarding back returns to the previous step with choices intact',async({page})=>{
  await page.goto('/#/onboarding?welcome=1');
  await page.locator('.startup-experience').waitFor({state:'detached'});
  await page.getByRole('button',{name:'Начать настройку'}).click();
  await page.getByRole('button',{name:/Группа: Веб-разработка/}).click();
  await page.getByRole('button',{name:'Продолжить',exact:true}).click();
  await page.getByRole('button',{name:'JavaScript',exact:true}).click();
  await page.getByRole('button',{name:'Продолжить',exact:true}).click();
  await page.getByRole('button',{name:'Назад',exact:true}).click();
  await expect(page.getByRole('button',{name:'JavaScript',exact:true})).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:'Назад',exact:true}).click();
  await expect(page.getByRole('button',{name:/Группа: Веб-разработка/})).toHaveAttribute('aria-pressed','true');
});

test('unconfigured feedback and billing do not advertise unavailable actions',async({page})=>{
  await page.route('**/api/feedback/config',r=>r.fulfill({json:{bot:null}}));
  await seedSyntheticProfile(page);
  await page.goto('/#/');
  await expect(page.locator('.feedback-launcher')).toHaveCount(0);
  await expect(page.locator('.pro-sidebar-trigger')).toHaveCount(0);
  await expect(page.locator('.nav-caption')).toHaveCount(0);
});

test('configured feedback links directly to the real bot',async({page})=>{
  await page.route('**/api/feedback/config',r=>r.fulfill({json:{bot:'CodePath_test_bot'}}));
  await seedSyntheticProfile(page);
  await page.evaluate(async()=>{
    const {loadProfile,saveProfile}=await import('/src/storage/database.ts');
    const profile=(await loadProfile())!;
    profile.settings.interfaceLanguage='en';
    await saveProfile(profile);
  });
  await page.goto('/#/');
  await expect(page.getByRole('link',{name:'Feedback (Telegram)'})).toHaveAttribute('href','https://t.me/CodePath_test_bot?start=cp_en');
});

test('unselected web course is absent from every local recommendation rotation',async({page})=>{
  await seedSyntheticProfile(page);
  await page.evaluate(async()=>{
    const {loadProfile,saveProfile}=await import('/src/storage/database.ts');
    const p=(await loadProfile())!;
    p.learningPreferences!.interests=[{kind:'language',languageId:'javascript'}];
    p.selectedCourseId='web-workshop';
    await saveProfile(p);
  });
  await page.goto('/#/');
  for(let n=0;n<6;n++){
    const cards=page.locator('.home-advice-card');
    await expect(cards).toHaveCount(3);
    await expect(cards).not.toContainText(['Веб-практикум']);
    await cards.first().locator('.advice-dismiss').click();
  }
  expect((await readStoredProfile(page)).learningPreferences!.interests).toEqual([{kind:'language',languageId:'javascript'}]);
});

test('first setup enables the default server on completion without a second connect action',async({page})=>{
  await page.route('**/api/tutor/status*',r=>r.fulfill({json:{available:true,session:'mock-session',providerKind:'cloud'}}));
  await page.goto('/');
  await page.getByRole('button',{name:'Начать настройку'}).click();
  await page.getByRole('button',{name:/Веб-разработка/}).click();
  await page.getByRole('button',{name:'Продолжить',exact:true}).click();
  await page.getByRole('button',{name:'Python',exact:true}).click();
  await expect(page.locator('button[data-interest^="language:"]').first()).toHaveAttribute('data-interest','language:python');
  await page.getByRole('button',{name:'Продолжить',exact:true}).click();
  await page.getByRole('button',{name:'Завершить настройку',exact:true}).click();
  await expect(page.locator('.app-shell')).toBeVisible();
  const profile=await readStoredProfile(page);
  expect(profile.aiSetup?.api?.provider).toBe('cloudflare');
  expect(profile.aiConsent?.enabled).toBe(true);
});

test('English lessons do not silently reuse a saved Russian program',async({page})=>{
  await page.route('**/api/tutor/status*',r=>r.fulfill({json:{available:true,session:'mock-session',providerKind:'cloud'}}));
  const requests:any[]=[];
  await page.route('**/api/tutor/jobs/*',r=>{
    if(r.request().method()==='POST')requests.push(r.request().postDataJSON());
    return r.fulfill({status:202,json:{id:r.request().url().split('/').at(-1),state:'generating'}});
  });
  await seedSyntheticProfile(page);
  await page.evaluate(async({curriculum,learningRequest,content})=>{
    const {loadProfile,saveProfile}=await import('/src/storage/database.ts');
    const p=(await loadProfile())!,at=new Date().toISOString();
    p.settings.interfaceLanguage='en';
    p.aiSetup={mode:'api',modelId:'qwen3-4b-q4km',api:{provider:'cloudflare',model:'auto',accountId:'',apiBase:''}};
    const {preflightMaterial}=await import('/src/learning/dynamic-runtime.ts');
    const validation=await preflightMaterial(content,true,{signal:AbortSignal.timeout(60000)});
    p.dynamicLearning={version:1,materials:{'ru-material':{id:'ru-material',createdAt:at,providerKind:'cloud',content,validation}},
      programs:{'saved-ru':{id:'saved-ru',createdAt:at,providerKind:'cloud',request:learningRequest,proposal:curriculum,
        accepted:{at,curriculum},materials:{'rectangle-area':'ru-material'},progress:{}}}};
    await saveProfile(p);
  },{curriculum,learningRequest,content:activityMaterial()});
  await page.goto('/#/learn');
  await expect(page.locator('.path-personal-program .path-now')).toBeVisible();
  await expect(page.locator('.path-personal-program .path-now h3')).toHaveText('Lessons 1');
  await page.locator('.path-personal-program summary').click();
  await expect(page.locator('.path-personal-program .path-module-lessons li')).toHaveCount(curriculum.nodes.length);
  await expect(page.getByRole('link',{name:'Saved lessons'})).toHaveCount(0);
  await page.goto('/#/studio/saved-ru/rectangle-area');
  await expect(page.getByRole('heading',{name:'Lesson language',exact:true})).toBeVisible();
  await expect(page.locator('.dynamic-theory')).toHaveCount(0);
  await page.getByRole('link',{name:'Read original'}).click();
  await expect(page.getByRole('heading',{name:'Что такое площадь'})).toBeVisible();
  await page.goto('/#/studio/saved-ru/rectangle-area');
  await page.getByRole('button',{name:'Continue learning',exact:true}).click();
  await expect.poll(()=>requests.length).toBe(1);
  expect(requests[0].learningRequest.locale).toBe('en');
  expect(requests[0].learningRequest.subject.key).toBe('python');
  expect((await readStoredProfile(page)).dynamicLearning!.programs['saved-ru'].request.locale).toBe('ru');
});

for (const width of [360,390]) test('page bottom remains reachable when the mobile viewport grows at '+width,async({page})=>{
  await page.setViewportSize({width,height:720});
  await seedSyntheticProfile(page);
  await page.goto('/#/settings');
  const last=page.locator('.settings-page h2').last();
  await last.scrollIntoViewIfNeeded();
  await page.setViewportSize({width,height:844});
  await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
  await expect(last).toBeInViewport();
  expect(await page.evaluate(()=>document.scrollingElement===document.documentElement)).toBe(true);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
});

test('Welcome uses its own light scene and resumes the saved wallpaper after entry',async({page})=>{
  await page.goto('/');
  const canvas=page.locator('.app-backdrop-canvas');
  await expect(page.locator('.welcome-space>span')).toHaveCount(3);
  await expect(canvas).toHaveAttribute('data-animation','still');
  await expect(page.locator('.app-backdrop')).toHaveCSS('visibility','hidden');
  await page.getByRole('button',{name:'Начать настройку'}).click();
  await expect(canvas).toHaveAttribute('data-animation','running');
  await expect(page.locator('.app-backdrop')).toHaveCSS('visibility','visible');
  expect(await page.evaluate(()=>document.documentElement.hasAttribute('data-welcome-scene'))).toBe(false);
});

test('reduced motion keeps the Welcome light scene still',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto('/');
  await expect(page.getByRole('button',{name:'Начать настройку'})).toBeVisible();
  expect(await page.locator('.welcome-space>span').evaluateAll(items=>items.flatMap(item=>item.getAnimations()).length)).toBe(0);
});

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

test('onboarding keeps provider controls separate and advances without a back button',async({page})=>{
  await page.goto('/#/onboarding?welcome=1');
  await page.locator('.startup-experience').waitFor({state:'detached'});
  await page.getByRole('button',{name:'Начать настройку'}).click();
  await page.getByRole('button',{name:/Группа: Веб-разработка/}).click();
  await page.getByRole('button',{name:'Продолжить',exact:true}).click();
  await page.getByRole('button',{name:'JavaScript',exact:true}).click();
  await page.getByRole('button',{name:'Продолжить',exact:true}).click();
  await expect(page.getByRole('button',{name:'Назад',exact:true})).toHaveCount(0);
  await expect(page.getByRole('link',{name:'Настройки',exact:true})).toHaveCount(0);
  await expect(page.locator('.ai-setup-option')).toHaveCount(2);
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

test('Welcome keeps the code scene through all setup steps and restores the wallpaper on exit',async({page})=>{
  await page.goto('/');
  const canvas=page.locator('.app-backdrop-canvas');
  const sheet = page.locator('.welcome-drift canvas');
  await expect(sheet).toBeVisible();
  await expect(page.locator('.welcome-motion')).toHaveCount(0);
  const frames = await sheet.evaluate(element => {
    const path = element.getAnimations()[0];
    path.pause();
    const samples = [.05, .28, .33, .38, .61, .71, .94].map(progress => {
      path.currentTime = Number(path.effect!.getTiming().duration) * progress;
      const {x, y} = element.getBoundingClientRect();
      return {x, y, opacity: Number(getComputedStyle(element).opacity)};
    });
    path.play();
    return samples;
  });
  expect(frames[1].x).toBeCloseTo(frames[0].x);
  expect(frames[1].y).toBeLessThan(frames[0].y);
  expect(frames[2].opacity).toBeLessThan(.01);
  expect(frames[4].x).toBeGreaterThan(frames[3].x);
  expect(frames[4].y).toBeLessThan(frames[3].y);
  expect(frames[6].x).toBeLessThan(frames[5].x);
  expect(frames[6].y).toBeLessThan(frames[5].y);
  const theme = page.getByRole('button', {name:'Включить светлую тему'});
  await expect(theme).toHaveCSS('border-radius','15px');
  await expect(page.locator('.entry-snow i').first()).toHaveCSS('animation-name','entry-snowfall');
  const start = page.getByRole('button', {name:'Начать настройку'});
  for (const button of [theme, start]) {
    const box = (await button.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height - 1);
    const stable = await button.evaluate(async node => {
      const y = node.getBoundingClientRect().y;
      for (let i = 0; i < 16; i++) {
        await new Promise(requestAnimationFrame);
        if (!node.matches(':hover') || Math.abs(node.getBoundingClientRect().y-y) > .1) return false;
      }
      return true;
    });
    expect(stable).toBe(true);
  }
  await theme.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme','light');
  await expect(page.locator('.palette-surface')).toHaveCount(0);
  await expect(page.getByRole('button', {name:'Включить тёмную тему'})).toBeVisible();
  await expect(canvas).toHaveAttribute('data-animation','still');
  await expect(page.locator('.app-backdrop')).toHaveCSS('visibility','hidden');
  const original = await sheet.elementHandle();
  await page.route('**/api/tutor/status?model=auto&routes=1', route => route.fulfill({json:{available:false}}));
  await start.click();
  const main = page.locator('main.setup-main');
  const next = main.locator('.setup-actions-inner button');
  await expect(main).toHaveAttribute('data-step','groups');
  await expect(main.locator('.welcome-monogram canvas[data-ready]')).toBeVisible();
  await main.locator('.language-group-card').first().click();
  await next.click();
  await expect(main).toHaveAttribute('data-step','interests');
  await expect(main.locator('.interest-option').last()).toBeInViewport();
  await main.locator('.interest-option').first().click();
  await next.click();
  await expect(main).toHaveAttribute('data-step','ai');
  await main.getByRole('radio',{name:/Через API/}).click();
  await expect(main.locator('.ai-settings-fields input')).toHaveCount(2);
  await expect(main.locator('.ai-setup-option .lucide-check, .ai-setup-choice')).toHaveCount(0);
  expect(await original!.evaluate(node => node.isConnected)).toBe(true);
  await expect(canvas).toHaveAttribute('data-animation','still');
  await expect(page.locator('.app-backdrop')).toHaveCSS('visibility','hidden');
  await page.goto('/#/settings?from=onboarding');
  await expect(canvas).toHaveAttribute('data-animation','running');
  await expect(page.locator('.app-backdrop')).toHaveCSS('visibility','visible');
  expect(await page.evaluate(()=>document.documentElement.hasAttribute('data-welcome-scene'))).toBe(false);
});

test('reduced motion keeps the Welcome code still',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto('/');
  await expect(page.getByRole('button',{name:'Начать настройку'})).toBeVisible();
  await expect(page.locator('.entry-snow')).toBeHidden();
  const mark = page.locator('.welcome-monogram canvas');
  await expect(mark).toHaveAttribute('data-ready','true');
  const capture = () => mark.evaluate(element => {
    element.dispatchEvent(new Event('palettecapture'));
    return (element as HTMLCanvasElement).toDataURL();
  });
  const still = await capture();
  await page.mouse.move(20,20);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  expect(await capture() === still).toBe(true);
  expect(await page.locator('.welcome-space *').evaluateAll(items=>items.flatMap(item=>item.getAnimations()).length)).toBe(0);
});

test('Welcome fits in English at 320px', async ({page}) => {
  await page.setViewportSize({width:320, height:640});
  await page.goto('/');
  await page.getByRole('button',{name:'EN - English'}).click();
  await expect(page.getByRole('heading',{name:'Where shall we start?'})).toBeVisible();
  const start = page.getByRole('button',{name:'Start setup'});
  await expect(start).toBeInViewport({ratio:1});
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await start.click();
  await expect(page.getByRole('heading',{name:'What do you want to master?'})).toBeVisible();
  await page.locator('.language-group-card').last().click();
  const next = page.getByRole('button',{name:'Continue'});
  await next.scrollIntoViewIfNeeded();
  await expect(next).toBeInViewport({ratio:1});
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test('Welcome mark follows the pointer and levels out after dragging', async ({page}) => {
  await page.goto('/');
  const mark = page.locator('.welcome-monogram canvas[data-ready]');
  await expect(mark).toHaveCSS('cursor','grab');
  const box = (await mark.boundingBox())!;
  const x = box.x + box.width/2, y = box.y + box.height/2;
  // Read the orientation submitted to WebGL. Scrolling code makes a whole-image
  // comparison change even when the model itself is standing still.
  const angles = () => mark.evaluate(async element => {
    await new Promise(requestAnimationFrame);
    const gl = (element as HTMLCanvasElement).getContext('webgl')!;
    const program = gl.getParameter(gl.CURRENT_PROGRAM);
    return Array.from(gl.getUniform(program,gl.getUniformLocation(program,'turn')!) as Float32Array);
  });
  const poll = (axis: number) => expect.poll(async () => (await angles())[axis], {intervals:[50,100,200]});
  await page.mouse.move(12,12);
  await poll(1).toBeLessThan(-.2);
  await page.mouse.move(x,y);
  await poll(1).toBeGreaterThan(.1);
  await page.mouse.down();
  await expect(mark).toHaveCSS('cursor','grabbing');
  await page.mouse.move(x-box.width, y+box.height*.65, {steps:8});
  const stop = await angles();
  expect(stop[1]).toBeCloseTo(-Math.PI/4,4);
  expect(stop[0]).toBeCloseTo(-Math.PI/4,4);
  await page.mouse.move(x,y-box.height*.75,{steps:4});
  expect((await angles())[0]).toBeCloseTo(Math.PI/4,4);
  await page.mouse.up();
  await expect(mark).toHaveCSS('cursor','grab');
  await poll(0).toBeCloseTo(-.13, 2);
  await poll(1).toBeGreaterThan(.16);
  await poll(1).toBeLessThan(-.16);
  expect((await angles())[0]).toBeCloseTo(-.13, 3);
  await page.mouse.move(x,y);
  await page.keyboard.down('Shift');
  await page.mouse.down();
  await page.mouse.move(x-box.width,y,{steps:5});
  expect((await angles())[2]).toBeCloseTo(-Math.PI/4,4);
  await page.mouse.up();
  await page.keyboard.up('Shift');
  await poll(2).toBeCloseTo(0, 2);
});

test('Welcome keeps the mark, snow and code moving through theme waves', async ({page}) => {
  await page.goto('/');
  const toggle = page.locator('.setup-header [data-palette-control]');
  const mark = page.locator('.welcome-monogram canvas[data-ready]');
  await expect(mark).toBeVisible();
  const moving = await mark.evaluate(async canvas => {
    const outgoing = new Promise<HTMLCanvasElement>(resolve => {
      canvas.addEventListener('palettemirror', e => resolve((e as CustomEvent).detail.target), {once:true});
    });
    document.querySelector<HTMLButtonElement>('.setup-header [data-palette-control]')!.click();
    const copy = await outgoing;
    const oldSheet = copy.closest('.onboarding-welcome')!.querySelector('.welcome-drift canvas')!;
    const liveSheet = document.querySelector('.welcome-drift canvas')!;
    const flake = document.querySelector('.entry-snow i')!;
    const frame = () => {
      const ctx = copy.getContext('2d')!;
      const pixels = ctx.getImageData(0,0,copy.width,copy.height).data;
      let checksum = 0;
      for (let i=0; i<pixels.length; i+=64) checksum = (checksum*31 + pixels[i])|0;
      return {code:oldSheet.getBoundingClientRect().y, live:liveSheet.getBoundingClientRect().y,
        snow:flake.getBoundingClientRect().y, checksum};
    };
    const a = frame();
    for (let i=0; i<8; i++) await new Promise(requestAnimationFrame);
    return {a, b:frame(), active:copy.isConnected, opacity:getComputedStyle(canvas.closest('.onboarding-welcome')!).opacity};
  });
  expect(moving.active).toBe(true);
  expect(moving.opacity).toBe('1');
  expect(moving.b.checksum).not.toBe(moving.a.checksum);
  expect(moving.b.code).toBeLessThan(moving.a.code);
  expect(moving.b.code).toBeCloseTo(moving.b.live, 0);
  expect(moving.b.snow).not.toBe(moving.a.snow);
  await toggle.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
  await expect(page.locator('.palette-ui-group')).toHaveCount(0);
});

test('Language tiles match the settings sample and move into selection order', async ({page}) => {
  await page.goto('/');
  await page.getByRole('button',{name:'Начать настройку'}).click();
  const glass = (selector: string) => page.locator(selector).first().evaluate(element => {
    const style = getComputedStyle(element);
    return [style.backgroundColor,style.borderTop,style.borderRadius,style.boxShadow];
  });
  const settled = () => expect.poll(() => page.evaluate(() =>
    document.documentElement.matches('[data-welcome-transition],[data-onboarding-direction]'))).toBe(false);
  await settled();
  const direction = await glass('.language-group-card');
  const directionChoice = page.getByRole('button',{name:/ИИ и данные/});
  await directionChoice.click();
  const tint = (option: typeof directionChoice) => option.evaluate(el =>
    el.getAnimations().some(a=>a instanceof CSSTransition && a.transitionProperty==='background-color'));
  expect(await tint(directionChoice)).toBe(true);
  await page.getByRole('button',{name:'Продолжить'}).click();
  const film = page.locator('.setup-film[data-scene=ai]');
  await expect(film).toBeVisible();
  const frame = () => film.evaluate(el => (el as HTMLCanvasElement).toDataURL().length);
  const firstFrame = await frame();
  await expect.poll(frame).not.toBe(firstFrame);
  await settled();
  await expect(page.locator('.preferences-course').first()).toBeVisible();
  await expect(page.locator('.custom-interest')).toHaveCount(0);
  const languages = page.locator('.interest-option');
  const language = await glass('.interest-option');
  const course = await glass('.preferences-course');
  const extra = page.locator('.preferences-course').first();
  await extra.click();
  expect(await tint(extra)).toBe(true);
  await extra.click();
  await expect(extra).toHaveAttribute('aria-pressed','false');
  const target = page.getByRole('button',{name:'TypeScript',exact:true});
  await target.click();
  // Hover intentionally pins the hit area. Inspect the reorder outside the pointer.
  await page.mouse.move(0, 0);
  await expect(languages.first()).toHaveAccessibleName('TypeScript');
  const { before, during, after } = await target.evaluate(el => {
    const move = el.getAnimations().find(animation => animation.id === 'codepath-reorder')!;
    move.pause();
    // Sample one tile in one frame so a scroll or another layout pass cannot shift the comparison.
    const sample = (progress: number) => {
      move.currentTime = Number(move.effect!.getTiming().duration) * progress;
      const { x, y } = el.getBoundingClientRect();
      return { x, y };
    };
    const positions = { before: sample(0), during: sample(.15), after: sample(1) };
    move.finish();
    return positions;
  });
  // A wider grid can place both positions in the same row.
  const distance = (point: typeof before) => Math.hypot(point.x - after.x, point.y - after.y);
  expect(distance(during)).toBeLessThan(distance(before));
  expect(distance(during)).toBeGreaterThan(0);
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.getByRole('button',{name:'Python',exact:true}).click();
  await expect(languages.first()).toHaveAccessibleName('Python');
  expect(await page.evaluate(()=>document.getAnimations().some(a=>a.id==='codepath-reorder'))).toBe(false);
  await page.getByRole('button',{name:'Продолжить'}).click();
  await expect(page.locator('main[data-step=ai]')).toBeVisible();
  await expect(page.locator('.setup-film')).toHaveCount(0);
  await page.goto('/#/settings?from=onboarding');
  const sample = await glass('.interface-font-card[aria-pressed=false]');
  for (const tile of [direction, language, course]) expect(tile).toEqual(sample);
});

import {expect,test,type Page} from '@playwright/test';
import {seedSyntheticProfile,readRecords} from './controls-helpers';

const profileTrigger = (page: Page) => page.getByRole('banner').locator('button.profile-identity');

async function accounts(page:Page,signedIn=true,provider:'email'|'google'='email'){
  let user:any=null;
  const updates:string[]=[],codes:string[]=[];
  await page.route('https://accounts.google.com/gsi/client',route=>route.fulfill({contentType:'application/javascript',body:'window.google={accounts:{id:{initialize(){},renderButton(el){let b=document.createElement("button");b.textContent="Google";el.append(b)},disableAutoSelect(){}}}}'}));
  await page.route('**/api/accounts/**',async route=>{
    const path=new URL(route.request().url()).pathname,body=route.request().method()==='POST'?route.request().postDataJSON():{};
    if(path.endsWith('/config'))return route.fulfill({json:{configured:true,clientId:'123456789-test.apps.googleusercontent.com',emailConfigured:true,githubConfigured:false,discordConfigured:false,linkingConfigured:true}});
    if(path.endsWith('/username/check'))return route.fulfill({json:{available:body.username!=='TakenName'}});
    if(path.endsWith('/progress'))return route.fulfill({json:{progress:body.progress??{version:1,completed:{},attempts:[],lessonLearning:{},lessonPractice:{}},state:body.state??null,stateRevision:0}});
    if(path.endsWith('/username')){updates.push(body.username);user={...user,username:body.username};return route.fulfill({json:{user}});}
    if(path.endsWith('/email/start')||path.endsWith('/email/link/start'))return route.fulfill({json:{csrf:'email-challenge',retryAfter:60}});
    if(path.endsWith('/email/verify')||path.endsWith('/email/link/verify')){codes.push(body.code);if(body.code!=='123456')return route.fulfill({status:400,json:{error:'Неверный код'}});user=path.includes('/link/')?{...user,linkedProviders:[...user.linkedProviders,'email']}:{id:'synthetic-account',username:'Student',admin:false,provider:'email',linkedProviders:['email']};return route.fulfill({json:{user,csrf:'session-csrf'}});}
    if(path.endsWith('/logout')){user=null;return route.fulfill({json:{ok:true}});}
    if(path.endsWith('/github/start')||path.endsWith('/github/link'))return route.fulfill({status:503,json:{error:'GitHub не подключён'}});
    return route.fulfill({json:{user,csrf:user?'session-csrf':null}});
  });
  await seedSyntheticProfile(page);
  if(signedIn)user={id:'synthetic-account',username:'Student',admin:false,provider,linkedProviders:[provider],avatar:null};
  await page.reload({waitUntil:'commit'});
  if(signedIn){await expect(profileTrigger(page)).toHaveAccessibleName('Student');await expect.poll(async()=>{try{return ((await readRecords(page)).profile.local as any)?.settings?.cloudSyncAccountId;}catch{return null;}}).toBe('synthetic-account');}
  return {updates,codes};
}

test('profile has a headerless editor, pencil avatar and saves nickname on submit',async({page},info)=>{
  const api=await accounts(page);
  const profile=profileTrigger(page);await expect(profile).toHaveAccessibleName('Student');
  await profile.click();const dialog=page.locator('.account-profile-sheet');
  await expect(dialog).toBeVisible();await expect(dialog.locator('.sheet-heading')).toHaveCount(0);
  await expect(dialog.locator('.profile-avatar-pencil')).toBeVisible();await expect(dialog.getByRole('heading',{name:'Интеграции'})).toBeVisible();
  await expect(dialog.getByRole('button',{name:'Сохранить',exact:true})).toHaveCount(0);
  await dialog.locator('.profile-name-edit').click();
  const field=dialog.getByRole('textbox',{name:'Имя пользователя'});
  const avatar=await dialog.locator('.profile-avatar-edit').boundingBox(),nickname=await field.boundingBox();
  expect(avatar).not.toBeNull();expect(nickname).not.toBeNull();
  await field.fill('Student2');await expect(dialog.locator('.profile-name-status')).toHaveText('Ник свободен');
  await dialog.getByRole('button',{name:'Сохранить',exact:true}).click();await expect.poll(()=>api.updates).toEqual(['Student2']);
  await expect(profile).toHaveAccessibleName('Student2');await expect(dialog).toBeVisible();
  await page.screenshot({path:info.outputPath('profile-editor.png')});
});

test('six email digits verify once, animate success and return home without a submit button',async({page})=>{
  const api=await accounts(page,false);
  await profileTrigger(page).click();
  await page.getByRole('dialog').getByRole('button',{name:'Войти по почте',exact:true}).click();
  await page.getByRole('textbox',{name:'Твоя почта'}).fill('student@example.test');await page.getByRole('button',{name:'Получить код',exact:true}).click();
  await expect(page.locator('.email-code-cell')).toHaveCount(6);
  await expect(page.getByRole('button',{name:'Войти',exact:true})).toHaveCount(0);
  await page.getByRole('textbox',{name:'Код из письма',exact:true}).fill('111111');await expect(page.locator('.account-error')).toHaveText('Неверный код');
  await page.getByRole('textbox',{name:'Код из письма',exact:true}).fill('123456');
  await expect(page.locator('.email-code-input')).toHaveAttribute('data-verified','true');
  await expect(page.locator('.email-code-cell').first()).toHaveCSS('color','rgb(101, 217, 146)');
  await expect.poll(()=>new URL(page.url()).hash).toBe('#/');
  expect(api.codes).toEqual(['111111','123456']);
  expect(await page.evaluate(()=>localStorage.getItem('codepath:recent-email'))).toBe('student@example.test');
});

test('signed-in import preserves account identity and imports learning evidence',async({page})=>{
  await accounts(page);
  await expect(page.getByRole('button',{name:'Импортировать',exact:true})).toBeEnabled();
  const payload={version:1,completed:{'python-first-program':'2026-11-20T12:00:00Z'},attempts:[],settings:{theme:'light',fontSize:18,wordWrap:true,cloudSyncAccountId:'different-account',cloudStateRevision:999},aiConsent:{enabled:true}};
  await page.getByLabel('Файл истории CodePath',{exact:true}).setInputFiles({name:'profile.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(payload))});
  await expect.poll(async()=>{try{return ((await readRecords(page)).profile.local as any)?.settings?.cloudSyncAccountId;}catch{return null;}}).toBe('synthetic-account');
  await expect.poll(async()=>{try{return ((await readRecords(page)).profile.local as any)?.settings?.wordWrap;}catch{return false;}}).toBe(true);
  const profile:any=(await readRecords(page)).profile.local;
  expect(profile.settings.cloudStateRevision).not.toBe(999);expect(profile.completed['python-first-program']).toBeTruthy();
});

test('Google integration exposes the actual visible click target and guests have a neutral name',async({page})=>{
  await accounts(page);
  await profileTrigger(page).click();
  const target=page.locator('.profile-google-link');
  await expect(target).toHaveCSS('opacity','1');
  expect(await target.evaluate(element=>getComputedStyle(element).position)).not.toBe('absolute');
  await expect(target.getByRole('button',{name:'Google',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Выйти из аккаунта',exact:true}).click();
  await page.goto('/#/settings');
  await expect(profileTrigger(page)).toHaveAccessibleName('Гость');
});

test('Discord authorization failures are visible after returning from the provider',async({page})=>{
  await accounts(page,false);await page.goto('/#/settings?signin=discord-error');
  await page.reload();
  await expect(page.locator('.account-profile-sheet').getByRole('alert')).toHaveText('Не удалось привязать Discord. Попробуй ещё раз');
});

test('all pages share the logo accent, navigation has no dots and website sounds are absent',async({page})=>{
  await accounts(page,false);
  for(const route of ['#/','#/path','#/progress','#/settings']){
    await page.goto('/'+route);await expect(page.locator('.sidebar .brand-wordmark')).toBeVisible();
    await expect(page.locator('.sidebar .brand-accent-path')).toHaveCount(1);await expect(page.locator('.nav-active-dot')).toHaveCount(0);
  }
  await expect(page.getByRole('heading',{name:'Звуки интерфейса',exact:true})).toHaveCount(0);
  await expect(page.locator('.snow-setting-tile')).toHaveCSS('border-top-width','0px');
  await expect(page.locator('.snow-setting-tile')).toHaveCSS('background-color','rgba(0, 0, 0, 0)');
  const button=page.locator('.language-switch button').first();await button.click();
  expect(await button.evaluate(el=>el.getAnimations().some(animation=>animation.id==='codepath-release'))).toBe(true);
});

test('account switching opens the saved-account controls without leaving the profile',async({page})=>{
  await accounts(page);
  await profileTrigger(page).click();await page.getByRole('button',{name:'Сменить аккаунт',exact:true}).click();
  const dialog=page.locator('.account-profile-sheet');await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading',{name:'Сменить аккаунт',exact:true})).toBeVisible();
  await expect(dialog.getByRole('button',{name:'Добавить аккаунт',exact:true})).toBeVisible();
  await expect.poll(()=>new URL(page.url()).hash).toBe('#/settings');
});

test('public introduction and guide are readable without JavaScript',async({browser})=>{
  const context=await browser.newContext({javaScriptEnabled:false});const page=await context.newPage();
  await page.goto('http://127.0.0.1:'+String(process.env.CODEPATH_E2E_PORT??5174)+'/');
  await expect(page.getByRole('heading',{name:'CodePath - учиться программированию через практику'})).toBeVisible();
  await page.getByRole('link',{name:'Как пользоваться',exact:true}).click();await expect(page.getByRole('heading',{name:'Как пользоваться CodePath',exact:true})).toBeVisible();
  await context.close();
});

test('email can be added as a second sign-in method without leaving the current profile',async({page})=>{
  await accounts(page,true,'google');
  await profileTrigger(page).click();
  await page.locator('.profile-integrations').getByRole('button',{name:'e-mail',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Привязать почту',exact:true})).toBeVisible();
  await page.getByRole('textbox',{name:'Твоя почта',exact:true}).fill('student@example.test');
  await page.getByRole('button',{name:'Получить код',exact:true}).click();
  await page.getByRole('textbox',{name:'Код из письма',exact:true}).fill('123456');
  await expect(page.locator('.profile-integrations').getByRole('button',{name:'e-mail Подключено',exact:true})).toBeDisabled();
  await expect(page.locator('.profile-identity-editor')).toBeVisible();
  expect(new URL(page.url()).hash).toBe('#/settings');
  const profile:any=(await readRecords(page)).profile.local;expect(profile.settings.cloudSyncAccountId).toBe('synthetic-account');
});

test('language selection visibly travels, reverses and respects reduced motion',async({page})=>{
  await accounts(page,false);
  const switcher=page.locator('.topbar .language-switch'),indicator=switcher.locator('.language-switch-indicator');
  await expect(page.locator('html')).toHaveAttribute('data-motion','on');
  await switcher.getByRole('button',{name:'EN - English',exact:true}).click();
  const samples=await indicator.evaluate(async element=>{
    const values:number[]=[];for(let i=0;i<24;i++){await new Promise(requestAnimationFrame);values.push(element.getBoundingClientRect().x);}return values;
  });
  expect(Math.max(...samples)-Math.min(...samples)).toBeGreaterThan(8);
  await expect(switcher).toHaveAttribute('data-language','en');
  await switcher.getByRole('button',{name:'RU - Russian',exact:true}).click();
  await expect(switcher).toHaveAttribute('data-language','ru');
  await page.setViewportSize({width:390,height:844});
  await switcher.getByRole('button',{name:'EN - English',exact:true}).click();
  await expect.poll(async()=>{
    const plate=await indicator.boundingBox(),button=await switcher.getByRole('button',{name:'EN - English',exact:true}).boundingBox();
    return Math.abs(plate!.x-button!.x);
  }).toBeLessThan(1);
  await switcher.getByRole('button',{name:'RU - Russian',exact:true}).click();
  await page.emulateMedia({reducedMotion:'reduce'});
  await switcher.getByRole('button',{name:'EN - English',exact:true}).click();
  expect(await indicator.evaluate(element=>element.getAnimations().filter(a=>a.playState==='running').length)).toBe(0);
  const plate=await indicator.boundingBox(),button=await switcher.getByRole('button',{name:'EN - English',exact:true}).boundingBox();
  expect(Math.abs(plate!.x-button!.x)).toBeLessThan(1);
});

test('profile layers and control release have measured intermediate poses',async({page})=>{
  await accounts(page);
  await profileTrigger(page).click();
  const dialog=page.locator('.account-profile-sheet');await expect(dialog).toBeVisible();
  const poses=await dialog.evaluate(element=>{
    const animation=element.getAnimations().find(a=>(a as CSSAnimation).animationName==='sheet-arrive');
    if(!animation)throw new Error('Missing dialog entry animation');
    animation.pause();animation.currentTime=45;const early={opacity:Number(getComputedStyle(element).opacity),y:element.getBoundingClientRect().y,scale:getComputedStyle(element).scale};
    animation.currentTime=450;const late={opacity:Number(getComputedStyle(element).opacity),y:element.getBoundingClientRect().y,scale:getComputedStyle(element).scale};animation.finish();return{early,late};
  });
  expect(poses.early.y-poses.late.y).toBeGreaterThan(4);expect(poses.early.opacity).toBeLessThan(poses.late.opacity);
  expect(poses.early.scale).toBe('none');
  const button=dialog.getByRole('button',{name:'Изменить фотографию',exact:true}),box=await button.boundingBox();
  await page.mouse.move(box!.x+box!.width/2,box!.y+box!.height/2);await page.mouse.down();
  await expect.poll(()=>button.evaluate(e=>getComputedStyle(e).scale)).not.toBe('none');
  await page.mouse.move(1,1);await page.mouse.up();
  await expect.poll(()=>button.evaluate(e=>getComputedStyle(e).scale)).toBe('none');
  await dialog.getByRole('button',{name:/Закрыть/}).click();
  await expect(dialog).toHaveAttribute('data-closing','true');await expect(dialog).toHaveCount(0);
});

test('navigation indicator follows the selected destination without shifting labels',async({page})=>{
  await accounts(page,false);const nav=page.locator('.animated-navigation');
  await nav.getByRole('link',{name:'Главная',exact:true}).click();
  await nav.getByRole('link',{name:'Прогресс',exact:true}).click();
  const positions=await nav.locator('.navigation-indicator').evaluate(async element=>{
    const values:number[]=[];for(let i=0;i<24;i++){await new Promise(requestAnimationFrame);values.push(element.getBoundingClientRect().y);}return values;
  });
  expect(Math.max(...positions)-Math.min(...positions)).toBeGreaterThan(20);
  await page.mouse.move(1,1);
  await expect.poll(async()=>{
    const selected=await nav.getByRole('link',{name:'Прогресс',exact:true}).boundingBox(),plate=await nav.locator('.navigation-indicator').boundingBox();
    return Math.abs(selected!.y-plate!.y);
  }).toBeLessThan(1);
});

test('settings do not duplicate the account and linked Google is centered like the other providers',async({page})=>{
 await accounts(page,true,'google');
 await expect(page.locator('.settings-account')).toHaveCount(0);
 await expect(page.locator('.settings-page .profile-identity')).toHaveCount(0);
 await profileTrigger(page).click();
 const google=page.locator('.profile-integration').filter({hasText:'Google'});await expect(google).toBeVisible();
 await expect(google).toHaveClass(/is-linked/);
 await expect(google).toHaveCSS('justify-content','center');
 await expect(google.locator('> svg').first()).toHaveCSS('width','20px');
 const layers=await page.locator('.profile-integration').first().evaluate(e=>({fill:getComputedStyle(e).animationFillMode}));expect(layers.fill).toBe('none');
 const target=page.locator('.profile-integration').filter({hasText:'Discord'});await target.hover();
 expect(await target.evaluate(e=>getComputedStyle(e).translate)).toBe('none');
});

test('linked provider colors are correct and profile integration tiles stay still',async({page})=>{
 await accounts(page,true,'google');await profileTrigger(page).click();const google=page.locator('.profile-integration').filter({hasText:'Google'});
 await expect(google.locator('.google-logo-monochrome')).toBeVisible();
 const colors=await google.evaluate(e=>({logo:getComputedStyle(e.querySelector('.google-logo-monochrome path')!).fill,text:getComputedStyle(e).color,check:getComputedStyle(e.querySelector('svg[aria-label]')!).color}));
 expect(colors.logo).toBe(colors.text);expect(['rgb(130, 217, 155)','rgb(36, 125, 65)']).toContain(colors.check);
 await page.waitForTimeout(600);await google.hover();
 expect(await google.evaluate(e=>e.getAnimations().length)).toBe(0);
});

test('snow survives cloud round trips and older saves cannot roll back a newer toggle',async({page})=>{
 await accounts(page);
 const {portableState}=await import('../src/accounts/portable-state.js');
 let state:any=null,revision=0,hold=false,release:undefined|(()=>void),holding=false;
 await page.route('**/api/accounts/progress',async route=>{
  const body=route.request().postDataJSON()??{};
  if(body.state){state=portableState(body.state);revision++;}
  const reply={progress:{version:1,completed:{},attempts:[],lessonLearning:{},lessonPractice:{}},state,stateRevision:revision};
  if(hold&&body.action==='merge'){hold=false;holding=true;await new Promise<void>(resolve=>release=resolve);}
  await route.fulfill({json:reply});
 });
 const snow=page.locator('.snow-setting-tile [role=switch]');await snow.click();await expect(snow).toHaveAttribute('aria-checked','true');
 await expect.poll(()=>state?.settings?.appearance?.snow).toBe(true);await page.reload();await expect(snow).toHaveAttribute('aria-checked','true');
 await snow.click();await expect.poll(()=>state?.settings?.appearance?.snow).toBe(false);await page.waitForTimeout(1500);
 hold=true;await page.locator('.topbar .language-switch').getByRole('button',{name:'EN - English',exact:true}).click();await expect.poll(()=>holding).toBe(true);
 await snow.click();await expect(snow).toHaveAttribute('aria-checked','true');release!();
 await expect.poll(()=>state?.settings?.appearance?.snow).toBe(true);await expect(snow).toHaveAttribute('aria-checked','true');
 await page.reload();await expect(snow).toHaveAttribute('aria-checked','true');
});

test('settings entry fades the existing navigation highlight instead of removing it instantly',async({page})=>{
 await accounts(page,false);await page.locator('.animated-navigation').getByRole('link',{name:'Главная',exact:true}).click();const plate=page.locator('.navigation-indicator');await expect(plate).toHaveCSS('opacity','1');
 await page.getByRole('banner').getByRole('link',{name:'Настройки',exact:true}).click();await expect(plate).toHaveAttribute('data-visible','false');
 const samples=await plate.evaluate(async e=>{const values:number[]=[];for(let i=0;i<10;i++){await new Promise(requestAnimationFrame);values.push(Number(getComputedStyle(e).opacity));}return values;});
 expect(samples.some(v=>v>0&&v<1)).toBe(true);await expect(plate).toHaveCSS('opacity','0');
});

test('a successful account sync clears its earlier service error without deleting the profile',async({page})=>{
 await accounts(page);let fail=true;await page.route('**/api/accounts/progress',route=>{if(fail)return route.fulfill({status:503,json:{error:'Сервис аккаунтов временно недоступен'}});return route.fulfill({json:{progress:{version:1,completed:{},attempts:[],lessonLearning:{},lessonPractice:{}},state:null,stateRevision:0}});});
 await profileTrigger(page).click();await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await expect(page.locator('.account-error')).toHaveText('Сервис аккаунтов временно недоступен');
 fail=false;await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await expect(page.locator('.account-error')).toHaveCount(0);
 await page.locator('.account-profile-sheet .profile-name-edit').click();
 await expect(page.locator('#profile-nickname')).toHaveValue('Student');
});

test('nickname feedback shows Saved or a conflict directly below the field',async({page})=>{
 await accounts(page);await profileTrigger(page).click();await page.locator('.account-profile-sheet .profile-name-edit').click();const field=page.locator('#profile-nickname');
 await field.fill('TakenName');await expect(page.locator('.profile-name-status')).toHaveText('Ник занят');await expect(page.locator('.profile-name-status')).toHaveAttribute('role','status');
 await field.fill('Student2');await expect(page.locator('.profile-name-status')).toHaveText('Ник свободен');await page.getByRole('button',{name:'Сохранить',exact:true}).click();
 await expect(page.locator('.profile-name-display')).toContainText('@Student2');
});

test('taps do not select control names while text fields remain selectable',async({page})=>{
 await accounts(page);const button=page.locator('.theme-option').first();await button.dblclick();
 expect(await button.evaluate(e=>getComputedStyle(e).userSelect)).toBe('none');expect(await page.evaluate(()=>getSelection()?.toString())).toBe('');
 await profileTrigger(page).click();await page.locator('.account-profile-sheet .profile-name-edit').click();const field=page.locator('#profile-nickname');await expect(field).toHaveCSS('user-select','text');await field.selectText();expect(await field.evaluate(e=>(e as HTMLInputElement).selectionEnd!-(e as HTMLInputElement).selectionStart!)).toBeGreaterThan(0);
});

test('language plate fills the track and follows a drag until release',async({page})=>{
  await accounts(page,false);
  const group=page.locator('.topbar .language-switch');
  const track=(await group.boundingBox())!;
  const plate=group.locator('.language-switch-indicator');
  const box=(await plate.boundingBox())!;
  expect(track.height-box.height).toBeLessThanOrEqual(2);
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
  await page.mouse.down();
  await page.mouse.move(track.x+track.width*.75,box.y+box.height/2,{steps:6});
  await expect(group).toHaveAttribute('data-language','ru');
  await expect.poll(async()=> (await plate.boundingBox())!.width).toBeGreaterThan(box.width+1);
  await page.mouse.up();
  await expect(group).toHaveAttribute('data-language','en');
});

test('mobile web snow stays on the dock while scrolling and resizing',async({page})=>{
  await page.setViewportSize({width:390,height:800});
  await seedSyntheticProfile(page);
  const toggle=page.getByRole('switch',{name:'Падающий снег'});
  if(await toggle.getAttribute('aria-checked')!=='true')await toggle.click();
  await expect(page.locator('.dock-snow')).toBeVisible();
  for(const height of [800,710,808]){
    await page.setViewportSize({width:390,height});
    const frames=await page.evaluate(async()=>{
      const nav=document.querySelector('.mobile-nav')!, snow=document.querySelector('.dock-snow')!;
      const gaps=[];
      for(const y of [0,160,380,210,0]){
        window.scrollTo(0,y);
        await new Promise(requestAnimationFrame);
        gaps.push([scrollY,snow.getBoundingClientRect().top+28-nav.getBoundingClientRect().top]);
      }
      return gaps;
    });
    expect(Math.max(...frames.map(([scroll])=>scroll))).toBeGreaterThan(100);
    expect(frames.every(([,gap])=>Math.abs(gap)<.6)).toBe(true);
  }
});

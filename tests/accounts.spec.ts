import {test,expect} from '@playwright/test';
import {seedSyntheticProfile} from './controls-helpers';

test('verified account session leaves Welcome on restoration',async({page})=>{
  await seedSyntheticProfile(page);
  await page.route('**/api/accounts/config',route=>route.fulfill({json:{configured:true,clientId:'',emailConfigured:true}}));
  await page.route('**/api/accounts/me',route=>route.fulfill({json:{user:{id:'returning-user',username:'Returning',admin:false,provider:'google'},csrf:'synthetic-csrf'}}));
  await page.route('**/api/accounts/progress',route=>route.fulfill({json:{progress:{version:1,completed:{},attempts:[],lessonLearning:{},lessonPractice:{}},state:null,stateRevision:0}}));
  await page.goto('/#/onboarding?welcome=1');
  await expect(page).toHaveURL(/#\/$/);
  await expect(page.locator('.interest-home')).toBeVisible();
});

test('a signed-in learner with unfinished setup resumes the setup instead of Welcome',async({page})=>{
  await page.route('**/api/accounts/config',route=>route.fulfill({json:{configured:true,clientId:'',emailConfigured:true}}));
  await page.route('**/api/accounts/me',route=>route.fulfill({json:{user:{id:'unfinished-user',username:'Learner',admin:false,provider:'google'},csrf:'synthetic-csrf'}}));
  await page.route('**/api/accounts/progress',route=>route.fulfill({json:{progress:{version:1,completed:{},attempts:[],lessonLearning:{},lessonPractice:{}},state:null,stateRevision:0}}));
  await page.goto('/#/onboarding?welcome=1');
  await expect(page.locator('.onboarding-welcome')).toHaveCount(0);
  await expect(page.locator('.setup-main[data-step="groups"]')).toBeVisible();
});

test('owner can inspect accounts and upload a cropped profile photo',async({page})=>{
  let avatar:string|null=null;
  await page.route('**/api/accounts/**',route=>{
    const path=new URL(route.request().url()).pathname,body=route.request().method()==='POST'?route.request().postDataJSON():{};
    const user={id:'owner-id',username:'Owner',admin:true,avatar,provider:'email'};
    if(path.endsWith('/config'))return route.fulfill({json:{configured:true,clientId:'123456789-test.apps.googleusercontent.com'}});
    if(path.endsWith('/progress'))return route.fulfill({json:{progress:body.progress??{version:1,completed:{},attempts:[],lessonLearning:{},lessonPractice:{}},state:null,stateRevision:0}});
    if(path.endsWith('/admin/users'))return route.fulfill({json:{users:[{id:'student-id',username:'Student',provider:'google',avatar:null,lastSeen:Date.now(),completed:2,passed:3,attempts:5},{id:'former-id',username:'Student',provider:'email',activeName:false,avatar:null,lastSeen:Date.now(),completed:0,passed:0,attempts:0}],hasMore:false}});
    if(path.endsWith('/admin/user'))return route.fulfill({json:{user:{id:'student-id',username:'Student',lastSeen:Date.now()},settings:{theme:'light',interfaceLanguage:'en',fontSize:18,wordWrap:true},courseId:'python',dailyGoal:null}});
    if(path.endsWith('/avatar')){avatar=body.avatar;return route.fulfill({json:{user:{...user,avatar}}});}
    return route.fulfill({json:{user,csrf:'synthetic-csrf'}});
  });
  await seedSyntheticProfile(page);
  await page.goto('/#/progress');
  const profile=page.locator('.topbar .profile-identity');
  await expect(profile.locator('.profile-account-line')).toHaveCount(0);
  await profile.click();
  const dialog=page.getByRole('dialog');await expect(dialog.getByRole('button',{name:'Изменить фотографию',exact:true})).toBeVisible();
  const png=await page.evaluate(()=>{const canvas=document.createElement('canvas');canvas.width=80;canvas.height=40;const context=canvas.getContext('2d')!;context.fillStyle='#8eb6df';context.fillRect(0,0,80,40);return canvas.toDataURL('image/png').split(',')[1];});
  await dialog.locator('input[type=file]').setInputFiles({name:'avatar.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  await expect(dialog.locator('.account-avatar img')).toBeVisible();expect(avatar).toMatch(/^data:image\/webp;base64,/);
  await dialog.getByRole('button',{name:'Закрыть: Owner',exact:true}).click();
  await expect(profile.locator('img')).toBeVisible();
  await profile.click();
  await page.getByRole('dialog').getByRole('button',{name:'Аккаунты',exact:true}).click();
  await expect(page.locator('.directory-member').nth(1)).toContainText('Ник ещё не выбран');
  await expect(page.locator('.directory-provider').first()).toHaveText('Google');
  await page.locator('.directory-member').first().click();
  await expect(page.locator('.directory-details')).toContainText('18');
  await expect(page.locator('.directory-details')).toContainText('English');
  await page.setViewportSize({width:390,height:844});
  expect(await dialog.evaluate(element=>element.scrollWidth<=element.clientWidth)).toBe(true);
  await page.screenshot({path:'test-results/account-directory-mobile.png'});
});

test('Google sign-in asks for a username, hides the sign-in tile and syncs automatically',async({page})=>{
  let user:null|{id:string;username:string|null;admin:boolean}=null;
  let uploads=0;
  let usernameRequests=0;
  await page.route('https://accounts.google.com/gsi/client',route=>route.fulfill({contentType:'application/javascript',body:`window.google={accounts:{id:{initialize(options){this.options=options},renderButton(element){const button=document.createElement('button');button.textContent='Google test sign-in';button.onclick=()=>this.options.callback({credential:'synthetic'});element.append(button)},disableAutoSelect(){}}}};`}));
  await page.route('**/api/accounts/**',async route=>{
    const path=new URL(route.request().url()).pathname;
    const body=route.request().method()==='POST'?route.request().postDataJSON():{};
    let data:unknown={},status=200;
    if(path.endsWith('/config'))data={configured:true,clientId:'123456789-test.apps.googleusercontent.com'};
    else if(path.endsWith('/me'))data={user,csrf:user?'synthetic-csrf':null};
    else if(path.endsWith('/challenge'))data={nonce:'synthetic-nonce',csrf:'synthetic-challenge'};
    else if(path.endsWith('/google')){user={id:'synthetic-user',username:null,admin:false};data={user,csrf:'synthetic-csrf'};}
    else if(path.endsWith('/username/check'))data={available:body.username!=='taken'};
    else if(path.endsWith('/username')){
      usernameRequests++;
      if(body.username==='taken'){status=409;data={error:'Этот ник уже занят'};}
      else if(body.username==='NetworkIssue'){await new Promise(resolve=>setTimeout(resolve,250));status=503;data={error:'Сервис аккаунтов временно недоступен, попробуй позже'};}
      else if(body.username==='SlowName'){await new Promise(resolve=>setTimeout(resolve,300));user={...user!,username:body.username};data={user};}
      else{user={...user!,username:body.username};data={user};}
    }
    else if(path.endsWith('/progress')){
      if(body.action==='read')data={progress:{version:1,completed:{},attempts:[],lessonLearning:{},lessonPractice:{}},state:null,stateRevision:0};
      else{uploads++;expect(body.progress.code).toBeUndefined();expect(body.progress.settings).toBeUndefined();data={progress:body.progress,revision:1,state:body.state??null,stateRevision:1};}
    }
    else if(path.endsWith('/logout')){user=null;data={ok:true};}
    else if(path.endsWith('/activity'))data={ok:true};
    else{status=404;data={error:'not found'};}
    await route.fulfill({status,json:data});
  });
  await seedSyntheticProfile(page);
  await page.goto('/#/progress');
  await page.locator('.topbar .profile-identity').click();
  await page.getByRole('button',{name:'Google test sign-in'}).click();
  const dialog=page.getByRole('dialog');
  const input=dialog.getByRole('textbox',{name:'Имя пользователя'});
  await expect(dialog.locator('.username-field > span')).toHaveText('@');
  await input.focus();
  await expect(dialog.locator('.username-field')).toHaveCSS('outline-style','solid');
  await expect(input).toHaveCSS('outline-style','none');
  await expect(input).toHaveCSS('background-color','rgba(0, 0, 0, 0)');
  await input.fill('@taken');await input.press('Enter');
  await expect(dialog.locator('.profile-name-status')).toHaveText('Ник занят');
  expect(usernameRequests).toBe(0);
  await input.fill('@SlowName');
  await expect(dialog.locator('.profile-name-status')).toHaveText('Ник свободен');
  const beforeSlowSave=usernameRequests;
  await input.press('Enter');
  await expect.poll(()=>usernameRequests).toBe(beforeSlowSave+1);
  await input.evaluate(element=>(element as HTMLInputElement).form?.requestSubmit());
  await expect.poll(()=>usernameRequests).toBe(beforeSlowSave+1);
  await expect(page.locator('.topbar .profile-identity')).toContainText('SlowName');
  await expect(dialog.locator('.sheet-heading')).toHaveCount(0);
  await dialog.getByRole('button',{name:'Изменить ник',exact:true}).click();
  await input.fill('@NetworkIssue');
  await expect(dialog.locator('.profile-name-status')).toHaveText('Ник свободен');
  const usernameResponse=page.waitForResponse(response=>response.url().endsWith('/api/accounts/username'));
  await input.press('Enter');
  await expect(dialog).toBeVisible();
  expect((await usernameResponse).status()).toBe(503);
  await expect(dialog.getByRole('button',{name:'Сохранить',exact:true})).toBeEnabled();
  await expect(dialog).toBeVisible();
  await expect(input).toHaveValue('NetworkIssue');
  await expect(dialog.locator('.profile-name-status')).toHaveText('Сервис аккаунтов временно недоступен, попробуй позже');
  await input.fill('@Student');
  await expect(dialog.locator('.profile-name-status')).toHaveText('Ник свободен');
  await input.press('Enter');
  await expect(page.locator('.topbar .profile-identity')).toContainText('Student');
  await dialog.getByRole('button',{name:'Закрыть: Student',exact:true}).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.account-providers')).toHaveCount(0);
  await expect(page.locator('.topbar .profile-identity')).toContainText('Student');
  await page.locator('.topbar .profile-identity').click();
  await expect(dialog.locator('.sheet-heading')).toHaveCount(0);
  await expect(dialog.getByRole('button',{name:'Включить синхронизацию',exact:true})).toHaveCount(0);
  await expect.poll(()=>uploads).toBeGreaterThan(0);
  await expect(dialog.getByRole('heading',{name:'Твой прогресс',exact:true})).toHaveCount(0);
  expect(uploads).toBeGreaterThan(0);
  await dialog.getByRole('button',{name:'Выйти из аккаунта',exact:true}).click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(()=>new URL(page.url()).hash).toBe('#/onboarding');
  expect(await page.evaluate(async()=>{const {loadProfile}=await import('/src/storage/database.ts');return (await loadProfile())?.settings.cloudSyncAccountId;})).toBeUndefined();
});

test('the account dialog fits a phone without horizontal overflow',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.route('**/api/accounts/**',route=>{
    const url=route.request().url(),body=route.request().method()==='POST'?route.request().postDataJSON():{};
    return route.fulfill({json:url.endsWith('/config')?{configured:true,clientId:'123456789-test.apps.googleusercontent.com'}:url.endsWith('/progress')?{progress:body.progress??{version:1,completed:{},attempts:[],lessonLearning:{},lessonPractice:{}},state:body.state??null,stateRevision:0}:{user:{id:'synthetic-user',username:'student_with_long_name',admin:false},csrf:'synthetic-csrf'}});
  });
  await seedSyntheticProfile(page).catch(async reason=>{if(!String(reason).includes('ERR_ABORTED'))throw reason;await page.goto('/#/settings');});
  await page.goto('/#/settings');
  await page.locator('.topbar .profile-identity, .setup-settings-header .profile-identity').first().click();
  const dialog=page.getByRole('dialog');await expect(dialog).toBeVisible();
  const box=await dialog.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);expect(box!.x+box!.width).toBeLessThanOrEqual(390);expect(box!.height).toBeLessThanOrEqual(812);
  expect(await dialog.evaluate(element=>element.scrollWidth<=element.clientWidth)).toBe(true);
});

test('server-confirmed Google linking stays healthy when the browser sign-in script is unavailable',async({page})=>{
  await page.route('**/api/accounts/**',route=>{
    const path=new URL(route.request().url()).pathname,body=route.request().method()==='POST'?route.request().postDataJSON():{};
    if(path.endsWith('/config'))return route.fulfill({json:{configured:true,clientId:'123456789-test.apps.googleusercontent.com',linkingConfigured:true}});
    if(path.endsWith('/me'))return route.fulfill({json:{user:{id:'linked-google',username:'Student',admin:false,provider:'google',linkedProviders:['google']},csrf:'synthetic-csrf'}});
    if(path.endsWith('/progress'))return route.fulfill({json:{progress:body.progress??{version:1,completed:{},attempts:[],lessonLearning:{},lessonPractice:{}},state:body.state??null,stateRevision:1}});
    return route.fulfill({json:{ok:true}});
  });
  await seedSyntheticProfile(page);
  await page.route('https://accounts.google.com/gsi/client',route=>route.abort());
  await page.goto('/#/settings');
  await page.locator('.topbar .profile-identity').click();
  const dialog=page.getByRole('dialog'),google=dialog.getByRole('button',{name:/Google/});
  await expect(google).toHaveClass(/is-linked/);
  await expect(google.locator('[aria-label="Подключено"]')).toBeVisible();
  await expect(dialog.locator('.profile-integrations [role="alert"]')).toHaveCount(0);
});

test('an expired sign-in creates a fresh challenge without closing the dialog or replaying credentials',async({page})=>{
  let challengeCount=0,loginCount=0;
  let signedIn=false;
  await page.route('https://accounts.google.com/gsi/client',route=>route.fulfill({contentType:'application/javascript',body:`window.google={accounts:{id:{initialize(options){this.options=options},renderButton(element){const button=document.createElement('button');button.textContent='Google test sign-in';button.onclick=()=>this.options.callback({credential:this.options.nonce});element.append(button)},disableAutoSelect(){}}}};`}));
  await page.route('**/api/accounts/**',async route=>{
    const path=new URL(route.request().url()).pathname;
    if(path.endsWith('/config'))return route.fulfill({json:{configured:true,clientId:'123456789-test.apps.googleusercontent.com'}});
    if(path.endsWith('/me'))return route.fulfill({json:{user:signedIn?{id:'synthetic-user',username:'Student',admin:false}:null,csrf:signedIn?'synthetic-csrf':null}});
    if(path.endsWith('/progress'))return route.fulfill({json:{progress:route.request().postDataJSON().progress??{version:1,completed:{},attempts:[],lessonLearning:{},lessonPractice:{}},state:null,stateRevision:0}});
    if(path.endsWith('/challenge')){challengeCount++;return route.fulfill({json:{nonce:'challenge-'+challengeCount,csrf:'csrf-'+challengeCount}});}
    if(path.endsWith('/google')){
      loginCount++;
      if(loginCount===1)return route.fulfill({status:403,json:{error:'Вход устарел - попробуй ещё раз'}});
      expect(route.request().postDataJSON().credential).toBe('challenge-'+challengeCount);
      signedIn=true;return route.fulfill({json:{user:{id:'synthetic-user',username:'Student',admin:false},csrf:'synthetic-csrf'}});
    }
    return route.fulfill({json:{ok:true}});
  });
  await seedSyntheticProfile(page);
  await page.goto('/#/progress');
  await page.locator('.topbar .profile-identity').click();
  await page.getByRole('button',{name:'Google test sign-in'}).click();
  await expect(page.getByRole('alert')).toHaveText('Вход устарел - попробуй ещё раз');
  await expect(page.getByRole('button',{name:'Google test sign-in'})).toBeVisible();
  expect(challengeCount).toBeGreaterThanOrEqual(2);expect(loginCount).toBe(1);
  await page.getByRole('button',{name:'Google test sign-in'}).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);expect(loginCount).toBe(2);
});

test('email sign-in keeps the selected English language on resend', async ({page}) => {
  const requests: unknown[] = [];
  await page.route('**/api/accounts/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/config')) return route.fulfill({json:{configured:true,emailConfigured:true,clientId:''}});
    if (path.endsWith('/email/start')) {
      requests.push(route.request().postDataJSON());
      return route.fulfill({json:{csrf:'test-email',retryAfter:1}});
    }
    return route.fulfill({json:{user:null,csrf:null}});
  });
  await seedSyntheticProfile(page,{interfaceLanguage:'en'});
  await page.locator('.topbar .profile-identity').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button',{name:'Sign in with email',exact:true}).click();
  await dialog.getByLabel('Your email').fill('student@example.com');
  await dialog.getByRole('button',{name:'Get code',exact:true}).click();
  await expect(dialog.getByLabel('Email code')).toBeVisible();
  await dialog.getByRole('button',{name:'Resend code',exact:true}).click();
  const expected = {email:'student@example.com',language:'en'};
  await expect.poll(()=>requests).toEqual([expected,expected]);
});

test('email sign-in accepts a code before asking for a nickname',async({page})=>{
  const attempts:string[]=[];
  let user:null|{id:string;username:string|null;admin:boolean;provider:string}=null;
  await page.route('https://accounts.google.com/gsi/client',route=>route.fulfill({contentType:'application/javascript',body:`window.google={accounts:{id:{initialize(){},renderButton(){},disableAutoSelect(){}}}};`}));
  await page.route('**/api/accounts/**',async route=>{
    const path=new URL(route.request().url()).pathname,body=route.request().method()==='POST'?route.request().postDataJSON():{};
    if(path.endsWith('/config'))return route.fulfill({json:{configured:true,clientId:'123456789-test.apps.googleusercontent.com',emailConfigured:true}});
    if(path.endsWith('/me'))return route.fulfill({json:{user,csrf:null}});
    if(path.endsWith('/challenge'))return route.fulfill({json:{nonce:'synthetic-nonce',csrf:'synthetic-csrf'}});
    if(path.endsWith('/email/start')){expect(body).toMatchObject({email:'student@example.com',language:'ru'});return route.fulfill({json:{csrf:'synthetic-email-csrf',retryAfter:60}});}
    if(path.endsWith('/email/verify')){
      attempts.push(body.code);
      if(body.code!=='123456')return route.fulfill({status:401,json:{error:'Неверный код'}});
      user={id:'email-student',username:null,admin:false,provider:'email'};return route.fulfill({json:{user,csrf:'synthetic-csrf'}});
    }
    if(path.endsWith('/username/check'))return route.fulfill({json:{available:body.username!=='taken'}});
    if(path.endsWith('/username')){user!.username=body.username;return route.fulfill({json:{user}});}
    if(path.endsWith('/progress'))return route.fulfill({json:{progress:body.progress??{version:1,completed:{},attempts:[],lessonLearning:{},lessonPractice:{}},state:body.state??null,stateRevision:0}});
    return route.fulfill({json:{ok:true}});
  });
  await seedSyntheticProfile(page);
  await page.goto('/#/progress');
  await page.locator('.topbar .profile-identity').click();
  await page.getByRole('button',{name:'Войти по почте',exact:true}).click();
  const dialog=page.getByRole('dialog');
  await dialog.getByRole('textbox',{name:'Твоя почта'}).fill('student@example.com');
  await dialog.getByRole('button',{name:'Получить код',exact:true}).click();
  const otp=dialog.getByRole('textbox',{name:'Код из письма'});
  await expect(otp).toHaveAttribute('autocomplete','one-time-code');
  const paste=(text:string)=>otp.evaluate((input,value)=>{
    const clipboardData=new DataTransfer();
    clipboardData.setData('text/plain',value);
    return input.dispatchEvent(new ClipboardEvent('paste',{clipboardData,bubbles:true,cancelable:true}));
  },text);
  expect(await paste('12345678')).toBe(false);
  expect(await paste('12-345678')).toBe(false);
  expect(await paste('Коды 111111 и 222222')).toBe(false);
  expect(await paste('Коды 111111 и 222-222')).toBe(false);
  await expect(otp).toHaveValue('');
  await otp.fill('000000');
  await expect(dialog.getByRole('alert')).toHaveText('Неверный код');
  await paste('Код подтверждения\nCodePath\n012345\nКод действует 10 минут.');
  await expect.poll(()=>attempts).toEqual(['000000','012345']);
  await expect(otp).toBeEnabled();
  await paste('123 456');
  await expect(dialog.getByRole('textbox',{name:'Имя пользователя'})).toBeVisible();
  expect(attempts).toEqual(['000000','012345','123456']);
  await dialog.getByRole('textbox',{name:'Имя пользователя'}).fill('@EmailStudent');
  await expect(dialog.locator('.profile-name-status')).toHaveText('Ник свободен');
  await dialog.getByRole('textbox',{name:'Имя пользователя'}).press('Enter');
  await expect.poll(()=>user?.username).toBe('EmailStudent');
  await expect(dialog.locator('.profile-name-display')).toContainText('@EmailStudent');
});

test('account sign-in recovers after the server becomes available',async({page})=>{
  let available=false,configRequests=0;
  await page.route('**/api/accounts/**',route=>{
    const path=new URL(route.request().url()).pathname;
    if(path.endsWith('/config')){
      configRequests++;
      return available
        ? route.fulfill({json:{configured:true,clientId:'123456789-test.apps.googleusercontent.com',emailConfigured:true}})
        : route.fulfill({status:503,json:{error:'Сервис аккаунтов временно недоступен'}});
    }
    if(path.endsWith('/me'))return route.fulfill({json:{user:null,csrf:null}});
    return route.fulfill({json:{ok:true}});
  });
  await seedSyntheticProfile(page);
  await page.goto('/#/progress');
  await page.locator('.topbar .profile-identity').click();
  const dialog=page.getByRole('dialog');
  await expect(dialog.getByRole('alert')).toHaveText('Сервис аккаунтов временно недоступен');
  const requestsBeforeRetry=configRequests;
  available=true;
  await dialog.getByRole('button',{name:'Повторить подключение',exact:true}).click();
  await dialog.getByRole('button',{name:'Войти по почте',exact:true}).click();
  await expect(dialog.getByLabel('Твоя почта')).toBeVisible();
  expect(configRequests).toBeGreaterThan(requestsBeforeRetry);
});

test('sign-in restores cloud settings automatically and logout returns to the separate guest profile',async({page})=>{
  let signedIn=false;
  const progress={version:1,completed:{'hello-web':'2026-10-24T12:00:00Z'},attempts:[],lessonLearning:{},lessonPractice:{}};
  const state={settings:{theme:'light',interfaceLanguage:'en',fontSize:20,wordWrap:false},learningPreferences:{version:1,interests:[],dailyGoal:null,onboarding:{status:'skipped',at:'2026-10-24T12:00:00Z'}}};
  await page.route('https://accounts.google.com/gsi/client',route=>route.fulfill({contentType:'application/javascript',body:`window.google={accounts:{id:{initialize(){},renderButton(){},disableAutoSelect(){}}}};`}));
  await page.route('**/api/accounts/**',route=>{
    const path=new URL(route.request().url()).pathname;
    if(path.endsWith('/config'))return route.fulfill({json:{configured:true,clientId:'123456789-test.apps.googleusercontent.com'}});
    if(path.endsWith('/me'))return route.fulfill({json:{user:signedIn?{id:'cloud-student',username:'SyncedStudent',admin:false}:null,csrf:signedIn?'synthetic-csrf':null}});
    if(path.endsWith('/progress'))return route.fulfill({json:{progress,state,stateRevision:1}});
    if(path.endsWith('/logout'))signedIn=false;
    return route.fulfill({json:{ok:true}});
  });
  await seedSyntheticProfile(page,{theme:'dark',interfaceLanguage:'ru'});
  signedIn=true;
  await page.reload();
  await page.goto('/#/progress');
  await expect(page.locator('html')).toHaveAttribute('data-theme','light');
  await expect(page.locator('html')).toHaveAttribute('lang','en');
  await page.locator('.topbar .profile-identity').click();
  await expect(page.getByRole('button',{name:'Enable sync',exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'Sign out',exact:true}).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
  await expect(page.locator('html')).toHaveAttribute('lang','ru');
  await expect.poll(()=>new URL(page.url()).hash).toBe('#/onboarding');
  expect(await page.evaluate(async()=>{const {loadProfile}=await import('/src/storage/database.ts');return (await loadProfile())?.settings.cloudSyncAccountId;})).toBeUndefined();
});


for(const width of [1440,390])test('Google frame activation respects shared motion at '+width,async({page})=>{
  await page.setViewportSize({width,height:900});
  await page.addInitScript(()=>{
    if(window!==window.top)return;
    const state=window as unknown as {googleActivations:number;googleEffects:Animation[]};
    state.googleActivations=0;
    state.googleEffects=[];
    const animate=Element.prototype.animate;
    Element.prototype.animate=function(...args){
      const animation=animate.apply(this,args);
      if(this.classList.contains('google-provider-icon'))state.googleEffects.push(animation);
      return animation;
    };
  });
  await page.route('**/api/accounts/**',route=>{
    const action=new URL(route.request().url()).pathname.split('/').at(-1);
    if(action==='config')return route.fulfill({json:{configured:true,clientId:'123456789-test.apps.googleusercontent.com'}});
    if(action==='me')return route.fulfill({json:{user:null,csrf:null}});
    if(action==='challenge')return route.fulfill({json:{nonce:'synthetic-nonce',csrf:'synthetic-challenge'}});
    throw new Error('Unexpected account mutation in the motion test');
  });
  await page.route('https://accounts.google.com/gsi/client',route=>route.fulfill({contentType:'application/javascript',body:
    "window.google={accounts:{id:{initialize(){},disableAutoSelect(){},renderButton(host,options){const frame=document.createElement('iframe');frame.width='40';frame.height='40';frame.src='https://accounts.google.com/gsi/codepath-motion-test';window.googleActivate=()=>{window.googleActivations++;options.click_listener();};host.append(frame);}}}};",
  }));
  await page.route('https://accounts.google.com/gsi/codepath-motion-test',route=>route.fulfill({contentType:'text/html',body:
    '<button style="position:absolute;inset:0">G</button><script>document.querySelector("button").addEventListener("click",()=>parent.postMessage("test-activate","*"))</script>',
  }));
  await seedSyntheticProfile(page);
  await page.goto(width>760?'/#/progress':'/#/settings');
  if(width>760)await page.locator('.topbar .profile-identity').click();
  else await page.locator('.topbar .profile-identity').click();
  const entry=page.getByRole('dialog');
  const google=entry.locator('.google-provider-icon');
  const button=google.frameLocator('iframe').getByRole('button',{name:'G',exact:true});
  const mail=entry.getByRole('button',{name:'Войти по почте',exact:true});
  const translation=(control:typeof google)=>control.evaluate(el=>getComputedStyle(el).translate);
  await expect(google).toHaveAttribute('aria-busy','false');
  await expect(page.locator('html')).toHaveAttribute('data-motion','on');
  const supportsHover=await page.evaluate(()=>matchMedia('(hover:hover)').matches&&matchMedia('(prefers-reduced-motion:no-preference)').matches);
  if(width>760&&supportsHover){
    await mail.hover();
    await expect.poll(()=>translation(mail)).toBe('0px -2px');
    await expect(google).toHaveCSS('transition-property',/translate/);
  }else{
    await expect.poll(()=>translation(mail)).toBe('none');
    await expect.poll(()=>translation(google)).toBe('none');
  }
  // Google Identity Services owns the cross-origin iframe click. Invoke its
  // rendered click callback from the mock after confirming the iframe is ready.
  await expect(button).toBeVisible();
  await page.evaluate(()=>((window as unknown as {googleActivate:()=>void}).googleActivate)());
  const read=()=>page.evaluate(()=>{
    const state=window as unknown as {googleActivations:number;googleEffects:Animation[]};
    return {activations:state.googleActivations, effects:state.googleEffects.map(effect=>effect.id)};
  });
  await expect.poll(read).toEqual({activations:1,effects:[]});
  await page.emulateMedia({reducedMotion:'reduce'});
  await expect(page.locator('html')).toHaveAttribute('data-motion','off');
  await expect.poll(()=>translation(google)).toBe('none');
  await page.evaluate(()=>((window as unknown as {googleActivate:()=>void}).googleActivate)());
  await expect.poll(read).toEqual({activations:2,effects:[]});
});

test('Google popup focus cannot restore an older guest session after sign-in', async ({page}) => {
  await seedSyntheticProfile(page);
  const session = {user:{id:'returning-user', username:'Returning', admin:false, provider:'google'}, csrf:'test-csrf'};
  let signedIn = false, delayGuest = false, challenges = 0;
  let releaseGuest!: () => void, releaseProfile!: () => void;
  const guest = new Promise<void>(resolve => {releaseGuest = resolve;});
  const profile = new Promise<void>(resolve => {releaseProfile = resolve;});
  await page.route('https://accounts.google.com/gsi/client', route => route.fulfill({
    contentType:'application/javascript',
    body:`window.google={accounts:{id:{initialize(o){this.o=o},renderButton(el){
      const b=document.createElement('button');b.textContent='Google test sign-in';
      b.onclick=()=>this.o.callback({credential:'synthetic'});el.append(b);
    }}}}`
  }));
  await page.route('**/api/accounts/**', async route => {
    const path = new URL(route.request().url()).pathname.split('/').pop();
    if(path==='config')return route.fulfill({json:{configured:true,clientId:'test.apps.googleusercontent.com'}});
    if(path==='challenge')return route.fulfill({json:{nonce:String(++challenges),csrf:'test'}});
    if(path==='me'){
      const result=signedIn?session:{user:null,csrf:null};
      if(delayGuest && !signedIn)await guest;
      return route.fulfill({json:result});
    }
    if(path==='google'){signedIn=true;return route.fulfill({json:session});}
    if(path==='progress'){
      await profile;
      return route.fulfill({json:{progress:{version:1,completed:{},attempts:[],lessonLearning:{},lessonPractice:{}},state:null,stateRevision:0}});
    }
    return route.fulfill({json:{ok:true}});
  });
  await page.goto('/#/progress');
  await page.locator('.topbar .profile-identity').click();
  const button=page.getByRole('button',{name:'Google test sign-in'});
  await expect(button).toBeVisible();
  delayGuest=true;
  const stale=page.waitForResponse('**/api/accounts/me');
  await Promise.all([page.waitForRequest('**/api/accounts/me'),page.evaluate(()=>window.dispatchEvent(new Event('focus')))]);
  await Promise.all([page.waitForRequest('**/api/accounts/progress'),button.click()]);
  releaseGuest();
  await (await stale).finished();
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const restored=page.waitForEvent('framenavigated', frame => frame===page.mainFrame());
  releaseProfile();
  await restored;
  await expect(page.locator('.topbar .profile-identity')).toContainText('Returning',{timeout:5000});
  await page.reload();
  await expect(page.locator('.topbar .profile-identity')).toContainText('Returning');
});

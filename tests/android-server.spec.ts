import {test,expect} from '@playwright/test';
import {seedSyntheticProfile} from './controls-helpers';
test('offline Android makes the missing secure account server clear instead of showing dead sign-in buttons',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.addInitScript(()=>{const set=()=>{if(document.documentElement){document.documentElement.dataset.platform='android-preview';observer.disconnect();}};const observer=new MutationObserver(set);observer.observe(document,{childList:true,subtree:true});set();});
 await page.route('**/api/**',route=>route.fulfill({status:503,contentType:'application/json',body:'{"error":"Unavailable"}'}));
 await seedSyntheticProfile(page);
 await expect(page.getByRole('status').filter({hasText:'нужен защищённый сервер аккаунтов'})).toBeVisible();
 await expect(page.getByRole('button',{name:'Войти по почте',exact:true})).toBeDisabled();
 await expect(page.getByRole('button',{name:'Войти через Google',exact:true})).toBeDisabled();
});

test('Android navigation slides its bright active segment and respects reduced motion',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.addInitScript(()=>{const set=()=>{if(document.documentElement){document.documentElement.dataset.platform='android-preview';observer.disconnect();}};const observer=new MutationObserver(set);observer.observe(document,{childList:true,subtree:true});set();});
 await seedSyntheticProfile(page);
 const nav=page.locator('.mobile-nav');
 await nav.locator('a').first().click();
 await expect(nav).toHaveAttribute('data-active-index','0');
 const lens=nav.locator('.mobile-nav-indicator');
 const before=await lens.evaluate(element=>{
   const animate=element.animate.bind(element);
   element.animate=(frames,options)=>{
     const animation=animate(frames,options);
     if(animation.id==='codepath-dock-travel')element.dataset.moves=String(Number(element.dataset.moves||0)+1);
     return animation;
   };
   return getComputedStyle(element).transform;
 });
 await nav.locator('a').nth(1).click();
 await expect(page).toHaveURL(/learn/);
 await page.waitForTimeout(500);
 await expect(lens).toHaveAttribute('data-moves','1');
 const after=await lens.evaluate(element=>getComputedStyle(element).transform);
 expect(after).not.toBe(before);
 await page.emulateMedia({reducedMotion:'reduce'});
 await nav.locator('a').nth(2).click();
 await expect(page).toHaveURL(/playground/);
 await expect(lens).toHaveAttribute('data-moves','1');
 const safeMotion=await nav.evaluate(element=>({transition:getComputedStyle(element.querySelector('.mobile-nav-indicator')!).transitionDuration,label:getComputedStyle(element.querySelector('a[aria-current="page"] span')!).animationName}));
 expect(safeMotion.transition).toBe('0s');
 expect(safeMotion.label).toBe('none');
});

test('offline Android model cards are two-column and a tap starts the selected model download',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 const actions:string[]=[];
 await page.addInitScript(()=>{
  const setPlatform=()=>{if(document.documentElement){document.documentElement.dataset.platform='android-preview';observer.disconnect();}};const observer=new MutationObserver(setPlatform);observer.observe(document,{childList:true,subtree:true});setPlatform();
  const models:any[]=[
   {id:'smollm2-135m-instruct-q3ks',title:'SmolLM2 · 135M · Q3_K_S',family:'SmolLM2',bytes:88201792,installed:false,eligible:true,source:'https://huggingface.co/model',license:'Apache-2.0',quality:'Test model'},
   {id:'qwen3-06b-q8',title:'Qwen3 · 0.6B · Q8_0',family:'Qwen3',bytes:804753632,installed:false,eligible:true,source:'https://huggingface.co/model',license:'Apache-2.0',quality:'Test model'},
  ];
  (window as any).__modelActions=[];
  const channel:any={onmessage:null,postMessage(raw:string){const request=JSON.parse(raw);(window as any).__modelActions.push(request.action+':'+(request.modelId??''));queueMicrotask(()=>{
   if(request.action==='catalog')channel.onmessage?.({data:JSON.stringify({id:request.id,state:'catalog',payload:{models,selectedModelId:''}})});
   else if(request.action==='download'){models[0].installed=true;models[0].selected=false;channel.onmessage?.({data:JSON.stringify({id:request.id,state:'installed',payload:{modelId:request.modelId,downloadedBytes:models[0].bytes,totalBytes:models[0].bytes}})});}
  });}};
  (window as any).CodePathDeviceAssistant=channel;
 });
 await page.route('**/api/**',route=>route.fulfill({status:503,contentType:'application/json',body:'{"error":"Unavailable"}'}));
 await seedSyntheticProfile(page);
 await page.goto('/#/onboarding?step=ai');
 await page.getByRole('radio',{name:/На этом устройстве/}).click();
 await expect(page.locator('.ai-model-family')).toHaveCount(2);
 const familyRects=await page.locator('.ai-model-family').evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().left));
 expect(familyRects[0]).toBeLessThan(familyRects[1]);
 await page.locator('.ai-model-family').first().locator('summary').click();
 await page.getByRole('radio',{name:/SmolLM2/}).click();
 await expect(page.locator('.ai-setup-download')).toContainText('Файлы модели на устройстве');
 await expect(page.getByRole('button',{name:'Использовать модель'})).toBeVisible();
 expect(await page.evaluate(()=> (window as any).__modelActions)).toContain('download:smollm2-135m-instruct-q3ks');
});

test('Android shared-server mode does not present blocked Google sign-in as working',async({browser})=>{
 const context=await browser.newContext({userAgent:'Mozilla/5.0 CodePathAndroidRemote/1'}),page=await context.newPage();let googleRequests=0;
 try{
   await seedSyntheticProfile(page);
   await page.route('https://accounts.google.com/**',route=>{googleRequests++;return route.abort();});
   await page.route('**/api/accounts/**',route=>route.fulfill({json:route.request().url().endsWith('/config')?{configured:true,clientId:'123456789-test.apps.googleusercontent.com',emailConfigured:true}:{user:null,csrf:null}}));
   await page.goto('/#/settings');await page.reload();
   await expect(page.getByRole('status').filter({hasText:'В этой APK вход Google ещё не подключён'}).first()).toBeVisible();
   await page.getByRole('button',{name:'Войти по почте',exact:true}).first().click();
   await expect(page.getByRole('textbox',{name:'Твоя почта',exact:true})).toBeVisible();
   expect(googleRequests).toBe(0);
 }finally{await context.close();}
});

test('Android shared-server exposes hosted AI mode, installed model choice, and API setup',async({browser})=>{
 const context=await browser.newContext({userAgent:'Mozilla/5.0 CodePathAndroidRemote/1'}),page=await context.newPage();
 try{
   await page.route('**/api/tutor/status',route=>route.fulfill({json:{available:true,configured:true,session:'synthetic',providerKind:'local',engine:'embedded',state:'ready'}}));
   await page.route('**/api/tutor/setup',route=>route.fulfill({json:{session:'synthetic',mode:'none',modelId:'qwen3-8b-q4km',engine:'embedded',models:[{id:'qwen3-8b-q4km',title:'Qwen3 8B Q4_K_M',bytes:5030000000,installed:true,source:'local',license:'Apache-2.0'}],download:null}}));
   await seedSyntheticProfile(page);
   await page.goto('/#/settings?section=ai');
   const local=page.getByRole('radio',{name:/На сервере CodePath/});
   const api=page.getByRole('radio',{name:/Через API/});
   await expect(local).toBeEnabled();
   await expect(api).toBeEnabled();
   await local.click();
   await expect(page.getByText('Локальная модель работает на защищённом сервере')).toBeVisible();
   await page.locator('.ai-model-family summary').first().click();
   await expect(page.getByRole('radio',{name:/Qwen3 8B Q4_K_M/})).toBeVisible();
   await expect(page.getByText('В этой Android-сборке ИИ пока недоступен.')).toHaveCount(0);
 }finally{await context.close();}
});

test('Android shared-server email registration and API setup stay on the configured app origin',async({browser})=>{
 const context=await browser.newContext({userAgent:'Mozilla/5.0 CodePathAndroidRemote/1'}),page=await context.newPage();
 let user:{id:string;username:string|null;admin:boolean;provider:'email'}|null=null;
 const origins=new Set<string>();let setupRequest:Record<string,unknown>|null=null;
 try{
   await page.route('**/*',async route=>{
    const url=new URL(route.request().url());origins.add(url.origin);
    if(url.pathname.startsWith('/api/accounts/')){
     const body=route.request().method()==='POST'?route.request().postDataJSON():{};
     if(url.pathname.endsWith('/config'))return route.fulfill({json:{configured:true,emailConfigured:true}});
     if(url.pathname.endsWith('/me'))return route.fulfill({json:{user,csrf:user?'synthetic-session-csrf':null}});
     if(url.pathname.endsWith('/email/start'))return route.fulfill({json:{csrf:'synthetic-email-csrf',retryAfter:60}});
     if(url.pathname.endsWith('/email/verify')){user={id:'android-email-user',username:null,admin:false,provider:'email'};return route.fulfill({json:{user,csrf:'synthetic-session-csrf'}});}
     if(url.pathname.endsWith('/username')){user={...user!,username:String(body.username)};return route.fulfill({json:{user}});}
     if(url.pathname.endsWith('/progress'))return route.fulfill({json:{progress:body.progress??{version:1,completed:{},attempts:[],lessonLearning:{},lessonPractice:{}},state:body.state??null,stateRevision:1}});
     if(url.pathname.endsWith('/activity'))return route.fulfill({json:{ok:true}});
     throw new Error('Unexpected account endpoint '+url.pathname);
    }
    if(url.pathname==='/api/tutor/status')return route.fulfill({json:{available:true,configured:true,session:'synthetic-ai',providerKind:'cloud',engine:'openrouter',state:'ready'}});
    if(url.pathname==='/api/tutor/setup')return route.fulfill({json:{session:'synthetic-ai',mode:setupRequest?'api':'none',modelId:'qwen3-8b-q4km',models:[],download:null}});
    if(url.pathname==='/api/tutor/setup/select'){
     setupRequest=route.request().postDataJSON();
     expect(setupRequest).toMatchObject({mode:'api',provider:'openrouter',paidAllowed:false,freeConfirmed:false});
     return route.fulfill({json:{ok:true}});
    }
    if(url.origin!=='http://127.0.0.1:5174')return route.abort();
    return route.continue();
   });
   await page.setViewportSize({width:390,height:844});
   await seedSyntheticProfile(page);
   const compact=await page.evaluate(()=>({platform:document.documentElement.dataset.platform,topbar:document.querySelector('.topbar')!.getBoundingClientRect().height,nav:document.querySelector('.mobile-nav')!.getBoundingClientRect().height,buttons:[...document.querySelectorAll('.mobile-nav a')].map(link=>({height:link.getBoundingClientRect().height,fit:link.querySelector('span')!.scrollWidth<=link.querySelector('span')!.clientWidth}))}));
   expect(compact.platform).toBe('android-preview');expect(compact.topbar).toBe(48);expect(compact.nav).toBe(72);expect(compact.buttons.every(button=>button.height===58&&button.fit)).toBe(true);
   await page.goto('/#/progress');
   await page.getByRole('button',{name:'Войти по почте',exact:true}).first().click();
   await page.getByRole('textbox',{name:'Твоя почта',exact:true}).fill('student@example.test');
   await page.getByRole('button',{name:'Получить код',exact:true}).click();
   await page.getByRole('textbox',{name:'Код из письма',exact:true}).fill('123456');
   await page.getByRole('button',{name:'Войти',exact:true}).click();
   const dialog=page.getByRole('dialog');
   const username=dialog.getByRole('textbox',{name:'Имя пользователя'});
   await username.fill('android_student');await username.press('Enter');
   await expect(dialog).toHaveCount(0);
   await expect(page.locator('.sidebar .profile-identity')).toContainText('android_student');
   await page.goto('/#/settings?section=ai');
   await page.getByRole('radio',{name:/Через API/}).click();
   await page.getByLabel('API-ключ').fill('synthetic-not-a-real-key');
   await page.getByRole('button',{name:'Подключить',exact:true}).click();
   await expect(page.getByRole('status').filter({hasText:'Подключение проверено'})).toBeVisible();
   expect(setupRequest).not.toBeNull();
   expect(setupRequest?.apiKey).toBe('synthetic-not-a-real-key');
   expect([...origins]).toEqual(['http://127.0.0.1:5174']);
 }finally{await context.close();}
});

test('Android shared-server sends tutor requests to CodePath and renders the server answer',async({browser})=>{
 const context=await browser.newContext({userAgent:'Mozilla/5.0 CodePathAndroidRemote/1'}),page=await context.newPage();
 let sent:Array<{body:Record<string,unknown>;session:string|null}>=[];
 try{
   await page.route('**/api/accounts/**',route=>{
    const pathname=new URL(route.request().url()).pathname;
    return route.fulfill({json:pathname.endsWith('/config')?{configured:false}:{user:null,csrf:null}});
   });
   await page.route('**/api/tutor/status',route=>route.fulfill({json:{available:true,configured:true,session:'synthetic-android-tutor',providerKind:'cloud',engine:'openrouter',state:'configured'}}));
   await page.route('**/api/tutor',route=>{
    sent.push({body:route.request().postDataJSON(),session:route.request().headers()['x-codepath-session']??null});
    return route.fulfill({json:{source:'external-model',providerKind:'cloud',text:'Ответ от тестового сервера CodePath.',recommendations:[]}});
   });
   await seedSyntheticProfile(page);
   await page.evaluate(async()=>{const {loadProfile,saveProfile}=await import('/src/storage/database.ts');const profile=(await loadProfile())!;profile.aiSetup={mode:'local',modelId:'qwen3-8b-q4km'};await saveProfile(profile);});
   await page.reload();
   await page.goto('/#/learn/python-first-program/practice');
   await expect(page.locator('.tutor-workbench')).toBeVisible();
   await page.getByRole('textbox',{name:'Твой вопрос',exact:true}).fill('Объясни, как print выводит текст');
   await page.getByRole('button',{name:'Отправить наставнику',exact:true}).click();
   await expect(page.locator('.tutor-answer')).toContainText('Ответ от тестового сервера CodePath');
   expect(sent).toHaveLength(1);
   expect(sent[0].session).toBe('synthetic-android-tutor');
   expect(sent[0].body).toMatchObject({intent:'help',consent:true,languageId:'python'});
 }finally{await context.close();}
});

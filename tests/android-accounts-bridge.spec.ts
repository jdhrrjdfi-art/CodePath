import { expect, test } from '@playwright/test';

test.use({
  viewport: { width: 375, height: 800 },
  userAgent: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36 CodePathAndroidApp/1',
});

test('Android recovers a cold network failure, opens all providers and re-reads the session after browser login', async ({page})=>{
  await page.addInitScript(()=>{
    let signedIn=sessionStorage.getItem('browser-login')==='discord', first=!signedIn;
    const browser={
      onmessage:null as null|((event:MessageEvent<string>)=>void),
      postMessage(provider:string){
        if(provider==='ready')return;
        sessionStorage.setItem('browser-login',provider);
        if(provider==='discord'){
          signedIn=true;
          browser.onmessage?.(new MessageEvent('message',{data:'success'}));
        }
      }
    };
    const accounts={
      onmessage:null as null|((event:MessageEvent<string>)=>void),
      postMessage(raw:string){
        const {id,path}=JSON.parse(raw);
        const body=path==='config'?{configured:true,clientId:'test',emailConfigured:true,githubConfigured:true,discordConfigured:true}:
          path==='me'?{user:signedIn?{id:'student',username:'Student',admin:false}:null,csrf:signedIn?'test':null}:
          {progress:{version:1,completed:{},attempts:[],lessonLearning:{},lessonPractice:{}},state:null,stateRevision:0};
        if(signedIn && path==='me')sessionStorage.setItem('browser-me','yes');
        const status=first?503:200;
        first=false;
        queueMicrotask(()=>accounts.onmessage?.(new MessageEvent('message',{data:JSON.stringify({id,status,body})})));
      }
    };
    Object.assign(window,{CodePathAccounts:accounts,CodePathSignIn:browser});
  });
  await page.goto('/#/settings');
  await page.getByRole('banner').getByRole('button',{name:'Гость',exact:true}).click();
  const dialog=page.getByRole('dialog');
  await expect(dialog.getByRole('button',{name:'Войти по почте'})).toBeEnabled();
  for(const provider of ['Google','GitHub','Discord']){
    await dialog.getByRole('button',{name:'Войти через '+provider}).click();
    // A successful browser exchange replaces the guest profile and reloads the app.
    if(provider==='Discord') await expect(page.getByRole('banner').getByRole('button',{name:'Student',exact:true})).toBeVisible();
    await expect.poll(()=>page.evaluate(()=>sessionStorage.getItem('browser-login'))).toBe(provider.toLowerCase());
  }
  await expect.poll(()=>page.evaluate(()=>sessionStorage.getItem('browser-me'))).toBe('yes');
  await expect(page.getByRole('banner').getByRole('button',{name:'Student',exact:true})).toBeVisible();
  await page.reload();
  await page.goto('/#/settings');
  await expect(page.getByRole('banner').getByRole('button',{name:'Student',exact:true})).toBeVisible();
});

test('standalone email login uses the account bridge and opens the code entry form', async ({ page }) => {
  await page.addInitScript(() => {
    const user = { id: 'android-test', username: 'TestStudent', provider: 'email', admin: false };
    const bridge = {
      onmessage: null as null | ((event: MessageEvent<string>) => void),
      postMessage(raw: string) {
        const request = JSON.parse(raw);
        const data = request.body ? JSON.parse(request.body) : {};
        if (request.path === 'email/verify' && request.method === 'POST' && data.code === '123456' &&
            request['X-CodePath-Csrf'] === 'synthetic-csrf') sessionStorage.setItem('signed-in', 'yes');
        const signedIn = sessionStorage.getItem('signed-in') === 'yes';
        if (signedIn && request.path === 'me' && request.method === 'GET') sessionStorage.setItem('session-read','yes');
        if (signedIn && request.path === 'progress' && data.action === 'read' &&
            request['X-CodePath-Account-Id'] === user.id && request['X-CodePath-Csrf'] === 'session-csrf') {
          sessionStorage.setItem('progress-authorized','yes');
        }
        const body = request.path === 'config'
          ? { configured: true, emailConfigured: true, githubConfigured: false, clientId: '' }
          : request.path === 'email/start'
            ? { csrf: 'synthetic-csrf', retryAfter: 60 }
            : request.path === 'progress'
              ? { progress:data.progress ?? {version:1,completed:{},attempts:[],lessonLearning:{},lessonPractice:{}}, state:null, stateRevision:0 }
              : signedIn ? { user, csrf: 'session-csrf' } : { user: null, csrf: null };
        setTimeout(() => bridge.onmessage?.(new MessageEvent('message', {
          data: JSON.stringify({ id: request.id, status: 200, body }),
        })), 0);
      },
    };
    Object.assign(window, { CodePathAccounts: bridge });
  });
  await page.route('**/api/accounts/**', route => route.abort());
  await page.goto('/#/settings');
  await page.getByRole('banner').getByRole('button', { name: 'Гость', exact: true }).click();
  const email = page.getByRole('dialog').getByRole('button', { name: 'Войти по почте', exact: true });
  await expect(email).toBeEnabled();
  await page.evaluate(()=>{
    document.addEventListener('animationstart',event=>{
      if(event.animationName==='account-step-in' && (event.target as Element).matches('.account-login-step'))
        sessionStorage.setItem('entrances',String(Number(sessionStorage.getItem('entrances'))+1));
    });
  });
  await email.click();
  await expect.poll(()=>page.evaluate(()=>sessionStorage.getItem('entrances'))).toBe('1');
  await expect(page.locator('.account-login-step')).toHaveCSS('backdrop-filter',/blur/);
  await page.getByLabel('Твоя почта').fill('synthetic@example.test');
  await page.getByRole('button', { name: 'Получить код', exact: true }).click();
  await expect(page.getByLabel('Код из письма')).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>sessionStorage.getItem('entrances'))).toBe('2');
  await expect(page.getByText('Отправка кодов ещё не настроена')).toHaveCount(0);
  const resend = page.getByRole('button', { name: /Отправить ещё раз/ });
  await expect(resend).toHaveClass('account-inline-action');
  expect(await resend.evaluate(button => getComputedStyle(button).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
  await expect(page.locator('.account-profile-sheet .sheet-close-icon')).toBeVisible();
  await page.locator('.sheet-close-icon').click();
  await page.getByRole('banner').getByRole('button',{name:'Гость',exact:true}).click();
  await expect(page.getByRole('button',{name:'Создать аккаунт по почте',exact:true})).toHaveCount(0,{timeout:500});
  await email.click();
  await expect(page.getByLabel('Код из письма')).toBeVisible();
  const rect=(await page.locator('dialog[open]').boundingBox())!;
  expect(rect.height).toBeLessThan(750);
  expect(rect.width).toBeLessThan(365);
  await page.getByLabel('Код из письма').fill('123456');
  await expect.poll(()=>page.evaluate(()=>sessionStorage.getItem('progress-authorized'))).toBe('yes');
  await page.evaluate(()=>sessionStorage.removeItem('session-read'));
  await page.reload();
  await expect.poll(()=>page.evaluate(()=>sessionStorage.getItem('session-read'))).toBe('yes');
  // A new profile resumes setup on Home. Its account menu lives in Settings.
  await page.goto('/#/settings');
  await expect(page.getByRole('banner').getByRole('button',{name:'TestStudent',exact:true})).toBeVisible();
});

test('browser DNS failure keeps email available and does not repeat a code request',async({page})=>{
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'onLine',{get:()=>false});
    const login={onmessage:null as null|((event:MessageEvent)=>void),postMessage(value:string){
      if(value==='google')login.onmessage?.(new MessageEvent('message',{data:'browser-dns'}));
    }};
    const accounts={onmessage:null as null|((event:MessageEvent)=>void),postMessage(raw:string){
      const {id,path}=JSON.parse(raw);
      const submit=path==='email/start';
      if(submit)sessionStorage.setItem('attempts',String(Number(sessionStorage.getItem('attempts'))+1));
      const body=submit?{connection:'dns'}:path==='config'?{configured:true,emailConfigured:true,clientId:'test'}:{user:null,csrf:null};
      queueMicrotask(()=>accounts.onmessage?.(new MessageEvent('message',{data:JSON.stringify({id,status:submit?503:200,body})})));
    }};
    Object.assign(window,{CodePathAccounts:accounts,CodePathSignIn:login});
  });
  await page.goto('/#/settings');
  await page.getByRole('banner').getByRole('button',{name:'Гость',exact:true}).click();
  const dialog=page.getByRole('dialog');
  await dialog.getByRole('button',{name:'Войти через Google'}).click();
  await expect(dialog.getByRole('alert')).toContainText('Браузер не находит');
  await dialog.getByRole('button',{name:'Войти по почте'}).click();
  await dialog.getByLabel('Твоя почта').fill('student@example.test');
  await dialog.getByRole('button',{name:'Получить код'}).click();
  await expect(dialog.getByRole('alert')).toContainText('Не удалось найти сервер cpdth.pages.dev');
  expect(await page.evaluate(()=>sessionStorage.getItem('attempts'))).toBe('1');
});

test('accounts and tutor recover after delayed validation without replaying a prompt',async({page})=>{
  await page.goto('/');
  const result=await page.evaluate(async()=>{
    const {androidTutorRequest,androidAccountRequest}=await import('/src/accounts/android-request.ts');
    const calls:Record<string,number>={};
    const modes:boolean[]=[];
    const bridge={onmessage:null as null|((event:MessageEvent)=>void),postMessage(raw:string){
      const {id,path}=JSON.parse(raw);
      if(path==='config')modes.push(JSON.parse(raw).retry);
      calls[path]=(calls[path]??0)+1;
      const fail=calls[path]<4;
      const body=fail?{connection:'dns'}:{available:true};
      queueMicrotask(()=>bridge.onmessage?.(new MessageEvent('message',{data:JSON.stringify({id,status:fail?503:200,body})})));
    }};
    Object.assign(window,{CodePathAccounts:bridge});
    const [config,session,tutor]=await Promise.all([
      androidAccountRequest('config'),androidAccountRequest('me'),androidTutorRequest(bridge,'/api/tutor/status',{})
    ]);
    const failed=await androidTutorRequest(bridge,'/api/tutor',{method:'POST',body:'{}'}).then(()=>false,()=>true);
    return {statuses:[config.status,session.status,tutor.status],failed,calls,modes};
  });
  expect(result).toEqual({statuses:[200,200,200],failed:true,modes:[false,true,true,true],calls:{config:4,me:4,'/api/tutor/status':4,'/api/tutor':1}});
});

test('retry only a connection failure before Android wrote any request headers',async({page})=>{
  await page.goto('/');
  const result=await page.evaluate(async()=>{
    const {androidAccountRequest,androidTutorRequest}=await import('/src/accounts/android-request.ts');
    const sent:string[]=[];
    const bridge={onmessage:null as null|((e:MessageEvent<string>)=>void),postMessage(raw:string){
      const {id,path,retry}=JSON.parse(raw);
      sent.push(path);
      const body=retry?{ok:true}:{connection:'network'};
      queueMicrotask(()=>bridge.onmessage?.(new MessageEvent('message',{data:JSON.stringify({id,status:retry?200:503,beforeSend:path!=='email/verify',body})})));
    }};
    Object.assign(window,{CodePathAccounts:bridge});
    const email=await androidAccountRequest('email/start',{});
    const verify=await androidAccountRequest('email/verify',{});
    const tutor=await androidTutorRequest(bridge,'/api/tutor',{method:'POST',body:'{}'}).catch(()=>null);
    return [sent,email.status,verify.status,tutor?.status];
  });
  expect(result).toEqual([['email/start','email/start','email/verify','/api/tutor','/api/tutor'],200,503,200]);
});

test('a visible Android screen recovers after a cold service outage even without an online event',async({page})=>{
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'onLine',{get:()=>false});
    const services={onmessage:null as null|((e:MessageEvent<string>)=>void),postMessage(raw:string){
      const {id,path}=JSON.parse(raw);
      const failed=path==='config'&&!sessionStorage.getItem('service-restored');
      const body=failed?{connection:'network',phase:'tcp'}:path==='config'?{configured:true,emailConfigured:true}:{user:null,csrf:null};
      queueMicrotask(()=>services.onmessage?.(new MessageEvent('message',{data:JSON.stringify({id,status:failed?500:200,body})})));
    }};
    Object.assign(window,{CodePathAccounts:services});
  });
  await page.goto('/#/settings');
  await page.getByRole('banner').getByRole('button',{name:'Гость',exact:true}).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('TCP');
  await page.evaluate(()=>sessionStorage.setItem('service-restored','yes'));
  await expect(page.getByRole('dialog').getByRole('button',{name:'Войти по почте'})).toBeEnabled({timeout:8500});
});

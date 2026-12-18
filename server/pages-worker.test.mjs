import {afterEach,expect,it,vi} from 'vitest';
import worker from '../scripts/cloudflare/pages-worker.js';
afterEach(()=>vi.unstubAllGlobals());
it('secures public assets while preserving streamed content and status',async()=>{
 const result=await worker.fetch(new Request('https://cpdth.pages.dev/'),{ASSETS:{fetch:async()=>new Response('<html>CodePath</html>',{headers:{'Content-Type':'text/html'}})}});
 expect(result.status).toBe(200);expect(await result.text()).toBe('<html>CodePath</html>');
 expect(result.headers.get('X-Content-Type-Options')).toBe('nosniff');
 expect(result.headers.get('Content-Security-Policy')).toContain("frame-ancestors 'self'");
 expect(result.headers.get('Permissions-Policy')).toContain('microphone=()');
 expect(result.headers.get('Strict-Transport-Security')).toBe('max-age=15552000');
});
it('returns real 404 for unknown SPA fallbacks while keeping public pages and files accessible',async()=>{
 const env={ASSETS:{fetch:async()=>new Response('<html>CodePath</html>',{headers:{'Content-Type':'text/html'}})}};
 for(const route of ['/','/guide/','/about/','/privacy/'])expect((await worker.fetch(new Request('https://cpdth.pages.dev'+route),env)).status).toBe(200);
 const missing=await worker.fetch(new Request('https://cpdth.pages.dev/missing-page'),env);
 expect(missing.status).toBe(404);expect(missing.headers.get('X-Robots-Tag')).toBe('noindex');expect(await missing.text()).toContain('Страница не найдена');
 const file=await worker.fetch(new Request('https://cpdth.pages.dev/assets/fixture.js'),{ASSETS:{fetch:async()=>new Response('export{}',{headers:{'Content-Type':'text/javascript'}})}});
 expect(file.status).toBe(200);
});
it('rejects cross-site writes and never forwards arbitrary headers',async()=>{
 const fetch=vi.fn();vi.stubGlobal('fetch',fetch);
 const result=await worker.fetch(new Request('https://cpdth.pages.dev/api/accounts/github/link',{method:'POST',headers:{Origin:'https://evil.test','Sec-Fetch-Site':'cross-site'}}),{});
 expect(result.status).toBe(403);expect(fetch).not.toHaveBeenCalled();
});
it('allows provider callbacks but only redirects to the canonical settings page',async()=>{
 const fetch=vi.fn(async(_url,options)=>{expect(options.headers.get('Origin')).toBe('https://cpdth.pages.dev');expect(options.headers.get('X-CodePath-Site-Origin')).toBe('https://cpdth.pages.dev');return new Response(null,{status:303,headers:{Location:'https://cpdth.pages.dev/#/settings?profile=open','Set-Cookie':'cp_github=; HttpOnly; Secure; SameSite=Lax; Path=/api/accounts'}});});vi.stubGlobal('fetch',fetch);
 const result=await worker.fetch(new Request('https://cpdth.pages.dev/api/accounts/github/callback?code=fixture&state=fixture',{headers:{'Sec-Fetch-Site':'cross-site'}}),{});
 expect(result.status).toBe(303);expect(result.headers.get('Location')).toBe('https://cpdth.pages.dev/#/settings?profile=open');expect(result.headers.get('Set-Cookie')).toContain('HttpOnly');
 vi.stubGlobal('fetch',vi.fn(async()=>new Response(null,{status:303,headers:{Location:'https://evil.test/'}})));
 expect((await worker.fetch(new Request('https://cpdth.pages.dev/api/accounts/discord/callback'),{})).status).toBe(502);
});

it('authenticates the bounded Discord relay and forwards only fixed operations',async()=>{
 const {createHmac,randomBytes}=await import('node:crypto'),secret=randomBytes(32).toString('hex');
 const make=(input,time=String(Date.now()))=>{const body=JSON.stringify(input),signature=createHmac('sha256',secret).update(time+'\n'+body).digest('hex');return new Request('https://cpdth.pages.dev/api/internal/discord',{method:'POST',headers:{Authorization:'CodePath-HMAC '+signature,'X-CodePath-Relay-Time':time},body});};
 const fetch=vi.fn(async()=>Response.json({error:'invalid_grant'},{status:400}));vi.stubGlobal('fetch',fetch);
 const token={operation:'token',value:new URLSearchParams({grant_type:'authorization_code',redirect_uri:'https://cpdth.pages.dev/api/accounts/discord/callback',code:'invalid-fixture'}).toString()};
 const env={CODEPATH_DISCORD_RELAY_SECRET:secret};
 expect((await worker.fetch(make(token),env)).status).toBe(400);expect(fetch.mock.calls[0][0]).toBe('https://discord.com/api/oauth2/token');
 expect((await worker.fetch(make({operation:'identity',value:randomBytes(24).toString('hex')}),env)).status).toBe(400);expect(fetch.mock.calls[1][0]).toBe('https://discord.com/api/v10/users/@me');
 expect((await worker.fetch(make(token,String(Date.now()-60000)),env)).status).toBe(403);
 expect((await worker.fetch(make({...token,operation:'https://evil.test'}),env)).status).toBe(403);
 expect((await worker.fetch(make({...token,value:'x'.repeat(9000)}),env)).status).toBe(403);
 const bad=make(token);bad.headers.set('Authorization','CodePath-HMAC '+'0'.repeat(64));expect((await worker.fetch(bad,env)).status).toBe(403);
 const browser=make(token);browser.headers.set('Origin','https://cpdth.pages.dev');expect((await worker.fetch(browser,env)).status).toBe(403);
 expect(fetch).toHaveBeenCalledTimes(2);
});

it('normalizes infrastructure failures without leaking HTML or pretending login succeeded',async()=>{
 for(const status of [500,502,503,522]){
  vi.stubGlobal('fetch',vi.fn(async()=>new Response('<html>private infrastructure diagnostic</html>',{status,headers:{'Content-Type':'text/html'}})));
  const result=await worker.fetch(new Request('https://cpdth.pages.dev/api/accounts/me'),{});
  expect(result.status).toBe(503);expect(result.headers.get('Cache-Control')).toBe('no-store');
  expect(result.headers.get('Retry-After')).toBe('60');expect(result.headers.get('Content-Type')).toContain('application/json');
  expect(await result.json()).toEqual({error:'Сервис аккаунтов временно недоступен'});
 }
});
it('times out unavailable bootstrap reads and returns a safe 503',async()=>{
 const fetch=vi.fn((_url,options)=>new Promise((_resolve,reject)=>options.signal.addEventListener('abort',()=>reject(new Error('timeout')),{once:true})));
 vi.stubGlobal('fetch',fetch);
 const result=await worker.fetch(new Request('https://cpdth.pages.dev/api/accounts/config'),{});
 expect(result.status).toBe(503);expect(await result.json()).toEqual({error:'Сервис аккаунтов временно недоступен'});
},10000);
it('uses only a trusted HTTPS account origin from deployment configuration',async()=>{
 const fetch=vi.fn(async()=>Response.json({configured:false}));vi.stubGlobal('fetch',fetch);
 const req=()=>new Request('https://cpdth.pages.dev/api/accounts/config');
 expect((await worker.fetch(req(),{CODEPATH_ACCOUNTS_ORIGIN:'https://accounts.example.test'})).status).toBe(200);
 expect(fetch.mock.calls[0][0]).toBe('https://accounts.example.test/api/accounts/config');
 for(const value of ['http://example.test','https://example.test/path','https://example.test/?x=1','invalid'])expect((await worker.fetch(req(),{CODEPATH_ACCOUNTS_ORIGIN:value})).status).toBe(503);
 expect(fetch).toHaveBeenCalledTimes(1);
});

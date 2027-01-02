const accountsOrigin = 'https://codepath-188-120-253-90.sslip.io';
const siteOrigin = 'https://cpdth.pages.dev';
const discordTokenEndpoint='https://discord.com/api/oauth2/token';
const discordIdentityEndpoint='https://discord.com/api/v10/users/@me';

// The destination is deployment configuration, never client input.
function accountOrigin(env){
  if(!env.CODEPATH_ACCOUNTS_ORIGIN)return accountsOrigin;
  try {
    const url=new URL(env.CODEPATH_ACCOUNTS_ORIGIN);
    if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash)return null;
    return url.origin;
  }catch{return null;}
}

async function discordHandoff(request,env,headers){
  const url=new URL(request.url),code=url.searchParams.get('code'),state=url.searchParams.get('state');
  const challenge=request.headers.get('Cookie')?.match(/(?:^|;\s*)cp_discord=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1];
  if(!env.CODEPATH_DISCORD_RELAY_SECRET||!env.CODEPATH_DISCORD_CLIENT_ID||!env.CODEPATH_DISCORD_CLIENT_SECRET||!challenge||!/^[A-Za-z0-9_-]{1,128}$/.test(code??'')||!/^[A-Za-z0-9_-]{43}$/.test(state??''))throw new Error('Discord handoff unavailable');
  const prepared=await fetch(accountOrigin(env)+'/api/accounts/discord/prepare?state='+state,{headers,redirect:'manual',signal:AbortSignal.timeout(10000)});
  if(!prepared.ok)throw new Error('Discord link session expired');
  const exchange=await fetch(discordTokenEndpoint,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:env.CODEPATH_DISCORD_CLIENT_ID,client_secret:env.CODEPATH_DISCORD_CLIENT_SECRET,grant_type:'authorization_code',code,redirect_uri:siteOrigin+'/api/accounts/discord/callback'}),redirect:'manual',signal:AbortSignal.timeout(10000)});
  if(!exchange.ok)throw new Error('Discord token exchange unavailable');
  const token=await exchange.json();if(typeof token.access_token!=='string'||token.access_token.length>2048||token.token_type?.toLowerCase()!=='bearer')throw new Error('Invalid Discord token');
  const reply=await fetch(discordIdentityEndpoint,{headers:{Authorization:'Bearer '+token.access_token},redirect:'manual',signal:AbortSignal.timeout(10000)});
  if(!reply.ok)throw new Error('Discord identity unavailable');
  const identity=await reply.json();if(!/^\d{15,22}$/.test(identity.id??''))throw new Error('Invalid Discord identity');
  const subject='discord:'+identity.id,time=String(Date.now());
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(env.CODEPATH_DISCORD_RELAY_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const signature=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode([time,state,code,challenge,subject].join('\n')));
  headers.set('X-CodePath-Discord-Subject',subject);headers.set('X-CodePath-Discord-Time',time);
  headers.set('X-CodePath-Discord-Signature',Array.from(new Uint8Array(signature),byte=>byte.toString(16).padStart(2,'0')).join(''));
}

// Server-to-server only: two fixed Discord endpoints, no general-purpose proxy.
async function discordRelay(request,env){
  const deny=()=>Response.json({error:'Нет доступа'},{status:403});
  if(request.method!=='POST'||request.headers.has('Origin')||!env.CODEPATH_DISCORD_RELAY_SECRET)return deny();
  const time=request.headers.get('X-CodePath-Relay-Time')??'',signature=request.headers.get('Authorization')?.match(/^CodePath-HMAC ([a-f0-9]{64})$/)?.[1];
  if(!/^\d{13}$/.test(time)||Math.abs(Date.now()-Number(time))>30000||!signature)return deny();
  if(Number(request.headers.get('Content-Length')??0)>8192)return deny();
  const reader=request.body?.getReader();if(!reader)return deny();
  const chunks=[];let length=0;
  for(;;){const part=await reader.read();if(part.done)break;length+=part.value.byteLength;if(length>8192){await reader.cancel();return deny();}chunks.push(part.value);}
  const body=new Uint8Array(length);let offset=0;for(const chunk of chunks){body.set(chunk,offset);offset+=chunk.byteLength;}
  const text=new TextDecoder().decode(body);
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(env.CODEPATH_DISCORD_RELAY_SECRET),{name:'HMAC',hash:'SHA-256'},false,['verify']);
  const bytes=Uint8Array.from(signature.match(/../g),byte=>parseInt(byte,16));
  if(!await crypto.subtle.verify('HMAC',key,bytes,new TextEncoder().encode(time+'\n'+text)))return deny();
  let input;try{input=JSON.parse(text);}catch{return deny();}
  if(!['token','identity'].includes(input.operation)||typeof input.value!=='string'||input.value.length>4096||/[\r\n]/.test(input.value))return deny();
  try{
    const token=input.operation==='token';
    if(token){const params=new URLSearchParams(input.value);if(params.get('grant_type')!=='authorization_code'||params.get('redirect_uri')!==siteOrigin+'/api/accounts/discord/callback')return deny();}
    const reply=await fetch(token?discordTokenEndpoint:discordIdentityEndpoint,token?{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:input.value,redirect:'manual',signal:AbortSignal.timeout(10000)}:{headers:{Authorization:'Bearer '+input.value},redirect:'manual',signal:AbortSignal.timeout(10000)});
    return new Response(reply.body,{status:reply.status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
  }catch{return Response.json({error:'Discord временно недоступен'},{status:503});}
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if(url.pathname==='/api/internal/discord')return discordRelay(request,env);
    if (url.pathname.startsWith('/api/accounts/')) {
      const targetOrigin=accountOrigin(env);
      if(!targetOrigin)return Response.json({error:'Сервис аккаунтов временно недоступен'},{status:503,headers:{'Cache-Control':'no-store'}});
      const origin = request.headers.get('Origin');
      const oauthCallback=request.method==='GET'&&['/api/accounts/github/callback','/api/accounts/discord/callback'].includes(url.pathname);
      if ((origin && origin !== url.origin) || (!oauthCallback&&request.headers.get('Sec-Fetch-Site') === 'cross-site')) {
        return Response.json({ error: 'Источник запроса запрещён' }, { status: 403 });
      }
      if (!['GET', 'POST'].includes(request.method)) {
        return Response.json({ error: 'Метод недоступен' }, { status: 405 });
      }
      const headers = new Headers();
      for (const name of ['Content-Type', 'Cookie', 'X-CodePath-Csrf', 'X-CodePath-Account-Id']) {
        const value = request.headers.get(name);
        if (value) headers.set(name, value);
      }
      headers.set('Origin', siteOrigin);
      headers.set('X-CodePath-Site-Origin', siteOrigin);
      try {
        if(url.pathname==='/api/accounts/discord/callback'&&env.CODEPATH_DISCORD_RELAY_SECRET){
          try{await discordHandoff(request,env,headers);}catch{return new Response(null,{status:303,headers:{Location:siteOrigin+'/#/settings?signin=discord-error','Set-Cookie':'cp_discord=; HttpOnly; Secure; SameSite=Lax; Path=/api/accounts; Max-Age=0','Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});}
        }
        const upstream = await fetch(targetOrigin + url.pathname + url.search, {
          method: request.method,
          headers,
          body: request.method === 'POST' ? request.body : undefined,
          redirect: 'manual',
          // Bootstrap reads can fail fast when the account server is offline.
          // Keep the longer window for writes and OAuth callbacks.
          signal: AbortSignal.timeout(request.method === 'GET' && ['/api/accounts/config','/api/accounts/me'].includes(url.pathname) ? 6000 : 30000),
        });
        // Provider outage pages may be HTML. Never pass them off as account JSON
        // or propagate infrastructure diagnostics to a user's login form.
        if (upstream.status >= 500) {
          await upstream.body?.cancel();
          return Response.json({ error: 'Сервис аккаунтов временно недоступен' }, {
            status: 503,
            headers: { 'Cache-Control': 'no-store', 'Retry-After': '60', 'X-Content-Type-Options': 'nosniff' },
          });
        }
        if (upstream.status >= 300 && upstream.status < 400) {
          const location=new URL(upstream.headers.get('Location')??'',siteOrigin);
          if(!oauthCallback||upstream.status!==303||location.origin!==siteOrigin||location.pathname!=='/'||!location.hash.startsWith('#/settings'))return Response.json({error:'Некорректный ответ входа'},{status:502});
          const redirected=new Headers({'Location':location.href,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});
          for(const cookie of upstream.headers.getSetCookie())redirected.append('Set-Cookie',cookie);
          return new Response(null,{status:303,headers:redirected});
        }
        const responseHeaders = new Headers();
        responseHeaders.set('Content-Type', 'application/json; charset=utf-8');
        responseHeaders.set('Cache-Control', 'no-store');
        responseHeaders.set('X-Content-Type-Options', 'nosniff');
        for (const cookie of upstream.headers.getSetCookie()) responseHeaders.append('Set-Cookie', cookie);
        return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
      } catch {
        return Response.json({ error: 'Сервис аккаунтов временно недоступен' }, { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '60', 'X-Content-Type-Options': 'nosniff' } });
      }
    }
    if (url.pathname.startsWith('/api/')) {
      return Response.json({ error: 'Сервис пока не подключён' }, { status: 503 });
    }
    let asset=await env.ASSETS.fetch(request);
    // Hash routes live at '/'; unknown paths must not become successful home pages.
    const publicPages=new Set(['/','/index.html','/guide','/guide/','/guide/index.html','/about','/about/','/about/index.html','/privacy','/privacy/','/privacy/index.html']);
    if(asset.status===200&&asset.headers.get('Content-Type')?.includes('text/html')&&!publicPages.has(url.pathname)){
      asset=new Response('<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Страница не найдена | CodePath</title><style>body{margin:0;background:#161b1e;color:#e8eef1;font:18px/1.6 system-ui}main{max-width:640px;margin:12vh auto;padding:32px}a{color:#9bd4ff}</style><main><h1>Страница не найдена</h1><p>Возможно, адрес изменился</p><a href="/">Открыть CodePath</a></main></html>',{status:404,headers:{'Content-Type':'text/html; charset=utf-8','X-Robots-Tag':'noindex'}});
    }
    const secured=new Response(asset.body,asset);
    secured.headers.set('X-Content-Type-Options','nosniff');
    secured.headers.set('Referrer-Policy','strict-origin-when-cross-origin');
    secured.headers.set('X-Frame-Options','SAMEORIGIN');
    if(url.protocol==='https:')secured.headers.set('Strict-Transport-Security','max-age=15552000');
    // Restrict embedding without blocking OAuth popups or the isolated code runner.
    secured.headers.set('Content-Security-Policy',"frame-ancestors 'self'; object-src 'none'; base-uri 'self'");
    secured.headers.set('Permissions-Policy','camera=(), microphone=(), geolocation=()');
    return secured;
  },
};

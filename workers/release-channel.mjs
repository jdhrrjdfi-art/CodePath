import { mailLogo } from '../server/mail-logo.mjs';
import { betaPage } from './release-page.mjs';

const origin = 'https://cpdth.pages.dev';
const cookieName = '__Host-cp-build';
const day = 86400;
const token = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const hex = bytes => Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2, '0')).join('');
const sha = async value => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
const digest = async value => hex(await sha(value));
const valid = key => typeof key === 'string' && /^[a-f0-9]{64}$/.test(key);
const cookie = (req, name) => (req.headers.get('cookie') || '').split(/;\s*/).find(x => x.startsWith(name+'='))?.slice(name.length+1);
const cookies = (secret, age) => ({'Set-Cookie': cookieName+'='+secret+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+age});
const reply = (status, text = null, headers = {}) => new Response(text, {status,headers:{
  'Content-Type':'text/plain; charset=utf-8', 'Cache-Control':'private, no-store',
  'X-Content-Type-Options':'nosniff', 'Referrer-Policy':'no-referrer', 'Vary':'Cookie', ...headers
}});

// The channel only reads account sessions and entitlements. It owns two isolated tables.
const proName = '__Host-cp-pro';
async function prepare(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS cp_release_devices (
    invitation TEXT PRIMARY KEY, browser TEXT UNIQUE, session TEXT, expires INTEGER NOT NULL
  )`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS cp_release_preferences (
    account TEXT PRIMARY KEY, enabled INTEGER NOT NULL CHECK(enabled IN (0,1))
  )`).run();
  await db.prepare('DELETE FROM cp_release_devices WHERE expires <= ?').bind(Date.now()).run();
}

async function pro(req,db) {
  const session = cookie(req,'cp_session');
  if (!session || !/^[A-Za-z0-9_-]{43}$/.test(session)) return null;
  const id = btoa(String.fromCharCode(...await sha(session))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
  return db.prepare(`SELECT s.user_id AS account,s.digest AS session,s.expires
    FROM account_sessions s JOIN account_ai_entitlements e ON e.user_id=s.user_id
    WHERE s.digest=? AND s.expires>? AND e.tier='pro'`).bind(id,Date.now()).first();
}

async function owner(req,db) {
  const value = cookie(req,cookieName);
  if (!valid(value)) return false;
  return Boolean(await db.prepare(`SELECT 1 FROM cp_release_devices
    WHERE browser=? AND session IS NULL AND expires>?`).bind(await digest(value),Date.now()).first());
}

async function current(req,db) {
  const value = cookie(req,proName);
  if (!valid(value)) return null;
  return db.prepare(`SELECT d.session, COALESCE(p.enabled,1) AS enabled FROM cp_release_devices d
    JOIN account_sessions s ON s.digest=d.session
    JOIN account_ai_entitlements e ON e.user_id=s.user_id
    LEFT JOIN cp_release_preferences p ON p.account=s.user_id
    WHERE d.browser=? AND d.expires>? AND s.expires>? AND e.tier='pro'`)
    .bind(await digest(value),Date.now(),Date.now()).first();
}

async function active(req,db) {
  const device = await current(req,db);
  return device ? Boolean(device.enabled) : owner(req,db);
}

async function sync(req,db,action) {
  const user = await pro(req,db);
  const headers = {'Content-Type':'application/json; charset=utf-8'};
  if (cookie(req,'cp_session')) headers['X-CodePath-Session']='1';
  const setPro = (value,age) => {
    headers['Set-Cookie'] = proName+'='+value+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+age;
  };
  if (!user) {
    if (action !== 'sync') return reply(403);
    if (cookie(req,proName)) setPro('',0);
    return reply(200,JSON.stringify({pro:false,beta:await owner(req,db)}),headers);
  }
  const device = await current(req,db);
  if (device?.session !== user.session) {
    if (action !== 'sync') return reply(409);
    await prepare(db);
    const secret = token();
    await db.prepare(`INSERT INTO cp_release_devices(invitation,browser,session,expires)
      VALUES(?,?,?,?)`).bind(token(),await digest(secret),user.session,user.expires).run();
    setPro(secret,Math.max(1,Math.ceil((user.expires-Date.now())/1000)));
  }
  if (action !== 'sync') {
    await db.prepare(`INSERT INTO cp_release_preferences(account,enabled) VALUES(?,?)
      ON CONFLICT(account) DO UPDATE SET enabled=excluded.enabled`)
      .bind(user.account,action==='enable'?1:0).run();
  }
  const preference = await db.prepare('SELECT enabled FROM cp_release_preferences WHERE account=?')
    .bind(user.account).first();
  return reply(200,JSON.stringify({pro:true,beta:preference?.enabled !== 0}),headers);
}

async function control(req,db,action,invitations) {
  if (req.method !== 'POST' || req.headers.get('origin') !== origin ||
      req.headers.get('X-CodePath-Channel') !== '1') return reply(403);
  if (['sync','enable','disable'].includes(action)) return sync(req,db,action);
  if (action !== 'join' || Number(req.headers.get('content-length')) !== 64) return reply(400);
  const key = await req.text();
  if (!valid(key)) return reply(400);
  const id = await digest(key);
  if (!Object.hasOwn(invitations,id)) return reply(403);
  const {until,seconds} = invitations[id];
  const now = Date.now();
  if (now >= until) return reply(410);
  const secret = token();
  const age = Math.min(90*day,seconds);
  await prepare(db);
  // One atomic claim, even if two devices scan the same code simultaneously.
  const result = await db.prepare(`INSERT INTO cp_release_devices(invitation,browser,expires)
    VALUES(?,?,?) ON CONFLICT(invitation) DO NOTHING`)
    .bind(id,await digest(secret),now+age*1000).run();
  if (result.meta.changes !== 1) return reply(410);
  return reply(204,null,cookies(secret,age));
}

async function documentResponse(response,beta) {
  if (response.status !== 200 || !response.headers.get('content-type')?.includes('text/html')) return response;
  const html = await response.text();
  const headers = new Headers(response.headers);
  for (const key of ['Content-Length','Content-Encoding','ETag','Last-Modified','Content-MD5']) headers.delete(key);
  headers.set('Cache-Control','private, no-store');
  headers.append('Vary','Cookie');
  return new Response(html.replace('</head>',`<script defer src="/beta/client.js" data-beta="${beta}"></script></head>`),{headers});
}

export function channel({stable,latest,assets,invitations,client}) {
  return {async fetch(req,env,ctx) {
    const url = new URL(req.url);
    const path = url.pathname;
    const read = req.method === 'GET' || req.method === 'HEAD';
    // Only the routing code below may read the private asset namespace.
    if (read && !path.startsWith('/api/')) {
      let decoded;
      try { decoded=decodeURIComponent(path); } catch { return reply(400); }
      if (/cp-internal/i.test(decoded) || /%[0-9a-f]{2}/i.test(decoded)) return reply(404);
    }
    if (url.origin !== origin) return stable.fetch(req,env,ctx);
    try {
      // Gmail's image proxy requests this public logo without a beta cookie.
      if (read && path === '/brand/codepath-mail.png') {
        const bytes = Uint8Array.from(atob(mailLogo), c=>c.charCodeAt(0));
        return new Response(req.method==='HEAD'?null:bytes,{headers:{
          'Content-Type':'image/png','Content-Length':String(bytes.length),
          'Cache-Control':'public, max-age=86400','X-Content-Type-Options':'nosniff'
        }});
      }
      if (read && path === '/beta/join') return betaPage();
      if (read && path === '/beta/client.js') return reply(200,client,{'Content-Type':'application/javascript; charset=utf-8'});
      if (path.startsWith('/api/accounts/beta/')) {
        const action = path.slice('/api/accounts/beta/'.length);
        if (action === 'status' && read) return reply(await active(req,env.DB) ? 204 : 403);
        return await control(req,env.DB,action,invitations);
      }
      // A channel chooses client assets only. Authentication (including OAuth
      // callbacks), progress, tutor sessions and jobs share a single backend.
      // Never block them on the availability of release preferences.
      if (path.startsWith('/api/')) {
        const result = await latest.fetch(req,env,ctx);
        if (cookie(req,proName) && path.startsWith('/api/accounts/') &&
            /(?:^|,\s*)cp_session=/.test(result.headers.get('set-cookie') || '')) {
          const out = new Response(result.body,result);
          out.headers.append('Set-Cookie',proName+'=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
          return out;
        }
        return result;
      }
      if (!read) return stable.fetch(req,env,ctx);
      const beta = await active(req,env.DB);
      const app = req.method === 'GET' && !/^\/(about|guide|privacy)\/?$/.test(path);
      if (!beta) {
        const result = await stable.fetch(req,env,ctx);
        return app ? documentResponse(result,false) : result;
      }
      const file = path === '/' ? '/index.html' : path;
      let mapped = Object.hasOwn(assets,file) ? assets[file] : null;
      const asset = async target => {
        const u = new URL(req.url);
        u.pathname = target;
        const r = new Request(u,req);
        r.headers.delete('if-none-match');
        r.headers.delete('if-modified-since');
        return env.ASSETS.fetch(r);
      };
      let response = await asset(mapped?.[0] || path);
      if (!mapped && response.headers.get('content-type')?.includes('text/html') &&
          !/^\/(about|guide|privacy)\/?$/.test(path)) {
        mapped = assets['/index.html'];
        response = await asset(mapped[0]);
      }
      const headers = new Headers(response.headers);
      if (mapped) {
        if (!response.ok || response.redirected) return reply(503);
        headers.set('Content-Type',mapped[1]);
        headers.delete('Content-Disposition');
      }
      headers.set('Cache-Control','private, no-store');
      headers.append('Vary','Cookie');
      headers.set('Referrer-Policy','strict-origin-when-cross-origin');
      headers.set('X-Content-Type-Options','nosniff');
      const result = new Response(response.body,{status:response.status,headers});
      return app ? documentResponse(result,true) : result;
    } catch {
      return reply(503,'Канал обновлений временно недоступен.');
    }
  }};
}

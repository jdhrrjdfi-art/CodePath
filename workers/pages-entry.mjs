import { mailLogo } from '../server/mail-logo.mjs';
import {inferService} from './service-router.mjs';
import { accountProgress, mergeAccountProgress } from '../src/accounts/progress.js';
import { portableState } from '../src/accounts/portable-state.js';
import { checkedProjectLibrary } from '../src/content/project-sync.mjs';
import { providerSpecification, providerContext } from '../server/provider-contract.mjs';
import { loginEmail } from '../server/login-email.mjs';
import {feedback} from './feedback.mjs';
import { dailyLimit, dailyAllocationError } from '../src/content/provider-limit.mjs';
import { generationTokens } from '../src/content/dynamic-contract.mjs';
import { adviceRequest, adviceResponse } from '../src/content/home-advice.mjs';
import {sealAiKey,openAiKey,requestUserAi} from './user-ai.mjs';
import {budgetStatus,estimateTokens,measuredTokens,reserveBudget,settleBudget} from './ai-budget.mjs';

const emptyProgress = () => ({ version: 1, completed: {}, attempts: [], lessonLearning: {}, lessonPractice: {} });
const json = (status, value, headers = {}) => {
  const responseHeaders = new Headers(headers);
  responseHeaders.set('Content-Type', 'application/json; charset=utf-8');
  responseHeaders.set('Cache-Control', 'no-store');
  responseHeaders.set('X-Content-Type-Options', 'nosniff');
  return new Response(JSON.stringify(value), { status, headers: responseHeaders });
};
const fail = (status, error) => Object.assign(new Error(error), { status });
const b64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/u, '');
const random = () => b64url(crypto.getRandomValues(new Uint8Array(32)));
const hash = async value => b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
const cookie = (request, name) => (request.headers.get('cookie') ?? '').split(';').map(value => value.trim()).find(value => value.startsWith(name + '='))?.slice(name.length + 1);
const text = (value, limit) => typeof value === 'string' && value.length <= limit;
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
export function parseWorkersAiOutput(result, { allowPlainText = false } = {}) {
  const envelope = record(result?.response) && Array.isArray(result.response.choices) ? result.response : result;
  const response = typeof envelope === 'string' ? envelope : envelope?.choices?.[0]?.message?.content ?? envelope?.response;
  if (record(response)) return response;
  if (typeof response !== 'string' || !response.trim()) throw new Error('Invalid Workers AI response');
  const cleaned = response.trim().replace(/^```(?:json)?\s*/iu, '').replace(/\s*```$/u, '').trim();
  try {
    const parsed = JSON.parse(cleaned);
    if (record(parsed)) return parsed;
  } catch { /* Some Workers AI model responses are plain text despite JSON mode. */ }
  if (allowPlainText && cleaned.length <= 8000) return { text: cleaned, recommendations: [] };
  throw new Error('Invalid Workers AI response');
}
const providerOf = subject => subject.startsWith('github:') ? 'github' : subject.startsWith('discord:') ? 'discord' : subject.startsWith('email:') ? 'email' : 'google';
const gmailConfigured = env => Boolean(env.CODEPATH_GMAIL_CLIENT_ID && env.CODEPATH_GMAIL_CLIENT_SECRET && env.CODEPATH_GMAIL_REFRESH_TOKEN);
const emailConfigured = env => Boolean((gmailConfigured(env) || env.CODEPATH_SENDLIBERTY_API_KEY || env.CODEPATH_RESEND_API_KEY) && env.CODEPATH_EMAIL_FROM && env.CODEPATH_EMAIL_CODE_SECRET);
export async function sendLoginCode(env, email, code, send = fetch, diagnostic = () => {}, siteOrigin = '', language = 'ru') {
  const message = loginEmail({ code, language, siteOrigin, inlineLogo: gmailConfigured(env) });
  const senderName = /<[^<>]+>$/.test(env.CODEPATH_EMAIL_FROM) ? env.CODEPATH_EMAIL_FROM : `CodePath <${env.CODEPATH_EMAIL_FROM}>`;
  if (gmailConfigured(env)) {
    diagnostic('gmail_token_request');
    const tokenResponse = await send('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: env.CODEPATH_GMAIL_CLIENT_ID, client_secret: env.CODEPATH_GMAIL_CLIENT_SECRET, refresh_token: env.CODEPATH_GMAIL_REFRESH_TOKEN, grant_type: 'refresh_token' }), redirect: 'manual', signal: AbortSignal.timeout(8000) });
    if (!tokenResponse.ok) {
      const result = await tokenResponse.json().catch(() => ({}));
      const reason = ['invalid_grant', 'invalid_client', 'unauthorized_client'].includes(result.error) ? result.error : 'other';
      diagnostic(`gmail_token_${reason}`);
      console.error(JSON.stringify({ event: 'login_email_provider_failure', provider: 'gmail_token', status: tokenResponse.status, reason }));
      // Google rejected authorization before accepting a message, so an existing
      // alternative transport can safely send this same code without duplicates.
      if (['invalid_grant', 'invalid_client', 'unauthorized_client'].includes(reason) && (env.CODEPATH_SENDLIBERTY_API_KEY || env.CODEPATH_RESEND_API_KEY)) {
        return sendLoginCode({ ...env, CODEPATH_GMAIL_REFRESH_TOKEN: '' }, email, code, send, diagnostic, siteOrigin, language);
      }
      return false;
    }
    const token = await tokenResponse.json();
    diagnostic('gmail_message_build');
    if (typeof token.access_token !== 'string' || token.access_token.length > 8192) return false;
    const encode = value => btoa(String.fromCharCode(...new TextEncoder().encode(value)));
    const boundary = `codepath_${random()}`;
    const related = `media_${random()}`;
    // Fold the UTF-8 subject and wrap each MIME body at 76 columns (RFC 2047 / 2045).
    const part = (type, value) => [
      `--${boundary}`,
      `Content-Type: text/${type}; charset=UTF-8`,
      'Content-Transfer-Encoding: base64',
      '',
      ...encode(value.replace(/\r?\n/g, '\r\n')).match(/.{1,76}/g),
    ];
    const mime = [
      `From: ${senderName}`, `To: ${email}`,
      'Subject:', ` =?UTF-8?B?${encode(message.subject)}?=`,
      'MIME-Version: 1.0',
      `Content-Type: multipart/related; type="multipart/alternative"; boundary="${related}"`,
      '',
      `--${related}`,
      `Content-Type: multipart/alternative; boundary="${boundary}"`,
      '',
      ...part('plain', message.text),
      ...part('html', message.html),
      `--${boundary}--`,
      `--${related}`,
      'Content-Type: image/png; name="codepath.png"',
      'Content-ID: <mark@codepath>',
      'Content-Disposition: inline; filename="codepath.png"',
      'Content-Transfer-Encoding: base64',
      '',
      ...mailLogo.match(/.{1,76}/gu),
      `--${related}--`, '',
    ].join('\r\n');
    const raw = b64url(new TextEncoder().encode(mime));
    diagnostic('gmail_send_request');
    const result = await send('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', { method: 'POST', headers: { Authorization: `Bearer ${token.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ raw }), redirect: 'manual', signal: AbortSignal.timeout(8000) });
    if (!result.ok) { diagnostic(`gmail_api_${result.status}`); console.error(JSON.stringify({ event: 'login_email_provider_failure', provider: 'gmail', status: result.status })); }
    return result.ok;
  }
  const sendliberty = Boolean(env.CODEPATH_SENDLIBERTY_API_KEY);
  diagnostic(sendliberty ? 'sendliberty_send_request' : 'resend_send_request');
  const response = await send(sendliberty ? 'https://sendliberty.com/api/send' : 'https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${sendliberty ? env.CODEPATH_SENDLIBERTY_API_KEY : env.CODEPATH_RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: senderName, to: sendliberty ? email : [email], ...message }),
    redirect: 'manual', signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    diagnostic(`${sendliberty ? 'sendliberty' : 'resend'}_api_${response.status}`);
    console.error(JSON.stringify({ event: 'login_email_provider_failure', provider: sendliberty ? 'sendliberty' : 'resend', status: response.status }));
  }
  return response.ok;
}
function normalizedEmail(value) {
  if (typeof value !== 'string' || value.length > 254 || !/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[A-Za-z0-9.-]{4,189}$/u.test(value) || value.includes('..')) throw fail(400, 'Проверь адрес почты');
  const email = value.toLowerCase(), domain = email.split('@')[1];
  if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/u.test(domain)) throw fail(400, 'Проверь адрес почты');
  return email;
}
async function emailDigest(env, digest, code) { return hash(`${env.CODEPATH_EMAIL_CODE_SECRET}:${digest}:${code}`); }
async function reserveEmail(env, subject, limit, windowMs, interval) {
  const now = Date.now();
  const row = await env.DB.prepare(`INSERT INTO account_email_limits(subject,next_send,window_start,window_count,day_start,day_count) VALUES(?,?,?,?,?,1)
    ON CONFLICT(subject) DO UPDATE SET next_send=excluded.next_send,
      window_start=CASE WHEN account_email_limits.window_start<=? THEN excluded.window_start ELSE account_email_limits.window_start END,
      window_count=CASE WHEN account_email_limits.window_start<=? THEN 1 ELSE account_email_limits.window_count+1 END,
      day_start=CASE WHEN account_email_limits.day_start<=? THEN excluded.day_start ELSE account_email_limits.day_start END,
      day_count=CASE WHEN account_email_limits.day_start<=? THEN 1 ELSE account_email_limits.day_count+1 END
    WHERE account_email_limits.next_send<=? AND (account_email_limits.window_start<=? OR account_email_limits.window_count<?)
      AND (account_email_limits.day_start<=? OR account_email_limits.day_count<30) RETURNING subject`)
    .bind(subject, now + interval, now, 1, now, now - windowMs, now - windowMs, now - 86_400_000, now - 86_400_000, now, now - windowMs, limit, now - 86_400_000).first();
  if (!row) throw fail(429, 'Слишком много кодов — попробуй позже');
  return now + interval;
}
export async function releaseFailedEmailReservation(env, subject, reservation) {
  await env.DB.prepare(`UPDATE account_email_limits SET next_send=0, window_count=MAX(0, window_count-1), day_count=MAX(0, day_count-1) WHERE subject=? AND next_send=?`).bind(subject, reservation).run();
}
const oauthConfigured = (env, provider) => Boolean(env[`CODEPATH_${provider.toUpperCase()}_CLIENT_ID`] && env[`CODEPATH_${provider.toUpperCase()}_CLIENT_SECRET`]);

async function oauthAuthorization(provider, env, origin, state, verifier) {
  const callback = `${origin}/api/accounts/${provider}/callback`;
  const url = new URL(provider === 'github' ? 'https://github.com/login/oauth/authorize' : 'https://discord.com/oauth2/authorize');
  url.search = new URLSearchParams({ client_id: env[`CODEPATH_${provider.toUpperCase()}_CLIENT_ID`], redirect_uri: callback, response_type: 'code', scope: provider === 'discord' ? 'identify' : 'read:user', state });
  url.searchParams.set('code_challenge', b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  url.searchParams.set('code_challenge_method', 'S256');
  return url.href;
}

async function oauthSubject(provider, env, origin, code, verifier) {
  const prefix = `CODEPATH_${provider.toUpperCase()}_`;
  const form = new URLSearchParams({ client_id: env[prefix + 'CLIENT_ID'], client_secret: env[prefix + 'CLIENT_SECRET'], code, redirect_uri: `${origin}/api/accounts/${provider}/callback`, grant_type: 'authorization_code', code_verifier: verifier });
  const token = await fetch(provider === 'github' ? 'https://github.com/login/oauth/access_token' : 'https://discord.com/api/oauth2/token', { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' }, body: form, redirect: 'manual', signal: AbortSignal.timeout(8000) });
  if (!token.ok) throw new Error('OAuth token exchange failed');
  const result = await token.json();
  if (typeof result.access_token !== 'string' || !/^[A-Za-z0-9._-]{20,2048}$/u.test(result.access_token) || result.token_type?.toLowerCase() !== 'bearer') throw new Error('Invalid OAuth token');
  const identity = await fetch(provider === 'github' ? 'https://api.github.com/user' : 'https://discord.com/api/users/@me', { headers: { Authorization: `Bearer ${result.access_token}`, Accept: 'application/json', ...(provider === 'github' ? { 'User-Agent': 'CodePath' } : {}) }, redirect: 'manual', signal: AbortSignal.timeout(8000) });
  if (!identity.ok) throw new Error('OAuth identity unavailable');
  const user = await identity.json();
  if (provider === 'github' && (!Number.isSafeInteger(user.id) || user.id < 1)) throw new Error('Invalid GitHub identity');
  if (provider === 'discord' && (typeof user.id !== 'string' || !/^\d{16,22}$/u.test(user.id))) throw new Error('Invalid Discord identity');
  return `${provider}:${user.id}`;
}

function cookieHeader(name, value, age, path = '/api/accounts') {
  return `${name}=${value}; HttpOnly; Secure; SameSite=Lax; Path=${path}; Max-Age=${age}`;
}

async function rateLimit(env, bucket, limit, windowMs) {
  const now = Date.now();
  const row = await env.DB.prepare(`INSERT INTO account_rate_limits(bucket,window_end,count) VALUES(?,?,1)
    ON CONFLICT(bucket) DO UPDATE SET
      count=CASE WHEN account_rate_limits.window_end<=? THEN 1 ELSE account_rate_limits.count+1 END,
      window_end=CASE WHEN account_rate_limits.window_end<=? THEN excluded.window_end ELSE account_rate_limits.window_end END
    WHERE account_rate_limits.window_end<=? OR account_rate_limits.count<? RETURNING count`)
    .bind(bucket, now + windowMs, now, now, now, limit).first();
  if (!row) throw fail(429, 'Слишком много запросов — попробуй позже');
}

export function requestOrigin(request) {
  const origin = request.headers.get('origin');
  const fetchSite = request.headers.get('sec-fetch-site');
  const ownOrigin = new URL(request.url).origin;
  if (fetchSite === 'cross-site' ||
    (origin && origin !== ownOrigin) ||
    (!origin && request.method !== 'GET' && request.method !== 'HEAD' && fetchSite !== 'same-origin')) throw fail(403, 'Источник запроса запрещён');
  return ownOrigin;
}

async function bodyJson(request, max = 2_000_000) {
  const declared = Number(request.headers.get('content-length') || 0);
  if (declared > max) throw fail(413, 'Слишком большой запрос');
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > max) throw fail(413, 'Слишком большой запрос');
  try {
    const value = JSON.parse(new TextDecoder().decode(bytes));
    if (!record(value)) throw new Error('object required');
    return value;
  } catch { throw fail(400, 'Некорректный запрос'); }
}

async function googleIdentity(credential, nonce, clientId) {
  if (!text(credential, 16_000) || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/u.test(credential)) throw new Error('Invalid credential');
  const [headerPart, payloadPart, signature] = credential.split('.');
  const decode = value => JSON.parse(atob(value.replaceAll('-', '+').replaceAll('_', '/').padEnd(Math.ceil(value.length / 4) * 4, '=')));
  const header = decode(headerPart), claims = decode(payloadPart);
  if (header.alg !== 'RS256' || !text(header.kid, 200)) throw new Error('Invalid signature header');
  const keysResponse = await fetch('https://www.googleapis.com/oauth2/v3/certs', { redirect: 'manual', signal: AbortSignal.timeout(8000) });
  if (!keysResponse.ok) throw new Error('Google unavailable');
  const keys = await keysResponse.json();
  const jwk = keys.keys?.find(key => key.kid === header.kid && key.kty === 'RSA' && key.alg === 'RS256' && key.use === 'sig');
  if (!jwk) throw new Error('Unknown signing key');
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const signatureBytes = Uint8Array.from(atob(signature.replaceAll('-', '+').replaceAll('_', '/').padEnd(Math.ceil(signature.length / 4) * 4, '=')), c => c.charCodeAt(0));
  if (!await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, signatureBytes, new TextEncoder().encode(`${headerPart}.${payloadPart}`))) throw new Error('Invalid signature');
  const seconds = Math.floor(Date.now() / 1000);
  if (!['accounts.google.com', 'https://accounts.google.com'].includes(claims.iss) || claims.aud !== clientId || (claims.azp && claims.azp !== clientId) ||
    !Number.isInteger(claims.exp) || claims.exp <= seconds || !Number.isInteger(claims.iat) || claims.iat > seconds + 60 || claims.iat < seconds - 7200 ||
    claims.nonce !== nonce || typeof claims.sub !== 'string' || !/^[A-Za-z0-9_-]{1,255}$/u.test(claims.sub) || claims.email_verified !== true) throw new Error('Invalid identity');
  return claims.sub;
}

async function establish(request, env, subject) {
  const now = Date.now(), id = crypto.randomUUID(), token = random(), csrf = random();
  await env.DB.prepare('INSERT INTO account_users(id,google_subject,created_at,last_seen) SELECT ?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM account_identities WHERE subject=?) ON CONFLICT(google_subject) DO NOTHING').bind(id, subject, now, now, subject).run();
  const user = await env.DB.prepare('SELECT u.* FROM account_users u WHERE u.google_subject=? OR u.id=(SELECT user_id FROM account_identities WHERE subject=?) LIMIT 1').bind(subject, subject).first();
  if (!user) throw new Error('Account unavailable');
  const previous = cookie(request, 'cp_session');
  if (previous && /^[A-Za-z0-9_-]{43}$/u.test(previous)) await env.DB.prepare('DELETE FROM account_sessions WHERE digest=?').bind(await hash(previous)).run();
  await env.DB.prepare('INSERT INTO account_sessions(digest,user_id,csrf,expires) VALUES(?,?,?,?)').bind(await hash(token), user.id, csrf, now + 604_800_000).run();
  const headers = new Headers();
  headers.append('Set-Cookie', cookieHeader('cp_session', token, 604800));
  headers.append('Set-Cookie', cookieHeader('cp_execution', token, 604800, '/api/tutor'));
  let freeSlot;
  for (let slot=0;slot<5;slot++) if (!await sessionForToken(cookie(request,`cp_saved_${slot}`),env)) { freeSlot=slot; break; }
  if (freeSlot !== undefined) headers.append('Set-Cookie', cookieHeader(`cp_saved_${freeSlot}`, token, 604800));
  headers.append('Set-Cookie', cookieHeader('cp_login', '', 0));
  const reply = json(200, { user: await publicAccount(env, user), csrf }, headers);
  return reply;
}

async function publicAccount(env, user) {
  const linked = await env.DB.prepare('SELECT subject FROM account_identities WHERE user_id=?').bind(user.id).all();
  const avatar = await env.DB.prepare('SELECT data_url FROM account_avatars WHERE user_id=?').bind(user.id).first();
  const entitlement = await env.DB.prepare('SELECT tier FROM account_ai_entitlements WHERE user_id=?').bind(user.id).first();
  return { id: user.id, username: user.username, provider: providerOf(user.google_subject), linkedProviders: [...new Set([providerOf(user.google_subject), ...(linked.results ?? []).map(row => providerOf(row.subject))])], avatar: avatar?.data_url ?? null, admin: false, tier: entitlement?.tier === 'pro' ? 'pro' : 'free', betaAccess: entitlement?.tier === 'pro' };
}

async function bindIdentity(env, session, subject) {
  const result = await env.DB.prepare('INSERT INTO account_identities(subject,user_id) SELECT ?,? WHERE NOT EXISTS (SELECT 1 FROM account_users WHERE google_subject=? AND id<>?) ON CONFLICT(subject) DO NOTHING').bind(subject, session.id, subject, session.id).run();
  const owner = await env.DB.prepare('SELECT user_id FROM account_identities WHERE subject=?').bind(subject).first();
  if (!owner || owner.user_id !== session.id) throw fail(409, 'Этот способ входа уже привязан к другому аккаунту');
  return publicAccount(env, session);
}

async function currentSession(request, env) {
  const token = cookie(request, 'cp_session');
  return sessionForToken(token, env);
}
async function sessionForToken(token, env) {
  if (!token || !/^[A-Za-z0-9_-]{43}$/u.test(token)) return null;
  return env.DB.prepare('SELECT u.*,s.csrf,s.digest,s.expires AS session_expires FROM account_sessions s JOIN account_users u ON u.id=s.user_id WHERE s.digest=? AND s.expires>?').bind(await hash(token), Date.now()).first();
}

import { mobileProof, returnToApp, mobileGoogle, mobilePage } from './android-login.mjs';

async function issueAppCode(env, origin, proof, subject) {
  if (!mobileProof(proof)) throw fail(403, 'Повтори вход в приложении');
  const code = random();
  await env.DB.prepare('INSERT INTO account_challenges(digest,nonce,csrf,origin,expires) VALUES(?,?,?,?,?)')
    .bind(await hash('app:'+code),subject,proof,origin+'#redeem',Date.now()+120_000).run();
  return code;
}

async function accounts(request, env, pathname) {
  const oauthCallback = /^\/api\/accounts\/(github|discord)\/callback$/u.test(pathname) && request.method === 'GET';
  const en=/^en\b/i.test(request.headers.get('accept-language')??'');
  const language=en?'en':'ru';
  // Android may open an external document after a browser verification step.
  // Never create a login challenge from that request. A deliberate same-site
  // link click starts the ordinary, origin-checked flow.
  const mobile = /^\/api\/accounts\/android\/(google|github|discord)$/.exec(pathname);
  if (mobile && request.method==='GET' && request.headers.get('sec-fetch-mode')==='navigate' &&
      request.headers.get('sec-fetch-dest')==='document' && request.headers.get('sec-fetch-site')==='cross-site') {
    const proof=new URL(request.url).searchParams.get('challenge');
    if (!mobileProof(proof)) throw fail(400,'Открой вход из приложения');
    const name={google:'Google',github:'GitHub',discord:'Discord'}[mobile[1]];
    const heading=en?'Did you start sign-in in the CodePath app?':'Ты начал вход в приложении CodePath?';
    const warning=en?'If someone sent you this link, close the page.':'Если ссылку прислал другой человек, закрой страницу.';
    const label=en?'Continue with':'Продолжить через';
    const landing=mobilePage(`<h1>${heading}</h1><p>${warning}</p><a href="/api/accounts/android/${mobile[1]}?challenge=${proof}">${label} ${name}</a>`,random(),'',language);
    landing.headers.set('X-Frame-Options','DENY');
    return landing;
  }
  const origin = oauthCallback ? new URL(request.url).origin : requestOrigin(request);
  const ip = request.headers.get('cf-connecting-ip') || 'unknown';
  await rateLimit(env, `ip:${await hash(ip)}`, 600, 60_000);
  if (mobile && request.method === 'GET') {
    const provider = mobile[1];
    const proof = new URL(request.url).searchParams.get('challenge');
    if (!mobileProof(proof)) throw fail(400, 'Открой вход из приложения');
    await rateLimit(env, 'mobile:'+await hash(ip), 20, 60_000);
    const token = random(), verifier = random(), expires = Date.now()+600_000;
    const google = provider === 'google';
    if (google ? !env.GOOGLE_CLIENT_ID : !oauthConfigured(env,provider)) throw fail(503, 'Вход пока не настроен');
    const state = google ? random() : 'android.'+random();
    await env.DB.prepare('INSERT INTO account_challenges(digest,nonce,csrf,origin,expires) VALUES(?,?,?,?,?)')
      .bind(await hash('android:'+provider+':'+token),state,verifier,origin+'#android:'+proof,expires).run();
    const cookieValue = cookieHeader('cp_android_'+provider,token,600);
    if (google) {
      const page = mobileGoogle(env.GOOGLE_CLIENT_ID,state,verifier,random(),language);
      page.headers.append('Set-Cookie',cookieValue);
      return page;
    }
    return new Response(null,{status:302,headers:{Location:await oauthAuthorization(provider,env,origin,state,verifier),
      'Set-Cookie':cookieValue,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
  }
  if (pathname === '/api/accounts/android/exchange' && request.method === 'POST') {
    const {code,verifier} = await bodyJson(request,1024);
    if (!mobileProof(code) || !mobileProof(verifier)) throw fail(400, 'Повтори вход');
    const grant = await env.DB.prepare('DELETE FROM account_challenges WHERE digest=? AND csrf=? AND origin=? AND expires>? RETURNING nonce')
      .bind(await hash('app:'+code),await hash(verifier),origin+'#redeem',Date.now()).first();
    if (!grant) throw fail(403,'Вход устарел — попробуй ещё раз');
    return establish(request,env,grant.nonce);
  }
  if ((oauthCallback && new URL(request.url).searchParams.get('state')?.startsWith('android.')) ||
      (mobile?.[1] === 'google' && request.method === 'POST')) {
    const provider = mobile ? 'google' : pathname.split('/')[3];
    const token = cookie(request,'cp_android_'+provider);
    if (!mobileProof(token)) throw fail(403,'Повтори вход в приложении');
    const params = new URL(request.url).searchParams;
    const digest = await hash('android:'+provider+':'+token);
    const row = await env.DB.prepare('SELECT * FROM account_challenges WHERE digest=? AND expires>?').bind(digest,Date.now()).first();
    const prefix = origin+'#android:';
    if (!row?.origin.startsWith(prefix) || (mobile ? request.headers.get('x-codepath-csrf') !== row.csrf :
        params.get('state') !== row.nonce || !/^[A-Za-z0-9_-]{1,256}$/.test(params.get('code') ?? ''))) {
      if (en) return mobilePage('<h1>Sign-in incomplete</h1><p>Return to the app and try again.</p>',random(),'','en');
      return mobilePage('<h1>Вход не завершён</h1><p>Вернись в приложение и повтори вход.</p>',random());
    }
    const consumed = await env.DB.prepare('DELETE FROM account_challenges WHERE digest=?').bind(digest).run();
    if (consumed.meta.changes !== 1) throw fail(403,'Повтори вход в приложении');
    let subject;
    try {
      subject = mobile ? await googleIdentity((await bodyJson(request,24_000)).credential,row.nonce,env.GOOGLE_CLIENT_ID)
        : await oauthSubject(provider,env,origin,params.get('code'),row.csrf);
    } catch { throw fail(401,'Не удалось подтвердить вход'); }
    const code = await issueAppCode(env,origin,row.origin.slice(prefix.length),subject);
    const response = mobile ? json(200,{code}) : returnToApp(code,random(),language);
    response.headers.append('Set-Cookie',cookieHeader('cp_android_'+provider,'',0));
    return response;
  }
  const oauth = /^\/api\/accounts\/(github|discord)\/(start|link|callback)$/u.exec(pathname);
  if (oauth) {
    const [, provider, action] = oauth;
    if (!oauthConfigured(env, provider)) throw fail(503, `${provider} пока не настроен`);
    await rateLimit(env, `oauth:${provider}:${await hash(ip)}`, 20, 60_000);
    if ((action === 'start' || action === 'link') && request.method === 'POST') {
      await bodyJson(request, 1000);
      const token = random(), state = random(), verifier = random();
      const digest = await hash(`${provider}:${token}`), expires = Date.now() + 600_000;
      if (action === 'link') {
        const session = await currentSession(request, env);
        if (!session || request.headers.get('x-codepath-account-id') !== session.id || request.headers.get('x-codepath-csrf') !== session.csrf) throw fail(401, 'Войди в аккаунт заново');
        await env.DB.prepare('INSERT INTO account_link_challenges(digest,user_id,session_digest,expires) VALUES(?,?,?,?)').bind(digest, session.id, session.digest, expires).run();
      }
      await env.DB.prepare('INSERT INTO account_challenges(digest,nonce,csrf,origin,expires) VALUES(?,?,?,?,?)').bind(digest, state, verifier, action === 'link' ? `${origin}#link` : origin, expires).run();
      return json(200, { url: await oauthAuthorization(provider, env, origin, state, verifier) }, { 'Set-Cookie': cookieHeader(`cp_${provider}`, token, 600) });
    }
    if (action === 'callback' && request.method === 'GET') {
      const params = new URL(request.url).searchParams;
      const token = cookie(request, `cp_${provider}`);
      const challenge = token && /^[A-Za-z0-9_-]{43}$/u.test(token) ? await env.DB.prepare('SELECT * FROM account_challenges WHERE digest=? AND expires>?').bind(await hash(`${provider}:${token}`), Date.now()).first() : null;
      const redirect = success => Response.redirect(challenge?.origin === `${origin}#link` && !success ? `${origin}/#/settings?profile=open&signin=${provider}-error` : `${origin}/?auth=${success ? 'success' : 'error'}#/`, 302);
      if (!challenge || ![origin, `${origin}#link`].includes(challenge.origin) || params.get('state') !== challenge.nonce || !/^[A-Za-z0-9_-]{1,256}$/u.test(params.get('code') ?? '')) return redirect(false);
      const consumed = await env.DB.prepare('DELETE FROM account_challenges WHERE digest=?').bind(challenge.digest).run();
    if (consumed.meta.changes !== 1) throw fail(403, 'Вход устарел — попробуй ещё раз');
      try {
        const subject = await oauthSubject(provider, env, origin, params.get('code'), challenge.csrf);
        const linking = await env.DB.prepare('SELECT * FROM account_link_challenges WHERE digest=? AND expires>?').bind(challenge.digest, Date.now()).first();
        if (challenge.origin === `${origin}#link`) {
          if (!linking) return redirect(false);
          await env.DB.prepare('DELETE FROM account_link_challenges WHERE digest=?').bind(challenge.digest).run();
          const session = await currentSession(request, env);
          if (!session || session.id !== linking.user_id || session.digest !== linking.session_digest) return redirect(false);
          await bindIdentity(env, session, subject);
          return Response.redirect(`${origin}/#/settings?profile=open`, 302);
        }
        const signed = await establish(request, env, subject);
        const headers = new Headers({ Location: `${origin}/?auth=success#/`, 'Cache-Control': 'no-store' });
        for (const value of signed.headers.getSetCookie()) headers.append('Set-Cookie', value);
        headers.append('Set-Cookie', cookieHeader(`cp_${provider}`, '', 0));
        return new Response(null, { status: 302, headers });
      } catch { return redirect(false); }
    }
    throw fail(405, 'Метод не поддерживается');
  }
  if (pathname === '/api/accounts/config' && request.method === 'GET') {
    return json(200, { configured: Boolean(env.GOOGLE_CLIENT_ID || emailConfigured(env) || oauthConfigured(env, 'github') || oauthConfigured(env, 'discord')), clientId: env.GOOGLE_CLIENT_ID || '', emailConfigured: emailConfigured(env), githubConfigured: oauthConfigured(env, 'github'), discordConfigured: oauthConfigured(env, 'discord'), linkingConfigured: true });
  }
  if (pathname === '/api/accounts/challenge' && request.method === 'POST') {
    await rateLimit(env, `login:${await hash(ip)}`, 20, 60_000);
    const token = random(), nonce = random(), csrf = random(), expires = Date.now() + 900_000;
    await env.DB.prepare('INSERT INTO account_challenges(digest,nonce,csrf,origin,expires) VALUES(?,?,?,?,?)').bind(await hash(token), nonce, csrf, origin, expires).run();
    // Each GIS callback must retain its own HttpOnly challenge across tabs.
    const headers = new Headers();
    const prior = (request.headers.get('cookie') ?? '').split(';').map(pair => pair.trim().split('=')[0])
      .filter(name => /^cp_login_[A-Za-z0-9_-]{16}$/u.test(name));
    for (const name of prior.slice(0, Math.max(0, prior.length - 7))) headers.append('Set-Cookie', cookieHeader(name, '', 0));
    headers.append('Set-Cookie', cookieHeader('cp_login_' + csrf.slice(0, 16), token, 900));
    return json(200, { nonce, csrf }, headers);
  }
  if (pathname === '/api/accounts/google' && request.method === 'POST') {
    const input = await bodyJson(request, 24_000);
    await rateLimit(env, `google:${await hash(ip)}`, 20, 60_000);
    if (!env.GOOGLE_CLIENT_ID) throw fail(503, 'Вход Google пока не настроен');
    const csrf = request.headers.get('x-codepath-csrf') ?? '';
    if (!/^[A-Za-z0-9_-]{43}$/u.test(csrf)) throw fail(403, 'Вход устарел — попробуй ещё раз');
    const loginToken = cookie(request, 'cp_login_' + csrf.slice(0, 16)) ?? cookie(request, 'cp_login');
    const challenge = loginToken && /^[A-Za-z0-9_-]{43}$/u.test(loginToken)
      ? await env.DB.prepare('SELECT * FROM account_challenges WHERE digest=? AND expires>?').bind(await hash(loginToken), Date.now()).first() : null;
    if (!challenge || challenge.origin !== origin || request.headers.get('x-codepath-csrf') !== challenge.csrf) throw fail(403, 'Вход устарел — попробуй ещё раз');
    const consumed = await env.DB.prepare('DELETE FROM account_challenges WHERE digest=?').bind(challenge.digest).run();
    if (consumed.meta.changes !== 1) throw fail(403, 'Вход устарел — попробуй ещё раз');
    let subject;
    try { subject = await googleIdentity(input.credential, challenge.nonce, env.GOOGLE_CLIENT_ID); }
    catch { throw fail(401, 'Не удалось подтвердить вход через Google'); }
    if (input.link === true) {
      const session = await currentSession(request, env);
      if (!session || request.headers.get('x-codepath-account-id') !== session.id || input.sessionCsrf !== session.csrf) throw fail(401, 'Войди в аккаунт заново');
      return json(200, { user: await bindIdentity(env, session, subject), csrf: session.csrf });
    }
    return establish(request, env, subject);
  }
  const session = await currentSession(request, env);
  if (pathname === '/api/accounts/me' && request.method === 'GET') {
    const setCookie = cookieHeader('cp_execution', session ? cookie(request, 'cp_session') : '', session ? Math.max(0, Math.floor((session.session_expires - Date.now()) / 1000)) : 0, '/api/tutor');
    return json(200, { user: session ? await publicAccount(env, session) : null, csrf: session?.csrf ?? null }, { 'Set-Cookie': setCookie });
  }
  if (pathname === '/api/accounts/session' && request.method === 'GET') return json(200, { user: session ? { id: session.id } : null });
  if (!['POST'].includes(request.method) || !origin) throw fail(405, 'Метод не поддерживается');
  const input = await bodyJson(request, pathname.endsWith('/projects') ? 8_100_000 : 2_000_000);
  if (pathname === '/api/accounts/email/start' || pathname === '/api/accounts/email/link/start') {
    if (!emailConfigured(env)) throw fail(503, 'Отправка кодов ещё не настроена');
    const linking = pathname.includes('/link/');
    if (linking && (!session || request.headers.get('x-codepath-account-id') !== session.id || request.headers.get('x-codepath-csrf') !== session.csrf)) throw fail(401, 'Войди в аккаунт заново');
    await rateLimit(env, `email-ip:${await hash(ip)}`, 100, 900_000);
    const email = normalizedEmail(input.email), subject = await hash(email);
    const reservation = await reserveEmail(env, subject, 12, 900_000, 30_000);
    const token = random(), digest = await hash(token), csrf = random();
    const code = String(new DataView(crypto.getRandomValues(new Uint8Array(4)).buffer).getUint32(0) % 1_000_000).padStart(6, '0');
    await env.DB.prepare('DELETE FROM account_email_codes WHERE email_digest=?').bind(subject).run();
    await env.DB.prepare('INSERT INTO account_email_codes(digest,email_digest,code_digest,csrf,expires) VALUES(?,?,?,?,?)').bind(digest, subject, await emailDigest(env, digest, code), csrf, Date.now() + 600_000).run();
    if (linking) await env.DB.prepare('INSERT INTO account_link_challenges(digest,user_id,session_digest,expires) VALUES(?,?,?,?)').bind(await hash(`email:${token}`), session.id, session.digest, Date.now() + 600_000).run();
    let delivered = false, deliveryDiagnostic = 'network';
    try {
      delivered = await sendLoginCode(env, email, code, fetch, value => { deliveryDiagnostic = value; }, origin, input.language);
    } catch (error) { const name = ['TypeError', 'TimeoutError', 'AbortError', 'SyntaxError'].includes(error?.name) ? error.name : 'Error'; deliveryDiagnostic += `_${name}`; console.error(JSON.stringify({ event: 'login_email_provider_network_failure', name })); }
    if (!delivered) { await env.DB.prepare('DELETE FROM account_email_codes WHERE digest=?').bind(digest).run(); await releaseFailedEmailReservation(env, subject, reservation); console.error(JSON.stringify({ event: 'login_email_delivery_failure', diagnostic: deliveryDiagnostic })); throw fail(503, 'Не удалось отправить код — попробуй позже'); }
    await env.DB.prepare('UPDATE account_email_codes SET delivered=1 WHERE digest=?').bind(digest).run();
    return json(200, { csrf, retryAfter: 30 }, { 'Set-Cookie': cookieHeader('cp_email', token, 600) });
  }
  if (pathname === '/api/accounts/email/verify' || pathname === '/api/accounts/email/link/verify') {
    if (!emailConfigured(env)) throw fail(503, 'Отправка кодов ещё не настроена');
    await rateLimit(env, `email-verify:${await hash(ip)}`, 30, 900_000);
    const token = cookie(request, 'cp_email');
    if (!token || !/^[A-Za-z0-9_-]{43}$/u.test(token) || !/^\d{6}$/u.test(input.code ?? '')) throw fail(400, 'Введи шестизначный код из письма');
    const digest = await hash(token);
    const linking = pathname.includes('/link/');
    if (linking) {
      const challenge = await env.DB.prepare('SELECT * FROM account_link_challenges WHERE digest=? AND expires>?').bind(await hash(`email:${token}`), Date.now()).first();
      if (!session || !challenge || challenge.user_id !== session.id || challenge.session_digest !== session.digest || request.headers.get('x-codepath-account-id') !== session.id || input.sessionCsrf !== session.csrf) throw fail(401, 'Войди в аккаунт заново');
    }
    const row = await env.DB.prepare('SELECT * FROM account_email_codes WHERE digest=?').bind(digest).first();
    if (!row || !row.delivered || row.expires <= Date.now() || row.attempts >= 5 || row.csrf !== request.headers.get('x-codepath-csrf')) throw fail(401, 'Код устарел — запроси новый');
    await env.DB.prepare('UPDATE account_email_codes SET attempts=attempts+1 WHERE digest=?').bind(digest).run();
    if (row.code_digest !== await emailDigest(env, digest, input.code)) {
      if (row.attempts >= 4) await env.DB.prepare('DELETE FROM account_email_codes WHERE digest=?').bind(digest).run();
      throw fail(401, row.attempts >= 4 ? 'Код устарел — запроси новый' : 'Неверный код');
    }
    await env.DB.prepare('DELETE FROM account_email_codes WHERE digest=?').bind(digest).run();
    if (linking) {
      await env.DB.prepare('DELETE FROM account_link_challenges WHERE digest=?').bind(await hash(`email:${token}`)).run();
      return json(200, { user: await bindIdentity(env, session, `email:${row.email_digest}`), csrf: session.csrf }, { 'Set-Cookie': cookieHeader('cp_email', '', 0) });
    }
    const signed = await establish(request, env, `email:${row.email_digest}`);
    const headers = new Headers(signed.headers);
    headers.append('Set-Cookie', cookieHeader('cp_email', '', 0));
    return json(200, await signed.json(), headers);
  }
  if (!session || request.headers.get('x-codepath-account-id') !== session.id || request.headers.get('x-codepath-csrf') !== session.csrf) throw fail(401, 'Войди в аккаунт заново');
  await rateLimit(env, `user:${session.id}`, 120, 60_000);
  if (pathname === '/api/accounts/ai/config') {
    const saved=await env.DB.prepare('SELECT provider,model,active FROM account_ai_credentials WHERE user_id=?').bind(session.id).first();
    return json(200,{configured:Boolean(saved),provider:saved?.provider??null,model:saved?.model??null,active:Boolean(saved?.active)});
  }
  if (pathname === '/api/accounts/ai/select') {
    if (input.action==='builtin' || input.action==='disable') { await env.DB.prepare('UPDATE account_ai_credentials SET active=0 WHERE user_id=?').bind(session.id).run(); return json(200,{ok:true}); }
    if (input.action==='remove') { await env.DB.prepare('DELETE FROM account_ai_credentials WHERE user_id=?').bind(session.id).run(); return json(200,{ok:true}); }
    if (input.action==='use') {
      const saved=await env.DB.prepare('SELECT provider,model,sealed_key FROM account_ai_credentials WHERE user_id=?').bind(session.id).first();
      if (!saved) throw fail(400,'Сохранённый ключ не найден');
      await rateLimit(env,`ai-setup:${session.id}`,12,3_600_000);
      try { const key=await openAiKey(env.CODEPATH_AI_KEY_SECRET,session.id,saved.sealed_key); await requestUserAi({provider:saved.provider,model:saved.model,key,instructions:'Return a JSON object with a text field.',context:{question:'Reply OK'},maxTokens:50}); }
      catch { throw fail(400,'Не удалось подключить сохранённую модель'); }
      await env.DB.prepare('UPDATE account_ai_credentials SET active=1 WHERE user_id=?').bind(session.id).run();
      return json(200,{ok:true,provider:saved.provider,model:saved.model});
    }
    if (input.action!=='connect'||!['openai','openrouter','google','anthropic'].includes(input.provider)||typeof input.model!=='string'||!/^[A-Za-z0-9._:/-]{1,120}$/u.test(input.model)||input.model.includes('..')||typeof input.key!=='string'||input.key.length<10||input.key.length>512||/[\r\n]/u.test(input.key)) throw fail(400,'Проверь провайдера, модель и API-ключ');
    await rateLimit(env,`ai-setup:${session.id}`,12,3_600_000);
    try { await requestUserAi({provider:input.provider,model:input.model,key:input.key,instructions:'Return a JSON object with a text field.',context:{question:'Reply OK'},maxTokens:50}); }
    catch (error) { throw fail(400,error?.status===429?'Квота провайдера исчерпана':error?.status===401||error?.status===403?'Ключ отклонён провайдером':'Не удалось подключить модель — проверь данные'); }
    const sealed=await sealAiKey(env.CODEPATH_AI_KEY_SECRET,session.id,input.key);
    await env.DB.prepare('INSERT INTO account_ai_credentials(user_id,provider,model,sealed_key,active,updated_at) VALUES(?,?,?,?,1,?) ON CONFLICT(user_id) DO UPDATE SET provider=excluded.provider,model=excluded.model,sealed_key=excluded.sealed_key,active=1,updated_at=excluded.updated_at').bind(session.id,input.provider,input.model,sealed,Date.now()).run();
    return json(200,{ok:true,provider:input.provider,model:input.model});
  }
  if (pathname === '/api/accounts/saved/list') {
    const accounts = [], seen = new Set();
    for (let slot=0;slot<5;slot++) {
      const saved = await sessionForToken(cookie(request, `cp_saved_${slot}`), env);
      if (saved && !seen.has(saved.id)) { seen.add(saved.id); accounts.push({slot,user:await publicAccount(env,saved)}); }
    }
    if (!seen.has(session.id)) accounts.unshift({slot:null,user:await publicAccount(env,session)});
    return json(200,{accounts});
  }
  if (pathname === '/api/accounts/saved/add') {
    const current = cookie(request,'cp_session');
    let slot, freeCount=0;
    for (let index=0;index<5;index++) {
      const savedToken=cookie(request,`cp_saved_${index}`), saved=await sessionForToken(savedToken,env);
      if (!saved) { freeCount++; if(slot===undefined)slot=index; }
      else if(savedToken===current) slot=index;
    }
    if (slot === undefined) throw fail(400,'Можно добавить не больше пяти аккаунтов');
    if (!freeCount && cookie(request,`cp_saved_${slot}`)===current) throw fail(400,'Можно добавить не больше пяти аккаунтов');
    const headers = new Headers();
    headers.append('Set-Cookie',cookieHeader(`cp_saved_${slot}`,current,Math.max(0,Math.floor((session.session_expires-Date.now())/1000))));
    headers.append('Set-Cookie',cookieHeader('cp_session','',0));
    headers.append('Set-Cookie',cookieHeader('cp_execution','',0,'/api/tutor'));
    return json(200,{ok:true},headers);
  }
  if (pathname === '/api/accounts/saved/switch') {
    if (!Number.isInteger(input.slot) || input.slot<0 || input.slot>4) throw fail(400,'Аккаунт не найден');
    const token = cookie(request,`cp_saved_${input.slot}`), target = await sessionForToken(token,env);
    if (!target) throw fail(401,'Вход в этот аккаунт истёк — войди снова');
    const age = Math.max(0,Math.floor((target.session_expires-Date.now())/1000)), headers = new Headers();
    headers.append('Set-Cookie',cookieHeader('cp_session',token,age));
    headers.append('Set-Cookie',cookieHeader('cp_execution',token,age,'/api/tutor'));
    return json(200,{ok:true},headers);
  }
  if (pathname === '/api/accounts/logout') {
    await env.DB.prepare('DELETE FROM account_sessions WHERE digest=?').bind(session.digest).run();
    const headers = new Headers();
    headers.append('Set-Cookie', cookieHeader('cp_session', '', 0));
    headers.append('Set-Cookie', cookieHeader('cp_execution', '', 0, '/api/tutor'));
    for (let slot=0;slot<5;slot++) {
      const savedToken=cookie(request,`cp_saved_${slot}`);
      if (input.all === true && savedToken && /^[A-Za-z0-9_-]{43}$/u.test(savedToken)) await env.DB.prepare('DELETE FROM account_sessions WHERE digest=?').bind(await hash(savedToken)).run();
      if (input.all === true || savedToken === cookie(request,'cp_session')) headers.append('Set-Cookie',cookieHeader(`cp_saved_${slot}`,'',0));
    }
    return json(200, { ok: true }, headers);
  }
  if (pathname === '/api/accounts/username/check') {
    if (typeof input.username !== 'string' || !/^[A-Za-z0-9_]{3,24}$/u.test(input.username)) throw fail(400, 'От 3 до 24 символов: латинские буквы, цифры и подчёркивание');
    const owner = await env.DB.prepare('SELECT id FROM account_users WHERE username=? COLLATE NOCASE').bind(input.username).first();
    return json(200, { available: !owner || owner.id === session.id });
  }
  if (pathname === '/api/accounts/username') {
    if (typeof input.username !== 'string' || !/^[A-Za-z0-9_]{3,24}$/u.test(input.username)) throw fail(400, 'От 3 до 24 символов: латинские буквы, цифры и подчёркивание');
    try { await env.DB.prepare('UPDATE account_users SET username=?,last_username=? WHERE id=?').bind(input.username, input.username, session.id).run(); }
    catch { throw fail(409, 'Этот ник уже занят'); }
    return json(200, { user: await publicAccount(env, { ...session, username: input.username }) });
  }
  if (pathname === '/api/accounts/activity') {
    if (!['home','learn','playground','progress','settings'].includes(input.page)) throw fail(400, 'Некорректная страница');
    await env.DB.prepare('UPDATE account_users SET last_seen=?,activity=? WHERE id=?').bind(Date.now(), input.page, session.id).run();
    return json(200, { ok: true });
  }
  if (pathname === '/api/accounts/progress') return progress(request, env, session, input);
  if (pathname === '/api/accounts/projects') return projects(env, session, input);
  if (pathname === '/api/accounts/avatar') {
    const avatar = input.avatar;
    if (avatar !== null) {
      if (typeof avatar !== 'string' || avatar.length > 67000 || !/^data:image\/(?:webp|png);base64,[A-Za-z0-9+/]+={0,2}$/u.test(avatar)) throw fail(400, 'Выбери небольшое изображение');
      const [header, data] = avatar.split(',');
      let bytes; try { bytes = atob(data); } catch { throw fail(400, 'Некорректное изображение'); }
      if (btoa(bytes) !== data || bytes.length > 50000 || bytes.length < 24) throw fail(400, 'Некорректное изображение');
      if (header === 'data:image/webp;base64' ? !(bytes.startsWith('RIFF') && bytes.slice(8,12) === 'WEBP') : !bytes.startsWith('\x89PNG\r\n\x1a\n')) throw fail(400, 'Некорректное изображение');
      await env.DB.prepare('INSERT INTO account_avatars(user_id,data_url) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET data_url=excluded.data_url').bind(session.id, avatar).run();
    } else await env.DB.prepare('DELETE FROM account_avatars WHERE user_id=?').bind(session.id).run();
    return json(200, { user: await publicAccount(env, session) });
  }
  throw fail(404, 'Не найдено');
}

async function progress(request, env, session, input) {
  const readProgress = () => env.DB.prepare('SELECT * FROM account_progress WHERE user_id=?').bind(session.id).first();
  const readPrefs = () => env.DB.prepare('SELECT * FROM account_preferences WHERE user_id=?').bind(session.id).first();
  if (input.action === 'read') {
    const [row,prefs] = await Promise.all([readProgress(),readPrefs()]);
    return json(200, { progress: row ? JSON.parse(row.data) : emptyProgress(), revision: row?.revision ?? 0, state: prefs ? JSON.parse(prefs.data) : null, stateRevision: prefs?.revision ?? 0 });
  }
  if (input.action !== 'merge') throw fail(400, 'Некорректный запрос');
  let incoming, state;
  try { incoming = accountProgress(input.progress); } catch { throw fail(400, 'Некорректный прогресс'); }
  if (input.state !== undefined) {
    try { state = JSON.stringify(portableState(input.state)); } catch { throw fail(400, 'Некорректные настройки'); }
  }
  let merged, revision;
  // A concurrent writer may have changed the progress after the SELECT.
  // Compare-and-set the whole document, then recompute the merge on a conflict.
  for (let attempt=0; attempt<6; attempt++) {
    const row = await readProgress();
    try { merged = mergeAccountProgress(row ? JSON.parse(row.data) : emptyProgress(), incoming); }
    catch { throw fail(400, 'Некорректный прогресс'); }
    const serialized = JSON.stringify(merged);
    if (serialized.length > 1_800_000) throw fail(413, 'Прогресс слишком большой для синхронизации');
    const written = row
      ? await env.DB.prepare('UPDATE account_progress SET data=?,revision=revision+1,updated_at=? WHERE user_id=? AND revision=? RETURNING revision').bind(serialized,Date.now(),session.id,row.revision).first()
      : await env.DB.prepare('INSERT INTO account_progress(user_id,data,revision,updated_at) VALUES(?,?,1,?) ON CONFLICT(user_id) DO NOTHING RETURNING revision').bind(session.id,serialized,Date.now()).first();
    if (written) { revision = written.revision; break; }
  }
  if (revision === undefined) throw fail(409, 'Прогресс изменился при синхронизации. Попробуй ещё раз.');
  let prefs = await readPrefs(), conflict = false;
  if (input.state !== undefined) {
    if (input.baseStateRevision !== (prefs?.revision ?? 0)) conflict = true;
    else if (state !== prefs?.data) {
      // Compare-and-set in the write itself. Concurrent tabs can both read the
      // same revision, so checking only the earlier SELECT loses preferences.
      const written = prefs
        ? await env.DB.prepare('UPDATE account_preferences SET data=?,revision=revision+1 WHERE user_id=? AND revision=? RETURNING revision').bind(state,session.id,input.baseStateRevision).first()
        : await env.DB.prepare('INSERT INTO account_preferences(user_id,data,revision) VALUES(?,?,1) ON CONFLICT(user_id) DO NOTHING RETURNING revision').bind(session.id,state).first();
      if (!written) conflict = true;
      prefs = await readPrefs();
    }
  }
  return json(200, { progress: merged, revision, state: prefs ? JSON.parse(prefs.data) : null, stateRevision: prefs?.revision ?? 0, conflict });
}

async function projects(env, session, input) {
  const read = async revision => {
    const row = revision === undefined
      ? await env.DB.prepare('SELECT revision,data FROM account_projects WHERE user_id=?').bind(session.id).first()
      : await env.DB.prepare('SELECT revision,data FROM account_project_versions WHERE user_id=? AND revision=?').bind(session.id, revision).first();
    if (revision !== undefined && !row) throw fail(404, 'Версия проектов не найдена');
    let library = { version: 1, revision: 0, projects: [] };
    if (row) { try { library = checkedProjectLibrary(JSON.parse(row.data)); } catch { throw fail(500, 'Не удалось прочитать проекты'); } }
    return { revision: row?.revision ?? 0, library, history: await history() };
  };
  const history = async () => {
    const result = await env.DB.prepare('SELECT revision,updated_at AS updatedAt FROM account_project_versions WHERE user_id=? ORDER BY revision DESC').bind(session.id).all();
    return result.results ?? [];
  };
  if (input.action === 'read') return json(200, await read(input.revision));
  if (input.action !== 'write' || !Number.isSafeInteger(input.baseRevision) || input.baseRevision < 0) throw fail(400, 'Некорректный запрос проектов');
  let library;
  try { library = checkedProjectLibrary(input.library); } catch { throw fail(400, 'Некорректные проекты'); }
  const current = await read();
  if (current.revision !== input.baseRevision) return json(200, { ...current, conflict: true });
  const revision = current.revision + 1, data = JSON.stringify({ ...library, revision }), time = Date.now();
  if (data.length > 8_000_000) throw fail(413, 'Слишком большой список проектов');
  // Both writes check the same pre-update revision inside the atomic batch.
  // Insert history first so neither can apply to an outdated library.
  const args = [session.id, revision, data, time, session.id, input.baseRevision];
  const [saved] = await env.DB.batch([
    env.DB.prepare(`INSERT INTO account_project_versions(user_id,revision,data,updated_at) SELECT ?,?,?,?
      WHERE COALESCE((SELECT revision FROM account_projects WHERE user_id=?),0)=? RETURNING revision`).bind(...args),
    env.DB.prepare(`INSERT INTO account_projects(user_id,revision,data,updated_at) SELECT ?,?,?,?
      WHERE COALESCE((SELECT revision FROM account_projects WHERE user_id=?),0)=?
      ON CONFLICT(user_id) DO UPDATE SET revision=excluded.revision,data=excluded.data,updated_at=excluded.updated_at`).bind(...args),
    env.DB.prepare('DELETE FROM account_project_versions WHERE user_id=? AND revision NOT IN (SELECT revision FROM account_project_versions WHERE user_id=? ORDER BY revision DESC LIMIT 5)').bind(session.id, session.id),
  ]);
  if (!saved.results?.length) return json(200, { ...(await read()), conflict: true });
  return json(200, { revision, library: { ...library, revision }, history: await history(), conflict: false });
}

const serverModels = ['@cf/qwen/qwen3.8-27b','@cf/qwen/qwen2.5-coder-32b-instruct','@cf/meta/llama-3.3-70b-instruct-fp8-fast','@cf/google/gemma-4-26b-a4b-it','@cf/ibm-granite/granite-4.0-h-micro','@cf/openai/gpt-oss-20b','auto'];
// Cache only a confirmed service-wide exhaustion, never account or API-key errors.
// An unavailable cache cannot prevent settlement or access to an existing job.
const quotaMarker='https://cpdth.pages.dev/api/tutor/internal/daily-limit';
async function rememberDailyLimit() {
  const ttl=Math.min(600,86400-Math.floor(Date.now()/1000)%86400);
  try { await globalThis.caches?.default?.put(quotaMarker,new Response('1',{headers:{'Cache-Control':'public, max-age='+ttl}})); } catch {}
}
async function dailyLimitKnown() {
  try { return Boolean(await globalThis.caches?.default?.match(quotaMarker)); } catch { return false; }
}
function budgetExceeded() {
  return fail(429, 'Остатка часового бюджета ИИ не хватает для этого запроса.');
}
async function tutorStatus(env, request) {
  const sessionSecret = env.CODEPATH_TUTOR_SESSION_SECRET || env.CLOUDFLARE_API_TOKEN;
  if (!sessionSecret || typeof env.AI?.run !== 'function') return json(200, { available: false, configured: false, providerKind: null, engine: 'cloudflare', state: 'not-configured', session: null });
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const nonce = random();
  const requested=new URL(request.url).searchParams.get('model'), modelIndex=Math.max(0,serverModels.indexOf(requested));
  const modelCode=String(modelIndex);
  const {user,saved}=await tutorAccount(request,env);
  // A signed choice binds both account and key generation. A stale window
  // cannot silently dispatch a BYOK prompt to the service after sign-out.
  const selection=await selectionDigest(saved);
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(sessionSecret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const data=[timestamp,nonce,modelCode,selection].join('.');
  const signature=b64url(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(data+'.'+(user?.id??'guest'))));
  const ip=request.headers.get('cf-connecting-ip')||'unknown';
  const hourly=saved?null:await budgetStatus(env.DB,user?`user:${user.id}`:`ip:${await hash(ip)}`,Date.now());
  let service;
  if (!saved && requested==='auto' && new URL(request.url).searchParams.has('routes') && env.TUTOR_JOBS) {
    const stub=env.TUTOR_JOBS.get(env.TUTOR_JOBS.idFromName('service-dispatch-v1'));
    const response=await stub.fetch(new Request('https://internal/internal/service-inference'));
    if(response.ok)service=await response.json();
  }
  return json(200, { available: true, configured: true, providerKind: 'cloud', engine: saved?.provider??'cloudflare', model:saved?.model??serverModels[modelIndex], state: 'configured', session: data+'.'+signature, hourly, budgetApplies:!saved, serverNow: Date.now(), ...(service?{service}:{}) });
}

async function tutorAccount(request,env){
  const user=await sessionForToken(cookie(request,'cp_execution'),env);
  const saved=user?await env.DB.prepare('SELECT provider,model,sealed_key FROM account_ai_credentials WHERE user_id=? AND active=1').bind(user.id).first():null;
  return {user,saved};
}
const selectionDigest=saved=>hash(saved?JSON.stringify([saved.provider,saved.model,saved.sealed_key]):'service');

async function verifyTutorSession(value,env,{user,saved},readOnly=false) {
  const sessionSecret=env.CODEPATH_TUTOR_SESSION_SECRET||env.CLOUDFLARE_API_TOKEN;
  if(typeof value!=='string'||value.length>200||!sessionSecret)return null;
  const parts=value.split('.'),signature=parts.pop();
  const [timestamp,nonce,code='0',selection]=parts;
  if(!/^\d{10}$/u.test(timestamp)||!/^[A-Za-z0-9_-]{43}$/u.test(nonce)||!/^[0-6]$/u.test(code)||!/^[A-Za-z0-9_-]{43}$/u.test(signature))return null;
  const seconds=Math.floor(Date.now()/1000);
  if(Number(timestamp)>seconds+60||seconds-Number(timestamp)>1800)return null;
  // Legacy tokens may finish polling their existing jobs, never start new ones.
  if(parts.length!==4&&(!readOnly||![2,3].includes(parts.length)))return null;
  if(!readOnly&&selection!==await selectionDigest(saved))return null;
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(sessionSecret),{name:'HMAC',hash:'SHA-256'},false,['verify']);
  const bytes=Uint8Array.from(atob(signature.replaceAll('-','+').replaceAll('_','/')+'='),c=>c.charCodeAt(0));
  const data=parts.join('.')+(selection?'.'+(user?.id??'guest'):'');
  return await crypto.subtle.verify('HMAC',key,bytes,new TextEncoder().encode(data))?serverModels[Number(code)]:null;
}

async function tutorJob(request,env,pathname){
  const id=pathname.slice('/api/tutor/jobs/'.length),owner=request.headers.get('x-codepath-job-owner');
  const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/u;
  if(!uuid.test(id)||!uuid.test(owner??''))throw fail(400,'Некорректный номер задачи');
  if(!['POST','GET','DELETE'].includes(request.method))throw fail(405,'Метод не поддерживается');
  requestOrigin(request);
  const account=await tutorAccount(request,env);
  const model=await verifyTutorSession(request.headers.get('x-codepath-session'),env,account,request.method!=='POST');
  if(!model)throw fail(403,'Обнови статус наставника');
  if(!env.TUTOR_JOBS)throw fail(503,'Подготовка занятий пока недоступна');
  const {user,saved:active}=account;
  let principal,payload;
  let providerConfig;
  let createdReservation = false;
  if(request.method==='POST'){
    payload=await bodyJson(request,131072);
    if(active){
      if(!env.CODEPATH_AI_KEY_SECRET)throw fail(503,'Ключ ИИ недоступен');
      const key=await openAiKey(env.CODEPATH_AI_KEY_SECRET,user.id,active.sealed_key);
      providerConfig={provider:active.provider,model:active.model,key};
    }
    if(!active){
      const ip=request.headers.get('cf-connecting-ip')||'unknown';
      const subject=user?`user:${user.id}`:`ip:${await hash(ip)}`;
      principal=await hash(subject);
      if(model!=='auto'&&await dailyLimitKnown()){
        const existing=await env.DB.prepare('SELECT id FROM account_ai_usage WHERE id=? AND subject=? AND model=?').bind(id,subject,model).first();
        if(!existing)throw fail(429,dailyLimit);
      }
      const context={...payload,locale:payload.interfaceLanguage??'ru'};
      const maxOutputTokens=generationTokens(context);
      const reservation=await reserveBudget(env.DB,{id,subject,model,inputTokens:estimateTokens(payload),maxOutputTokens});
      if(!reservation.reserved)throw budgetExceeded();
      createdReservation = !reservation.duplicate;
    }
  }
  const headers=new Headers({'Content-Type':'application/json','X-CodePath-Job-Owner':owner,'X-CodePath-Server-Model':model});
  if(providerConfig)headers.set('X-CodePath-Private-Request','1');
  if(principal)headers.set('X-CodePath-Service-Principal',principal);
  const stub=env.TUTOR_JOBS.get(env.TUTOR_JOBS.idFromName(id));
  let response;
  try {
    response=await stub.fetch(new Request('https://internal/api/tutor/jobs/'+id,{method:request.method,headers,...(payload?{body:providerConfig?JSON.stringify({providerConfig,body:JSON.stringify(payload)}):JSON.stringify(payload)}:{})}));
  } catch (error) {
    if(createdReservation)await settleBudget(env.DB,id,model,0,0);
    throw error;
  }
  if(['GET','DELETE'].includes(request.method)&&response.ok){
    const data=await response.clone().json().catch(()=>null);
    if (request.method === 'GET' && ['waiting-model','generating','validating'].includes(data?.state)
      && Number.isFinite(data.createdAt) && Date.now() - data.createdAt >= 240000) {
      await settleBudget(env.DB,id,model,0,0);
      await stub.fetch(new Request('https://internal/api/tutor/jobs/'+id,
        {method:'DELETE',headers,signal:AbortSignal.timeout(4000)})).catch(()=>{});
      return json(200,{id,state:'failed',error:'Подготовка заняла слишком много времени. Попробуй ещё раз'});
    }
    if(['generated','failed','cancelled'].includes(data?.state)){
      if(data.state==='failed' && data.error===dailyLimit)await rememberDailyLimit();
      const usage=data.state==='generated'?data.usage:null;
      await settleBudget(env.DB,id,model,usage?.input??0,usage?.output??0,usage?.routed);
    }
  }
  if(createdReservation&&!response.ok)await settleBudget(env.DB,id,model,0,0);
  return response;
}

async function tutor(request, env) {
  if (request.method === 'GET' && new URL(request.url).pathname === '/api/tutor/status') return tutorStatus(env,request);
  if (request.method !== 'POST') throw fail(405, 'Метод не поддерживается');
  if (!(env.CODEPATH_TUTOR_SESSION_SECRET || env.CLOUDFLARE_API_TOKEN) || typeof env.AI?.run !== 'function') throw fail(503, 'ИИ пока не настроен');
  const account=await tutorAccount(request,env);
  const serverModel=await verifyTutorSession(request.headers.get('x-codepath-session'),env,account);
  if (!serverModel) throw fail(403, 'Обнови статус наставника');
  const input = await bodyJson(request, 131_072);
  if (input.consent !== true || !text(input.intent, 80) || !['ru','en'].includes(input.interfaceLanguage ?? 'ru')) throw fail(400, 'Проверь согласие и поля запроса');
  const ip = request.headers.get('cf-connecting-ip') || 'unknown';
  const {user:tutorUser,saved}=account;
  let homeAdvice;
  if(input.intent==='home-advice'){
    try { homeAdvice=adviceRequest(input.adviceRequest); }
    catch { throw fail(400, 'Некорректные данные для рекомендации'); }
  }
  const context = { ...input, ...homeAdvice, intent: input.intent, locale: input.interfaceLanguage ?? 'ru' };
  delete context.consent;
  delete context.interfaceLanguage;
  const { instructions, schema } = providerSpecification(context);
  const dynamic = input.intent?.startsWith('curriculum-');
  if(!saved && serverModel!=='auto' && await dailyLimitKnown())throw fail(429,dailyLimit);
  const inputTokens=estimateTokens({instructions,schema,context:providerContext(context)});
  const subject=tutorUser?'user:'+tutorUser.id:'ip:'+await hash(ip);
  const requestId=request.headers.get('x-codepath-request-id');
  if(requestId&&!/^[0-9a-f-]{36}$/i.test(requestId))throw fail(400,'Некорректный номер запроса');
  const usageId=requestId?'direct:'+await hash(subject+':'+requestId):crypto.randomUUID();
  if(!saved){
    const reservation=await reserveBudget(env.DB,{id:usageId,subject,model:serverModel,inputTokens,maxOutputTokens:generationTokens(context)});
    if(!reservation.reserved)throw budgetExceeded();
    if(reservation.duplicate)throw fail(409,'Запрос уже отправлен');
  }
  let modelResult;
  try {
    if(saved){const key=await openAiKey(env.CODEPATH_AI_KEY_SECRET,tutorUser.id,saved.sealed_key);modelResult=await requestUserAi({provider:saved.provider,model:saved.model,key,instructions:instructions+'\nReturn only JSON matching this schema: '+JSON.stringify(schema),context:providerContext(context),maxTokens:generationTokens(context)});}
    else {
      const args={
      max_tokens: generationTokens(context), temperature: 0.3, stream: false,
      chat_template_kwargs: { enable_thinking: false },
      response_format: dynamic || homeAdvice ? { type: 'json_schema', json_schema: schema } : { type: 'json_object' },
      messages: [{ role: 'system', content: instructions + '\nReturn only the requested DATA object, not the JSON schema itself. Never add schema metadata such as type, properties, required, additionalProperties or $defs to the answer. Do not wrap it in Markdown. Validation schema:\n' + JSON.stringify(schema) }, { role: 'user', content: JSON.stringify(providerContext(context)) }],
      };
      modelResult=serverModel==='auto'
        ?await inferService(env,await hash(subject),context,args,request.signal)
        :await env.AI.run(serverModel,args);
    }
    if(!saved && modelResult?.success===false)throw modelResult;
  } catch(error) {
    if(!saved)await settleBudget(env.DB,usageId,serverModel,0,0);
    if(!saved && (error?.code==='DAILY_ALLOCATION'||dailyAllocationError(error))){await rememberDailyLimit();throw fail(429,dailyLimit);}
    throw fail(503, 'Workers AI сейчас недоступен');
  }
  const tokens=saved?null:measuredTokens(modelResult,inputTokens,estimateTokens(modelResult));
  try {
  const maxOutput = ['activities-v1','activities-v2'].includes(context.lessonFormat) ? 24_000 : 16_000;
  let output;
  try {
    output = parseWorkersAiOutput(modelResult, { allowPlainText: input.intent === 'help' });
    if (JSON.stringify(output).length > maxOutput) throw new Error('Workers AI response is too large');
  } catch { throw fail(502, 'ИИ вернул некорректный ответ'); }
  const result = { source: 'external-model', providerKind: 'cloud' };
  if (context.intent === 'program-plan') result.proposal = output;
  else if (context.intent === 'exercise-variant') result.spec = output;
  else if (context.intent === 'activity-review') result.review = output;
  else if (context.intent === 'ui-screen') result.spec = output;
  else if (context.intent === 'home-advice') {
    try { result.advice = adviceResponse(output, homeAdvice); }
    catch { throw fail(502, 'ИИ вернул некорректные рекомендации'); }
  }
  else if (dynamic) result.content = output;
  else {
    if (typeof output.text !== 'string' || !output.text.trim() || output.text.length > 8000 || !Array.isArray(output.recommendations) || output.recommendations.length > 3) throw fail(502, 'ИИ вернул неполный ответ');
    result.text = output.text;
    result.recommendations = output.recommendations;
  }
  if(tokens)await settleBudget(env.DB,usageId,serverModel,tokens.input,tokens.output,serverModel==='auto'?modelResult.routed:undefined);
  return json(200, result);
  } catch(error) {
    if(!saved)await settleBudget(env.DB,usageId,serverModel,0,0);
    throw error;
  }
}

export default {
  async fetch(request, env) {
    const pathname = new URL(request.url).pathname;
    try {
      if (pathname.startsWith('/api/feedback/')) return await feedback(request,env);
      if (pathname.startsWith('/api/accounts/')) return await accounts(request, env, pathname);
      if (pathname.startsWith('/api/tutor/jobs/')) return await tutorJob(request,env,pathname);
      if (pathname === '/api/tutor' || pathname === '/api/tutor/status') return await tutor(request, env);
      if (pathname.startsWith('/api/')) return json(404, { error: 'Не найдено' });
      return env.ASSETS.fetch(request);
    } catch (error) {
      return json(error.status ?? 500, { error: error.status ? error.message : 'Сервис временно недоступен' });
    }
  },
};

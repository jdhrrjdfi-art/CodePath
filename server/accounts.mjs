import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { googleIdentityVerifier } from './google-identity.mjs';
import { githubAuthorization, githubSubject } from './github-identity.mjs';
import { discordAuthorization, discordSubject, relayedDiscordSubject } from './discord-identity.mjs';
import { accountProgress, mergeAccountProgress } from '../src/accounts/progress.js';
import {EmailCodes,normalizedEmail} from './email-codes.mjs';
import {validatedAvatar} from './avatar.mjs';
import {portableState} from '../src/accounts/portable-state.js';
import { AccountProjects } from './account-projects.mjs';

const hash = value => createHash('sha256').update(value).digest('hex');
const random = () => randomBytes(32).toString('base64url');
const equal = (a,b) => {
  if(typeof a!=='string'||typeof b!=='string')return false;
  const left=Buffer.from(a),right=Buffer.from(b);
  return left.length===right.length&&timingSafeEqual(left,right);
};
const fail = (status, error) => { throw Object.assign(new Error(error), { status }); };
const cookie = (request, name) => (request.headers.cookie ?? '').split(';').map(item => item.trim()).find(item => item.startsWith(name + '='))?.slice(name.length + 1);
const providerOf = subject => subject.startsWith('discord:') ? 'discord' : subject.startsWith('github:') ? 'github' : subject.startsWith('email:') ? 'email' : 'google';
const githubCallback = '/api/accounts/github/callback';
const emptyProgress = () => ({ version: 1, completed: {}, attempts: [], lessonLearning: {}, lessonPractice: {} });

export class Accounts {
  constructor({ clientId, databaseFile, origins = ['http://localhost:5173'], adminSubjects = [], ownerEmail='', verifyIdentity, sender=null, github=null, githubFetch, discord=null, discordFetch, now = () => Date.now() }) {
    if (!/^\d+-[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(clientId ?? '')) throw new Error('Invalid Google client ID');
    this.clientId = clientId;
    this.github = github;
    this.githubFetch = githubFetch;
    this.discord=discord;this.discordFetch=discordFetch;
    this.origins = origins.map(value => {
      const url = new URL(value);
      if (url.origin !== value || (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname)))) throw new Error('Accounts require HTTPS or localhost');
      return value;
    });
    if (!this.origins.length || this.origins.length > 5) throw new Error('Missing account origins');
    this.secure = this.origins.every(value => value.startsWith('https:'));
    if (!this.secure && this.origins.some(value => value.startsWith('https:'))) throw new Error('Do not mix production and localhost accounts');
    this.adminSubjects = new Set(adminSubjects);
    this.ownerEmail=ownerEmail?normalizedEmail(ownerEmail):'';
    this.ownerDigest=this.ownerEmail?hash(this.ownerEmail):'';
    this.now = now;
    this.verifyIdentity = verifyIdentity ?? googleIdentityVerifier({ clientId, now });
    this.limits = new Map();
    if (databaseFile !== ':memory:') mkdirSync(path.dirname(databaseFile), { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(databaseFile);
    this.db.exec(`PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS account_users (id TEXT PRIMARY KEY, google_subject TEXT NOT NULL UNIQUE, username TEXT COLLATE NOCASE UNIQUE, created_at INTEGER NOT NULL, last_seen INTEGER NOT NULL, activity TEXT NOT NULL DEFAULT 'home');
      CREATE TABLE IF NOT EXISTS account_sessions (digest TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES account_users(id) ON DELETE CASCADE, csrf TEXT NOT NULL, expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS account_challenges (digest TEXT PRIMARY KEY, nonce TEXT NOT NULL, csrf TEXT NOT NULL, origin TEXT NOT NULL, expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS account_progress (user_id TEXT PRIMARY KEY REFERENCES account_users(id) ON DELETE CASCADE, data TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS account_preferences(user_id TEXT PRIMARY KEY REFERENCES account_users(id) ON DELETE CASCADE,data TEXT NOT NULL,revision INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS account_avatars(user_id TEXT PRIMARY KEY REFERENCES account_users(id) ON DELETE CASCADE,data_url TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS account_owner_google(subject TEXT PRIMARY KEY,owner_digest TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS account_identities(subject TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES account_users(id) ON DELETE CASCADE);
      CREATE TABLE IF NOT EXISTS account_link_challenges(digest TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES account_users(id) ON DELETE CASCADE,session_digest TEXT NOT NULL,expires INTEGER NOT NULL);
    `);
    this.projects = new AccountProjects(this.db, this.now);
    if(!this.db.prepare('PRAGMA table_info(account_users)').all().some(column=>column.name==='last_username'))this.db.exec('ALTER TABLE account_users ADD COLUMN last_username TEXT');
    this.email=new EmailCodes({db:this.db,sender,now});
    this.emailConfigured=Boolean(sender);
  }
  close() { this.db.close(); }
  isAdmin(row){
    if(['github','discord'].includes(providerOf(row.google_subject)))return false;
    if(row.google_subject.startsWith('email:'))return Boolean(this.ownerDigest&&row.google_subject==='email:'+this.ownerDigest);
    return this.adminSubjects.has(row.google_subject)||Boolean(this.ownerDigest&&this.db.prepare('SELECT 1 FROM account_owner_google WHERE subject=? AND owner_digest=?').get(row.google_subject,this.ownerDigest));
  }
  user(row) { const provider=providerOf(row.google_subject),linkedProviders=[...new Set([provider,...this.db.prepare('SELECT subject FROM account_identities WHERE user_id=?').all(row.id).map(item=>providerOf(item.subject))])];return { id: row.id, username: row.username, provider, linkedProviders, avatar:this.db.prepare('SELECT data_url FROM account_avatars WHERE user_id=?').get(row.id)?.data_url??null,admin:this.isAdmin(row) }; }
  identityUser(subject){return this.db.prepare('SELECT * FROM account_users WHERE google_subject=? OR id=(SELECT user_id FROM account_identities WHERE subject=?)').get(subject,subject);}
  bindIdentity(subject,current){
    const existing=this.identityUser(subject);
    if(existing&&existing.id!==current.id)fail(409,'Этот способ входа уже связан с другим аккаунтом');
    this.db.prepare('INSERT INTO account_identities(subject,user_id) VALUES(?,?) ON CONFLICT(subject) DO NOTHING').run(subject,current.id);
    return this.user(current);
  }
  establishSession(request,subject){
    let user=this.identityUser(subject);
    if(!user){
      this.db.prepare('INSERT INTO account_users(id,google_subject,created_at,last_seen) VALUES(?,?,?,?) ON CONFLICT(google_subject) DO NOTHING').run(randomUUID(),subject,this.now(),this.now());
      user=this.db.prepare('SELECT * FROM account_users WHERE google_subject=?').get(subject);
    }
    if(!user.username&&user.last_username&&!this.db.prepare('SELECT 1 FROM account_users WHERE username=?').get(user.last_username)){
      this.db.prepare('UPDATE account_users SET username=last_username WHERE id=?').run(user.id);user=this.db.prepare('SELECT * FROM account_users WHERE id=?').get(user.id);
    }
    const token=random(),csrf=random(),old=this.session(request);
    if(old)this.db.prepare('DELETE FROM account_sessions WHERE digest=?').run(old.digest);
    this.db.prepare('INSERT INTO account_sessions VALUES(?,?,?,?)').run(hash(token),user.id,csrf,this.now()+604800000);
    return {body:{user:this.user(user),csrf},cookie:this.headersCookie('cp_session',token,604800),executionCookie:this.headersCookie('cp_execution',token,604800,'/api/tutor')};
  }
  session(request) {
    const token = cookie(request, request.url?.startsWith('/api/tutor/')?'cp_execution':'cp_session');
    if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
    return this.db.prepare('SELECT u.*, s.csrf, s.digest, s.expires AS session_expires FROM account_sessions s JOIN account_users u ON u.id=s.user_id WHERE s.digest=? AND s.expires>?').get(hash(token), this.now()) ?? null;
  }
  headersCookie(name, value, age, scope='/api/accounts') { return `${name}=${value}; HttpOnly; SameSite=Lax; Path=${scope}; Max-Age=${age}${this.secure ? '; Secure' : ''}`; }
  limit(key, count, interval) {
    const at = this.now();
    for (const [id, value] of this.limits) if (at >= value.end) this.limits.delete(id);
    if (this.limits.size > 5000) fail(429,'Слишком много запросов - попробуй позже');
    const value = this.limits.get(key) ?? { end: at + interval, count: 0 };
    value.count++;
    this.limits.set(key,value);
    if (value.count > count) fail(429,'Слишком много запросов - попробуй позже');
  }
  async handle(request, response) {
    const pathname = request.url?.split('?')[0];
    if (!pathname?.startsWith('/api/accounts/')) return false;
    const send = (status, body, headers = {}) => { response.writeHead(status, { 'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff', ...headers }); response.end(JSON.stringify(body)); };
    try {
      const requestOrigin = request.headers.origin;
      const allowedOrigin = this.origins.find(value => new URL(value).host === request.headers.host);
      const oauthProvider=pathname.startsWith('/api/accounts/discord/')?'discord':'github';
      const oauthConfig=oauthProvider==='discord'?this.discord:this.github;
      const oauthCallback = [githubCallback,'/api/accounts/discord/callback'].includes(pathname) && request.method === 'GET';
      if (!allowedOrigin || (!oauthCallback && request.headers['sec-fetch-site'] === 'cross-site') || (requestOrigin && !this.origins.includes(requestOrigin))) fail(403,'Источник запроса запрещён');
      this.limit('ip:' + request.socket.remoteAddress, 600, 60000);
      this.db.prepare('DELETE FROM account_sessions WHERE expires<=?').run(this.now());
      this.db.prepare('DELETE FROM account_challenges WHERE expires<=?').run(this.now());
      this.db.prepare('DELETE FROM account_link_challenges WHERE expires<=?').run(this.now());
      if(pathname==='/api/accounts/discord/prepare'&&request.method==='GET'){
        const token=cookie(request,'cp_discord'),state=new URL(request.url,allowedOrigin).searchParams.get('state');
        const challenge=token&&/^[A-Za-z0-9_-]{43}$/.test(token)&&this.db.prepare('SELECT * FROM account_challenges WHERE digest=? AND expires>?').get(hash('discord:'+token),this.now());
        const link=challenge&&this.db.prepare('SELECT * FROM account_link_challenges WHERE digest=? AND expires>?').get(challenge.digest,this.now()),current=this.session(request);
        if(!challenge||challenge.origin!==allowedOrigin||!equal(state,challenge.nonce)||(link&&(!current||current.id!==link.user_id||current.digest!==link.session_digest)))fail(403,'Вход устарел');
        send(200,{ready:true});return true;
      }
      if (oauthCallback) {
        const clear = this.headersCookie('cp_'+oauthProvider, '', 0);
        const redirect = (ok, cookies = [clear]) => {
          response.writeHead(303, {
            Location: allowedOrigin + '/#/settings' + (ok ? '?profile=open' : '?signin='+oauthProvider+'-error'),
            'Set-Cookie': cookies, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer',
          });
          response.end();
        };
        this.limit('github-callback:' + request.socket.remoteAddress, 20, 60000);
        const { searchParams } = new URL(request.url, allowedOrigin);
        const token = cookie(request,'cp_'+oauthProvider), state = searchParams.get('state'), code = searchParams.get('code');
        const challenge = token && /^[A-Za-z0-9_-]{43}$/.test(token) &&
          this.db.prepare('SELECT * FROM account_challenges WHERE digest=? AND expires>?').get(hash(oauthProvider+':'+token), this.now());
        if (!oauthConfig || !challenge || challenge.origin !== allowedOrigin || !/^[A-Za-z0-9_-]{43}$/.test(state ?? '') || !equal(state,challenge.nonce)) {
          redirect(false);
          return true;
        }
        this.db.prepare('DELETE FROM account_challenges WHERE digest=?').run(challenge.digest);
        const linking=this.db.prepare('SELECT * FROM account_link_challenges WHERE digest=? AND expires>?').get(challenge.digest,this.now());
        this.db.prepare('DELETE FROM account_link_challenges WHERE digest=?').run(challenge.digest);
        if (!/^[A-Za-z0-9_-]{1,128}$/.test(code ?? '')) { redirect(false); return true; }
        try {
          const subject = oauthProvider==='discord'?(this.discord.relaySecret?relayedDiscordSubject(this.discord,request.headers,state,code,token):await discordSubject(this.discord,allowedOrigin,code,this.discordFetch)):await githubSubject(this.github, allowedOrigin, code, challenge.csrf, this.githubFetch);
          if(linking){
            const current=this.session(request);
            if(!current||current.id!==linking.user_id||current.digest!==linking.session_digest)throw new Error('Link session changed');
            this.bindIdentity(subject,current);redirect(true);return true;
          }
          if(oauthProvider==='discord'&&!this.identityUser(subject))throw new Error('Discord must be linked to an existing account');
          const signed = this.establishSession(request, subject);
          redirect(true, [signed.cookie, signed.executionCookie, clear]);
        } catch { redirect(false); }
        return true;
      }
      if (pathname === '/api/accounts/config' && request.method === 'GET') {
        send(200,{ configured:true, clientId:this.clientId,emailConfigured:this.emailConfigured,githubConfigured:Boolean(this.github),discordConfigured:Boolean(this.discord),linkingConfigured:true }); return true;
      }
        if (['/api/accounts/github/start','/api/accounts/github/link','/api/accounts/discord/start','/api/accounts/discord/link'].includes(pathname) && request.method === 'POST') {
        if (requestOrigin !== allowedOrigin || request.headers['content-type']?.split(';')[0] !== 'application/json') fail(403,'Источник запроса запрещён');
        if (!oauthConfig) fail(503,oauthProvider==='discord'?'Discord не подключён':'GitHub не подключён');
        const linking=pathname.endsWith('/link'),current=this.session(request);
        if(linking&&(!current||request.headers['x-codepath-account-id']!==current.id||!equal(request.headers['x-codepath-csrf'],current.csrf)))fail(401,'Подтверди вход в аккаунт');
        this.limit('github-start:' + request.socket.remoteAddress, 20, 60000);
        if (Number(this.db.prepare('SELECT count(*) AS n FROM account_challenges').get().n) >= 1000) fail(429,'Попробуй позже');
        const token = random(), state = random(), verifier = random();
        const digest=hash(oauthProvider+':'+token);
        this.db.prepare('INSERT INTO account_challenges VALUES(?,?,?,?,?)').run(digest,state,verifier,requestOrigin,this.now()+600000);
        if(linking)this.db.prepare('INSERT INTO account_link_challenges VALUES(?,?,?,?)').run(digest,current.id,current.digest,this.now()+600000);
        send(200,{url:oauthProvider==='discord'?discordAuthorization(this.discord,requestOrigin,state):githubAuthorization(this.github,requestOrigin,state,verifier)}, {'Set-Cookie':this.headersCookie('cp_'+oauthProvider,token,600)});
        return true;
      }
      const session = this.session(request);
      if (pathname === '/api/accounts/me' && request.method === 'GET') {
        send(200,{ user:session ? this.user(session) : null, csrf:session?.csrf ?? null },{'Set-Cookie':this.headersCookie('cp_execution',session?cookie(request,'cp_session'):'',session?Math.max(0,Math.floor((session.session_expires-this.now())/1000)):0,'/api/tutor')});return true;
      }
      if (pathname === '/api/accounts/session' && request.method === 'GET') {send(200,{user:session?{id:session.id}:null});return true;}
      if (pathname === '/api/accounts/challenge' && request.method === 'POST') {
        if (!this.origins.includes(requestOrigin)) fail(403,'Источник запроса запрещён');
        this.limit('login:' + request.socket.remoteAddress, 20, 60000);
        if (Number(this.db.prepare('SELECT count(*) AS n FROM account_challenges').get().n) >= 1000) fail(429,'Попробуй позже');
        const token = random(), nonce = random(), csrf = random();
        this.db.prepare('INSERT INTO account_challenges VALUES(?,?,?,?,?)').run(hash(token),nonce,csrf,requestOrigin,this.now()+900000);
        send(200,{ nonce,csrf },{ 'Set-Cookie':this.headersCookie('cp_login',token,900) }); return true;
      }
      if (request.method !== 'POST' || !this.origins.includes(requestOrigin) || request.headers['content-type']?.split(';')[0] !== 'application/json') fail(403,'Нет разрешения на запрос');
      if (!['/api/accounts/google','/api/accounts/email/start','/api/accounts/email/verify','/api/accounts/email/link/start','/api/accounts/email/link/verify','/api/accounts/logout','/api/accounts/username','/api/accounts/username/check','/api/accounts/avatar','/api/accounts/projects','/api/accounts/progress','/api/accounts/activity','/api/accounts/admin/users','/api/accounts/admin/user'].includes(pathname)) fail(404,'Не найдено');
      const chunks=[]; let length=0;
      for await (const chunk of request) { length+=chunk.length; if(length>(pathname==='/api/accounts/projects'?8100000:2000000)) fail(413,'Слишком большой запрос'); chunks.push(chunk); }
      let input;
      try { input=JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { fail(400,'Некорректный запрос'); }
      if (!input || typeof input !== 'object' || Array.isArray(input)) fail(400,'Некорректный запрос');
      if(['/api/accounts/email/start','/api/accounts/email/link/start'].includes(pathname)){
        const linking=pathname.includes('/link/'),current=this.session(request);
        if(linking&&(!session||!current||session.digest!==current.digest||request.headers['x-codepath-account-id']!==current.id||!equal(request.headers['x-codepath-csrf'],current.csrf)))fail(401,'Подтверди вход в аккаунт');
        this.limit('email-start:'+request.socket.remoteAddress,10,900000);
        const delivery=await this.email.start(input.email,input.language);
        if(linking){
          if(this.session(request)?.digest!==current.digest)fail(401,'Аккаунт изменился');
          this.db.prepare('INSERT INTO account_link_challenges VALUES(?,?,?,?)').run(hash('email:'+delivery.token),current.id,current.digest,this.now()+600000);
        }
        send(200,{csrf:delivery.csrf,retryAfter:60},{'Set-Cookie':this.headersCookie('cp_email',delivery.token,600)});return true;
      }
      if(['/api/accounts/email/verify','/api/accounts/email/link/verify'].includes(pathname)){
        if(!this.emailConfigured)fail(503,'Отправка кодов ещё не настроена');
        this.limit('email-verify:'+request.socket.remoteAddress,30,900000);
        const linking=pathname.includes('/link/'),current=this.session(request),emailToken=cookie(request,'cp_email');
        if(linking){
          const target=this.db.prepare('SELECT * FROM account_link_challenges WHERE digest=? AND expires>?').get(hash('email:'+(emailToken??'')),this.now());
          if(!target||!session||!current||session.digest!==current.digest||target.user_id!==current.id||target.session_digest!==current.digest||request.headers['x-codepath-account-id']!==current.id||!equal(input.sessionCsrf,current.csrf))fail(401,'Подтверди вход в аккаунт');
        }
        const subject=this.email.verify({token:cookie(request,'cp_email'),csrf:request.headers['x-codepath-csrf'],code:input.code});
        if(linking){
          this.db.prepare('DELETE FROM account_link_challenges WHERE digest=?').run(hash('email:'+emailToken));
          send(200,{user:this.bindIdentity(subject,current),csrf:current.csrf},{'Set-Cookie':this.headersCookie('cp_email','',0)});return true;
        }
        const signed=this.establishSession(request,subject);
        send(200,signed.body,{'Set-Cookie':[signed.cookie,signed.executionCookie,this.headersCookie('cp_email','',0)]});return true;
      }
      if (pathname === '/api/accounts/google') {
        this.limit('verify:' + request.socket.remoteAddress,20,60000);
        const loginCookie = cookie(request,'cp_login');
        const challenge = loginCookie && this.db.prepare('SELECT * FROM account_challenges WHERE digest=? AND expires>?').get(hash(loginCookie),this.now());
        if (!challenge || challenge.origin !== requestOrigin || !equal(request.headers['x-codepath-csrf'],challenge.csrf)) fail(403,'Вход устарел - попробуй ещё раз');
        this.db.prepare('DELETE FROM account_challenges WHERE digest=?').run(challenge.digest);
        let identity;
        try { identity=await this.verifyIdentity(input.credential,challenge.nonce); } catch { fail(401,'Не удалось подтвердить вход через Google'); }
        if(input.link===true){
          const current=this.session(request);
          if(!session||!current||session.digest!==current.digest||request.headers['x-codepath-account-id']!==current.id||!equal(input.sessionCsrf,current.csrf))fail(401,'Подтверди вход в аккаунт');
          const user=this.bindIdentity(identity.subject,current);
          send(200,{user,csrf:current.csrf},{'Set-Cookie':this.headersCookie('cp_login','',0)});return true;
        }
        if(this.ownerEmail&&identity.email===this.ownerEmail&&identity.authoritativeEmail===true)this.db.prepare('INSERT INTO account_owner_google VALUES(?,?) ON CONFLICT(subject) DO UPDATE SET owner_digest=excluded.owner_digest').run(identity.subject,this.ownerDigest);
        const signed=this.establishSession(request,identity.subject);
        send(200,signed.body,{ 'Set-Cookie':[signed.cookie,signed.executionCookie,this.headersCookie('cp_login','',0)] }); return true;
      }
      // Re-read after receiving the body: logout in another tab revokes pending writes.
      const current = this.session(request);
      if (!session || !current || session.digest !== current.digest || request.headers['x-codepath-account-id'] !== current.id || !equal(request.headers['x-codepath-csrf'],current.csrf)) fail(401,'Войди в аккаунт заново');
      this.limit('user:' + current.id,120,60000);
      if (pathname === '/api/accounts/projects') {
        if (input.action === 'read') send(200,{...this.projects.read(current.id,input.revision),history:this.projects.history(current.id)});
        else if (input.action === 'write') send(200,{...this.projects.write(current.id,input.baseRevision,input.library),history:this.projects.history(current.id)});
        else fail(400,'Некорректный запрос проектов');
        return true;
      }
      if (pathname === '/api/accounts/logout') {
        this.db.prepare('DELETE FROM account_sessions WHERE digest=?').run(current.digest);
        send(200,{ ok:true },{ 'Set-Cookie':[this.headersCookie('cp_session','',0),this.headersCookie('cp_execution','',0,'/api/tutor')] }); return true;
      }
      if (pathname === '/api/accounts/username/check') {
        if(typeof input.username !== 'string' || !/^[A-Za-z0-9_]{3,24}$/.test(input.username)) fail(400,'От 3 до 24 символов: латинские буквы, цифры и подчёркивание');
        const owner=this.db.prepare('SELECT id FROM account_users WHERE username=? COLLATE NOCASE').get(input.username);
        send(200,{available:!owner||owner.id===current.id}); return true;
      }
      if (pathname === '/api/accounts/username') {
        if(typeof input.username !== 'string' || !/^[A-Za-z0-9_]{3,24}$/.test(input.username)) fail(400,'От 3 до 24 символов: латинские буквы, цифры и подчёркивание');
        this.limit('name:' + current.id,10,60000);
        try { this.db.prepare('UPDATE account_users SET username=?,last_username=? WHERE id=?').run(input.username,input.username,current.id); }
        catch(error) { if(String(error.message).includes('UNIQUE')) fail(409,'Этот ник уже занят'); throw error; }
        send(200,{ user:this.user(this.db.prepare('SELECT * FROM account_users WHERE id=?').get(current.id)) }); return true;
      }
      if(pathname==='/api/accounts/avatar'){
        let avatar;try{avatar=validatedAvatar(input.avatar);}catch(error){fail(400,error.message);}
        if(avatar===null)this.db.prepare('DELETE FROM account_avatars WHERE user_id=?').run(current.id);
        else this.db.prepare('INSERT INTO account_avatars VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET data_url=excluded.data_url').run(current.id,avatar);
        send(200,{user:this.user(current)});return true;
      }
      if (pathname === '/api/accounts/progress') {
        const row=this.db.prepare('SELECT * FROM account_progress WHERE user_id=?').get(current.id);
        let preferences=this.db.prepare('SELECT * FROM account_preferences WHERE user_id=?').get(current.id);
        if(input.action === 'read') { send(200,{ progress:row ? JSON.parse(row.data) : emptyProgress(), revision:row?.revision ?? 0,state:preferences?JSON.parse(preferences.data):null,stateRevision:preferences?.revision??0 }); return true; }
        if(input.action !== 'merge') fail(400,'Некорректный запрос');
        let progress;
        try { progress=mergeAccountProgress(row ? JSON.parse(row.data) : emptyProgress(),accountProgress(input.progress)); } catch { fail(400,'Некорректный прогресс'); }
        const data=JSON.stringify(progress);
        if(Buffer.byteLength(data)>1800000) fail(413,'Прогресс слишком большой для синхронизации');
        let state;
        if(input.state!==undefined){try{state=JSON.stringify(portableState(input.state));}catch{fail(400,'Некорректные настройки');}}
        let conflict=false;
        if(state!==undefined){
          if(input.baseStateRevision!==(preferences?.revision??0))conflict=true;
          else if(state!==preferences?.data){
            this.db.prepare('INSERT INTO account_preferences VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET data=excluded.data,revision=excluded.revision').run(current.id,state,(preferences?.revision??0)+1);
            preferences=this.db.prepare('SELECT * FROM account_preferences WHERE user_id=?').get(current.id);
          }
        }
        const revision=(row?.revision ?? 0)+1;
        this.db.prepare('INSERT INTO account_progress VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET data=excluded.data,revision=excluded.revision,updated_at=excluded.updated_at').run(current.id,data,revision,this.now());
        send(200,{ progress,revision,state:preferences?JSON.parse(preferences.data):null,stateRevision:preferences?.revision??0,conflict }); return true;
      }
      if(pathname === '/api/accounts/activity') {
        if(!['home','learn','playground','progress','settings'].includes(input.page)) fail(400,'Некорректная страница');
        this.db.prepare('UPDATE account_users SET last_seen=?,activity=? WHERE id=?').run(this.now(),input.page,current.id);
        send(200,{ ok:true }); return true;
      }
      if(pathname === '/api/accounts/admin/users'||pathname==='/api/accounts/admin/user') {
        if(!this.isAdmin(current)) fail(403,'Доступ только для владельца');
        if(pathname.endsWith('/user')){
          if(typeof input.id!=='string'||!/^[a-f0-9-]{36}$/.test(input.id))fail(400,'Некорректный аккаунт');
          const row=this.db.prepare('SELECT u.id,u.google_subject,u.username,u.last_username,u.last_seen,u.activity,a.data_url FROM account_users u LEFT JOIN account_avatars a ON a.user_id=u.id WHERE u.id=?').get(input.id);
          if(!row)fail(404,'Аккаунт не найден');
          const stateRow=this.db.prepare('SELECT data FROM account_preferences WHERE user_id=?').get(row.id);
          const state=stateRow?JSON.parse(stateRow.data):null;
          const settings=state?.settings??null;
          send(200,{user:{id:row.id,provider:providerOf(row.google_subject),username:row.username??row.last_username,activeName:row.username!==null,avatar:row.data_url??null,lastSeen:row.last_seen,activity:row.activity},settings:settings?{theme:settings.theme,interfaceLanguage:settings.interfaceLanguage,fontSize:settings.fontSize,wordWrap:settings.wordWrap,editor:settings.editor,appearance:settings.appearance}:null,courseId:state?.selectedCourseId??null,dailyGoal:state?.learningPreferences?.dailyGoal??null});return true;
        }
        if(typeof input.search !== 'string' || input.search.length>24 || !/^[\w]*$/.test(input.search)) fail(400,'Некорректный поиск');
        const offset=input.offset??0;if(!Number.isInteger(offset)||offset<0||offset>100000)fail(400,'Некорректная страница');
        const rows=this.db.prepare('SELECT u.id,u.google_subject,u.username,u.last_username,u.last_seen,u.activity,a.data_url,p.data FROM account_users u LEFT JOIN account_progress p ON p.user_id=u.id LEFT JOIN account_avatars a ON a.user_id=u.id WHERE instr(lower(coalesce(u.username,u.last_username,\'\')),lower(?))>0 ORDER BY u.created_at,u.id LIMIT 51 OFFSET ?').all(input.search,offset);
        send(200,{hasMore:rows.length>50, users:rows.slice(0,50).map(row => { const progress=row.data ? JSON.parse(row.data) : emptyProgress(); return { id:row.id,provider:providerOf(row.google_subject),username:row.username??row.last_username,activeName:row.username!==null,avatar:row.data_url??null,lastSeen:row.last_seen,activity:row.activity,completed:Object.keys(progress.completed).length,attempts:progress.attempts.length,passed:progress.attempts.filter(entry=>entry.passed).length }; }) }); return true;
      }
    } catch(error) { send(error.status ?? 500,{ error:error.status ? error.message : 'Сервис аккаунтов временно недоступен' }); }
    return true;
  }
}

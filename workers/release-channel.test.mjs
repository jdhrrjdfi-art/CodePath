import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {createHash,randomBytes} from 'node:crypto';
import {it,expect} from 'vitest';
import {channel} from './release-channel.mjs';

const site='https://cpdth.pages.dev';
const secret=()=>randomBytes(32).toString('hex');
const hash=(value,encoding='hex')=>createHash('sha256').update(value).digest(encoding);
const buildCookie=r=>r.headers.get('set-cookie').split(';')[0];
function fixture() {
  const db=new DatabaseSync(':memory:');
  for (const name of ['0001_accounts','0004_account_ai_budget']) {
    db.exec(readFileSync(new URL('./migrations/'+name+'.sql',import.meta.url),'utf8'));
  }
  db.exec("INSERT INTO account_users(id,google_subject,created_at,last_seen) VALUES ('member','example',1,1)");
  const session=randomBytes(32).toString('base64url');
  db.prepare("INSERT INTO account_sessions VALUES(?,'member','test',?)").run(hash(session,'base64url'),Date.now()+86400000);
  const asset=body=>new Response(body,{headers:{'Content-Type':'text/html'}});
  const env={
    DB:{prepare(sql) {
      const st=db.prepare(sql);
      const methods=(...args)=>({run:async()=>({meta:st.run(...args)}),first:async()=>st.get(...args)});
      return {...methods(),bind:methods};
    }},
    ASSETS:{fetch:req=>asset(new URL(req.url).pathname)}
  };
  const key=secret(),expired=secret();
  const worker=channel({stable:{fetch:()=>asset('<head></head>stable')},latest:{fetch:()=>asset('shared API')},
    assets:{'/index.html':['/cp-internal/new.bin','text/html'],'/version.json':['/cp-internal/info.bin','application/json']},
    invitations:{[hash(key)]:{until:Date.now()+60000,seconds:86400},[hash(expired)]:{until:1,seconds:86400}},
    client:'// mock'});
  const call=(path,cookie='',init={})=>worker.fetch(new Request(site+path,{...init,headers:{cookie,...init.headers}}),env);
  const post=(action,cookie='',body='',origin=site)=>call('/api/accounts/beta/'+action,cookie,{
    method:'POST',body,headers:{origin,'Content-Length':String(body.length),'X-CodePath-Channel':'1'}
  });
  const paid=()=>db.exec("INSERT INTO account_ai_entitlements VALUES ('member','pro')");
  return {key,expired,call,post,paid,db,session:'cp_session='+session};
}

it('keeps account, sync and tutor traffic independent of the update channel and its tables',async()=>{
  const {call,db}=fixture();
  const stale='__Host-cp-build='+secret()+'; __Host-cp-pro='+secret();
  db.exec('DROP TABLE IF EXISTS cp_release_devices; DROP TABLE IF EXISTS cp_release_preferences');
  for(const cookie of ['',stale]){
    for(const path of ['accounts/config','accounts/me','accounts/ai/config','accounts/progress','tutor/status?model=auto','tutor/jobs/example','tutor']){
      const method=['accounts/ai/config','accounts/progress','tutor'].includes(path)?'POST':'GET';
      expect(await (await call('/api/'+path,cookie,{method})).text()).toBe('shared API');
    }
  }
});

it('serves the public client by default and refuses direct access to internal assets',async()=>{
  const {call,post}=fixture();
  expect(await (await call('/')).text()).toContain('stable');
  for(const path of ['/cp-internal/new.bin','/%63p-internal/new.bin','/%2563p-internal/new.bin']) expect((await call(path)).status).toBe(404);
  expect(await (await post('sync')).json()).toEqual({pro:false,beta:false});
});

it('grants one device without granting Pro or disclosing the invitation',async()=>{
  const {call,post,key,expired,db}=fixture();
  expect((await post('join','',key,'https://example.org')).status).toBe(403);
  expect((await post('join','',expired)).status).toBe(410);
  expect((await post('join','',secret())).status).toBe(403);
  const rs=await Promise.all([post('join','',key),post('join','',key)]);
  expect(rs.map(r=>r.status).sort()).toEqual([204,410]);
  const ok=rs.find(r=>r.ok);
  expect(ok.headers.get('set-cookie')).toContain('HttpOnly; Secure; SameSite=Lax');
  const cookie=buildCookie(ok);
  expect(await (await post('sync',cookie)).json()).toEqual({beta:true,pro:false});
  expect((await post('enable',cookie)).status).toBe(403);
  expect(await (await call('/',cookie)).text()).toContain('new.bin');
  expect((await call('/version.json',cookie)).headers.get('Cache-Control')).toContain('no-store');
  expect(await (await call('/api/accounts/me',cookie)).text()).toBe('shared API');
  expect(JSON.stringify(db.prepare('SELECT * FROM cp_release_devices').all())).not.toContain(key);
  db.exec('UPDATE cp_release_devices SET expires=1');
  expect((await call('/api/accounts/beta/status',cookie)).status).toBe(403);
});

it('follows the actual Pro entitlement, remembers opt-out across browsers and stops on downgrade',async()=>{
  const {post,call,session,paid,db}=fixture();
  expect((await post('enable',session)).status).toBe(403);
  expect(await (await post('sync',session)).json()).toEqual({beta:false,pro:false});
  paid();
  const response=await post('sync',session);
  expect(await response.json()).toEqual({beta:true,pro:true});
  const device=buildCookie(response), both=session+'; '+device;
  expect((await call('/api/accounts/beta/status',device)).status).toBe(204);
  expect((await post('disable',device)).status).toBe(403);
  expect((await post('disable',both,'','https://example.org')).status).toBe(403);
  expect(await (await post('disable',both)).json()).toEqual({beta:false,pro:true});
  expect(await (await call('/',device)).text()).toContain('stable');
  const other=await post('sync',session);
  expect(await other.json()).toEqual({beta:false,pro:true});
  expect(await (await post('enable',both)).json()).toEqual({beta:true,pro:true});
  expect((await call('/api/accounts/beta/status',buildCookie(other))).status).toBe(204);
  db.exec("UPDATE account_ai_entitlements SET tier='free'");
  expect((await call('/api/accounts/beta/status',device)).status).toBe(403);
  expect((await post('enable',both)).status).toBe(403);
});

it('stops Pro access on logout even if the browser still holds the channel cookie',async()=>{
  const {post,call,session,paid,db}=fixture();
  paid();
  const device=buildCookie(await post('sync',session));
  db.exec('DELETE FROM account_sessions');
  expect((await call('/api/accounts/beta/status',device)).status).toBe(403);
});

it('serves the mail logo without a session even when the stable site would return HTML',async()=>{
  const {call}=fixture();
  const logo=await call('/brand/codepath-mail.png');
  expect(logo.headers.get('content-type')).toBe('image/png');
  expect(Buffer.from(await logo.arrayBuffer())).toEqual(readFileSync(new URL('../public/brand/codepath-mail.png',import.meta.url)));
  expect((await call('/brand/codepath-mail.png','',{method:'HEAD'})).body).toBeNull();
  expect((await call('/cp-internal/new.bin')).status).toBe(404);
});

import { it, expect, vi, afterEach } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import worker from '../workers/pages-entry.mjs';
import { channel } from '../workers/release-channel.mjs';

const origin='https://cpdth.pages.dev';
const random=()=>randomBytes(32).toString('base64url');
afterEach(()=>vi.unstubAllGlobals());
function fixture() {
  const sql=new DatabaseSync(':memory:');
  for(const name of ['0001_accounts','0002_account_links','0003_account_ai_credentials','0004_account_ai_budget']) {
    sql.exec(readFileSync(new URL('../workers/migrations/'+name+'.sql',import.meta.url),'utf8'));
  }
  const DB={prepare(query){
    const stmt=sql.prepare(query);
    return {bind(...args){return {
      run:()=>({meta:stmt.run(...args)}),first:()=>stmt.get(...args)??null,all:()=>({results:stmt.all(...args)})
    }}};
  }};
  const env={DB,GOOGLE_CLIENT_ID:'fake.apps.googleusercontent.com',
    CODEPATH_GITHUB_CLIENT_ID:'example',CODEPATH_GITHUB_CLIENT_SECRET:random(),
    CODEPATH_DISCORD_CLIENT_ID:'example',CODEPATH_DISCORD_CLIENT_SECRET:random()};
  const routed=channel({stable:{fetch:()=>new Response('stable',{status:404})},latest:worker});
  const call=(path,cookie='',body,headers={})=>routed.fetch(new Request(origin+'/api/accounts/'+path,{
    headers:{Cookie:cookie,...(body?{Origin:origin,'Content-Type':'application/json'}:{}),...headers},
    method:body?'POST':'GET',body:body?JSON.stringify(body):undefined
  }),env);
  const verifier=random(),proof=createHash('sha256').update(verifier).digest('base64url');
  return {call,proof,verifier,sql};
}
it.each(['github','discord'])('issues one app session for a browser %s approval without a website beta cookie',async provider=>{
  const {call,proof,verifier,sql}=fixture();
  const start=await call('android/'+provider+'?challenge='+proof);
  expect(start.status).toBe(302);
  const target=new URL(start.headers.get('location'));
  expect(target.searchParams.get('code_challenge_method')).toBe('S256');
  const cookie=start.headers.get('set-cookie').split(';')[0];
  const path=provider+'/callback?code=demo&state='+target.searchParams.get('state');
  vi.stubGlobal('fetch',vi.fn(async url=>String(url).includes('token')
    ? Response.json({access_token:random(),token_type:'Bearer'})
    : Response.json({id:provider==='github'?123:'123456789123456789'})));
  expect((await call(path)).status).toBe(403);
  const callback=await call(path,cookie);
  expect(callback.headers.get('set-cookie')).not.toContain('cp_session');
  const code=(await callback.text()).match(/auth\/finish\?code=([a-zA-Z0-9_-]{43})/)?.[1];
  expect(code).toBeTruthy();
  expect(sql.prepare('SELECT COUNT(*) n FROM account_sessions').get().n).toBe(0);
  const exchange=v=>call('android/exchange','',{code,verifier:v});
  expect((await exchange(random())).status).toBe(403);
  const response=await exchange(verifier);
  expect(response.status).toBe(200);
  const signedIn = (await response.json()).user;
  expect(signedIn.provider).toBe(provider);
  const session = response.headers.getSetCookie().find(c=>c.startsWith('cp_session=')).split(';')[0];
  for (const suffix of ['', '; __Host-cp-build=expired']) {
    const me = await call('me',session+suffix);
    expect(me.status).toBe(200);
    expect((await me.json()).user.id).toBe(signedIn.id);
  }
  expect(response.headers.get('set-cookie')).toContain('cp_session=');
  expect(response.headers.get('set-cookie')).toContain('cp_execution=');
  expect((await exchange(verifier)).status).toBe(403);
  expect(sql.prepare('SELECT COUNT(*) n FROM account_sessions').get().n).toBe(1);
});
it('binds the Google button to a fresh nonce and rejects missing credentials',async()=>{
  const {call,proof}=fixture();
  expect((await call('android/google?challenge=bad')).status).toBe(400);
  const page=await call('android/google?challenge='+proof);
  const html=await page.text();
  expect(html).toContain('google.accounts.id.renderButton');
  const csrf=html.match(/'X-CodePath-Csrf':'([^']+)'/)[1];
  expect((await call('android/google',page.headers.get('set-cookie').split(';')[0],
    {credential:'invalid'},{'X-CodePath-Csrf':csrf})).status).toBe(401);
});

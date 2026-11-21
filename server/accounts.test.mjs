import { afterEach, describe, expect, it } from 'vitest';
import { createServer } from 'node:http';
import { generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Accounts } from './accounts.mjs';
import {AccountSessionResolver} from './account-session.mjs';
import {ExecutionQueue} from './execution-queue.mjs';
import {createTutorServer} from './app.mjs';
import {executionLanguages} from '../src/content/execution-contract.mjs';
import {validatedAvatar} from './avatar.mjs';
import { googleIdentityVerifier } from './google-identity.mjs';
import { accountProgress, mergeAccountProgress, mergeAccountProgressWithLocal } from '../src/accounts/progress.js';

const clientId='123456789-test.apps.googleusercontent.com';
const empty=()=>({version:1,completed:{},attempts:[],lessonLearning:{},lessonPractice:{}});
const cleanup=[];
afterEach(async()=>{for(const dispose of cleanup.splice(0).reverse())await dispose();});
async function fixture({adminSubjects=[],ownerEmail='',claims={},now=()=>Date.now(),sender=null,github=null,githubFetch}={}) {
  const directory=mkdtempSync(path.join(tmpdir(),'codepath-accounts-test-'));
  cleanup.push(()=>rmSync(directory,{recursive:true,force:true}));
  let accounts;
  const server=createServer((req,res)=>void accounts.handle(req,res));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+server.address().port;
  const options={clientId,databaseFile:path.join(directory,'accounts.sqlite'),origins:[origin],adminSubjects,ownerEmail,now,sender,github,githubFetch,verifyIdentity:async(value,nonce)=>{
    if(!['alice','bob','owner'].includes(value)||nonce.length<32)throw new Error();
    return {subject:value,...claims[value]};
  }};
  accounts=new Accounts(options);
  cleanup.push(async()=>{await new Promise(resolve=>server.close(resolve));accounts.close();});
  const call=async(route,body,session={},extra={})=>{
    const response=await fetch(origin+'/api/accounts/'+route,{method:body===undefined?'GET':'POST',headers:{Origin:origin,...(body===undefined?{}:{'Content-Type':'application/json'}),...(session.cookie?{Cookie:session.cookie}:{}),...(session.csrf?{'X-Codepath-Csrf':session.csrf}:{}),...(session.id?{'X-Codepath-Account-Id':session.id}:{}),...extra},body:body===undefined?undefined:JSON.stringify(body)});
    return {status:response.status,data:await response.json(),cookies:response.headers.getSetCookie()};
  };
  const login=async(subject)=>{
    const challenge=await call('challenge',{});
    const signed=await call('google',{credential:subject,admin:true},{csrf:challenge.data.csrf,cookie:challenge.cookies[0].split(';')[0]});
    expect(signed.status).toBe(200);
    return {csrf:signed.data.csrf,id:signed.data.user.id,cookie:signed.cookies.find(value=>value.startsWith('cp_session=')).split(';')[0],executionCookie:signed.cookies.find(value=>value.startsWith('cp_execution=')).split(';')[0],user:signed.data.user};
  };
  return {call,login,origin,reopen:()=>{accounts.close();accounts=new Accounts(options);}};
}
it('adds execution transport to an existing account session without extending expiry or replacing the old cookie',async()=>{
 let now=Date.now();const api=await fixture({now:()=>now}),alice=await api.login('alice');now+=60000;
 const me=await api.call('me',undefined,alice);expect(me.data.user.id).toBe(alice.id);
 const execution=me.cookies.find(value=>value.startsWith('cp_execution='));
 expect(execution).toContain('Path=/api/tutor');expect(execution).toContain('HttpOnly');expect(execution).toContain('SameSite=Lax');expect(execution).toContain('Max-Age=604740');
 expect(execution.split(';')[0].split('=')[1]).toBe(alice.cookie.split('=')[1]);
 expect((await api.call('session',undefined,alice)).data).toEqual({user:{id:alice.id}});
 const logout=await api.call('logout',{},alice);expect(logout.cookies.filter(value=>value.includes('Max-Age=0'))).toHaveLength(2);
 expect((await api.call('session',undefined,alice)).data).toEqual({user:null});
});
it('binds executions to the authoritative account service and rejects other users and revoked sessions',async()=>{
 const api=await fixture(),alice=await api.login('alice'),bob=await api.login('bob');
 const resolver=new AccountSessionResolver({endpoint:api.origin,origin:api.origin});
 const queue=new ExecutionQueue({adapter:{catalog:async()=>executionLanguages.map(x=>({...x,available:true})),run:async()=>({status:'success',stdout:'2\n',stderr:'',exitCode:0})}});cleanup.push(()=>queue.close());
 const app=createTutorServer({origin:api.origin,execution:queue,accountSessions:resolver});await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));cleanup.push(async()=>{app.closeAllConnections();await new Promise(resolve=>app.close(resolve));});
 // The queue facade supplies the catalog in the same shape as the private worker.
 queue.catalog=()=>queue.adapter.catalog();
 const base='http://127.0.0.1:'+app.address().port,catalog=await(await fetch(base+'/api/tutor/executions')).json();
 const headers={Origin:api.origin,'Content-Type':'application/json','X-CodePath-Session':catalog.session,Cookie:alice.executionCookie,'X-Execution-Owner':bob.id};
 const response=await fetch(base+'/api/tutor/executions',{method:'POST',headers,body:JSON.stringify({language:'python',entry:'main.py',files:{'main.py':'print(2)'},stdin:''})});expect(response.status).toBe(202);const job=await response.json();
 expect(queue.jobs.get(job.id).owner).toBe(alice.id);
 let debugOwner;queue.debugCreate=async owner=>{debugOwner=owner;return {id:'00000000-0000-4000-8000-000000000001',state:'queued'};};
 expect((await fetch(base+'/api/tutor/debuggers',{method:'POST',headers,body:'{}'})).status).toBe(202);expect(debugOwner).toBe(alice.id);
 const path=base+'/api/tutor/executions/'+job.id;
 expect((await fetch(path,{headers:{...headers,Cookie:bob.executionCookie,'X-Execution-Receipt':job.receipt}})).status).toBe(404);
 await api.call('logout',{},alice);
 expect((await fetch(path,{headers:{...headers,'X-Execution-Receipt':job.receipt}})).status).toBe(401);
 expect((await fetch(base+'/api/tutor/debuggers',{method:'POST',headers,body:'{}'})).status).toBe(401);
});
describe('Google identity signature and claims',()=>{
  it('syncs project source through the existing account session and rejects stale or foreign writes',async()=>{
    const api=await fixture(),alice=await api.login('alice'),bob=await api.login('bob');
    const project={id:'one',name:'Synthetic',language:'javascript',entry:'main.js',files:{'main.js':'console.log(2)'},folders:[],stdin:''};
    const library={version:1,revision:1,projects:[project]};
    const saved=await api.call('projects',{action:'write',baseRevision:0,library},alice);
    expect(saved.status).toBe(200);expect(saved.data.revision).toBe(1);
    expect((await api.call('projects',{action:'read'},bob)).data.library.projects).toEqual([]);
    expect((await api.call('projects',{action:'read'}, {...alice,id:bob.id})).status).toBe(401);
    const stale=await api.call('projects',{action:'write',baseRevision:0,library:{...library,projects:[]}},alice);
    expect(stale.data.conflict).toBe(true);expect(stale.data.library.projects[0].files['main.js']).toBe('console.log(2)');
    api.reopen();expect((await api.call('projects',{action:'read'},alice)).data.library.projects).toEqual([project]);
    expect((await api.call('logout',{},alice)).status).toBe(200);
    expect((await api.call('projects',{action:'read'},alice)).status).toBe(401);
  });
  it('verifies Google RSA signature, audience, nonce, issuer, expiry and verified identity',async()=>{
    const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
    const key={...publicKey.export({format:'jwk'}),kid:'test-key',alg:'RS256',use:'sig'};
    const nonce='a'.repeat(43),now=Date.parse('2026-10-24T12:00:00Z'),seconds=now/1000;
    let requests=0;
    const verify=googleIdentityVerifier({clientId,now:()=>now,fetchImpl:async(url)=>{expect(url).toBe('https://www.googleapis.com/oauth2/v3/certs');requests++;return new Response(JSON.stringify({keys:[key]}),{headers:{'cache-control':'max-age=300'}});}});
    const credential=(changes={},headerChanges={})=>{
      const header=Buffer.from(JSON.stringify({alg:'RS256',kid:'test-key',...headerChanges})).toString('base64url');
      const body=Buffer.from(JSON.stringify({iss:'https://accounts.google.com',aud:clientId,sub:'alice',email_verified:true,iat:seconds,exp:seconds+3600,nonce,...changes})).toString('base64url');
      const data=header+'.'+body;
      return data+'.'+sign('RSA-SHA256',Buffer.from(data),privateKey).toString('base64url');
    };
    await expect(verify(credential(),nonce)).resolves.toEqual({subject:'alice'});
    await expect(verify(credential({email:'owner@gmail.com'}),nonce)).resolves.toMatchObject({email:'owner@gmail.com',authoritativeEmail:true});
    await expect(verify(credential({email:'owner@example.com'}),nonce)).resolves.toMatchObject({authoritativeEmail:false});
    for(const changes of [{aud:'another-client'},{nonce:'wrong'},{exp:seconds-1},{iat:seconds+120},{iss:'https://evil.example'},{email_verified:false},{sub:''},{azp:'another-client'}])await expect(verify(credential(changes),nonce)).rejects.toThrow();
    await expect(verify(credential({}, {alg:'none'}),nonce)).rejects.toThrow();
    const valid=credential();
    await expect(verify(valid.slice(0,valid.lastIndexOf('.')+1)+'AAAA',nonce)).rejects.toThrow();
    expect(requests).toBe(1);
  });
});
describe('account HTTP boundaries',()=>{
  it('grants owner access only to the configured verified mailbox or authoritative Google identity',async()=>{
    let delivered;
    const app=await fixture({ownerEmail:'owner@gmail.com',claims:{owner:{email:'owner@gmail.com',authoritativeEmail:true},bob:{email:'owner@gmail.com',authoritativeEmail:false}},sender:{async sendCode(value){delivered=value;}}});
    const googleOwner=await app.login('owner'),bob=await app.login('bob');
    expect(googleOwner.user.admin).toBe(true);expect(bob.user.admin).toBe(false);
    const challenge=await app.call('email/start',{email:'owner@gmail.com'});
    const result=await app.call('email/verify',{code:delivered.code},{csrf:challenge.data.csrf,cookie:challenge.cookies[0].split(';')[0]});
    expect(result.data.user.admin).toBe(true);expect(result.data.user.id).not.toBe(googleOwner.id);
    app.reopen();expect((await app.call('me',undefined,googleOwner)).data.user.admin).toBe(true);
  });
  it('stores only the authenticated avatar and restricts account details to owners',async()=>{
    const app=await fixture({adminSubjects:['owner']}),owner=await app.login('owner'),bob=await app.login('bob');
    const avatar='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII=';
    for(const value of ['https://example.com/photo.png','data:image/svg+xml;base64,PHN2Zz4=','data:image/png;base64,AAAAAAAAAAAAAAAA',avatar+'A','x'.repeat(70001)])expect(()=>validatedAvatar(value)).toThrow();
    expect((await app.call('avatar',{avatar,userId:owner.id},bob)).status).toBe(200);
    expect((await app.call('me',undefined,owner)).data.user.avatar).toBeNull();
    app.reopen();expect((await app.call('me',undefined,bob)).data.user.avatar).toBe(avatar);
    await app.call('username',{username:'Student'},bob);
    await app.call('progress',{action:'merge',progress:empty(),baseStateRevision:0,state:{settings:{theme:'dark',fontSize:18,wordWrap:true,forecastGoals:{private:'secret'},demoAccount:true},selectedCourseId:'python'}},bob);
    expect((await app.call('admin/user',{id:bob.id},bob)).status).toBe(403);
    const detail=await app.call('admin/user',{id:bob.id},owner);
    expect(detail.data).toMatchObject({user:{username:'Student',avatar},settings:{theme:'dark',fontSize:18},courseId:'python'});
    for(const key of ['forecastGoals','demoAccount','google_subject','csrf','digest'])expect(JSON.stringify(detail.data)).not.toContain(key);
    await app.call('logout',{},bob);
    expect((await app.call('admin/users',{search:'Student'},owner)).data.users[0]).toMatchObject({username:'Student',activeName:false});
  });
  it('releases usernames on logout while preserving account identity and cloud data',async()=>{
    const app=await fixture(),alice=await app.login('alice'),bob=await app.login('bob');
    await app.call('username',{username:'FreeName'},alice);
    await app.call('progress',{action:'merge',progress:{...empty(),completed:{one:'2026-10-24T12:00:00Z'}}},alice);
    await app.call('logout',{},alice);
    expect((await app.call('username',{username:'FreeName'},bob)).status).toBe(200);
    const returned=await app.login('alice');expect(returned.id).toBe(alice.id);expect(returned.user.username).toBeNull();
    expect((await app.call('progress',{action:'read'},returned)).data.progress.completed.one).toBeTruthy();
  });
  it('restores portable settings and rejects stale settings overwrites and auth fields',async()=>{
    const app=await fixture(),alice=await app.login('alice');
    const state={settings:{theme:'light',interfaceLanguage:'en',fontSize:20,wordWrap:false,demoAccount:true,cloudSyncAccountId:'another-user'},learningPreferences:{version:1,interests:[],dailyGoal:null,onboarding:null}};
    const saved=await app.call('progress',{action:'merge',progress:empty(),state,baseStateRevision:0},alice);
    expect(saved.status).toBe(200);expect(saved.data.state.settings).toMatchObject({theme:'light',fontSize:20});
    expect(saved.data.state.settings.cloudSyncAccountId).toBeUndefined();expect(saved.data.state.settings.demoAccount).toBeUndefined();
    const conflict=await app.call('progress',{action:'merge',progress:empty(),state:{...state,settings:{...state.settings,theme:'dark'}},baseStateRevision:0},alice);
    expect(conflict.data.conflict).toBe(true);expect(conflict.data.state.settings.theme).toBe('light');
    expect((await app.call('progress',{action:'read'},alice)).data.state.settings.interfaceLanguage).toBe('en');
  });
  it('uses the same session/username boundaries for email sign-in and blocks email role escalation',async()=>{
    let delivered;
    const app=await fixture({sender:{async sendCode(value){delivered=value;}}});
    const challenge=await app.call('email/start',{email:'student@example.com'});
    expect(challenge.status).toBe(200);expect(challenge.data.code).toBeUndefined();
    const signed=await app.call('email/verify',{code:delivered.code,admin:true},{csrf:challenge.data.csrf,cookie:challenge.cookies[0].split(';')[0]});
    expect(signed.status).toBe(200);expect(signed.data.user).toMatchObject({username:null,provider:'email',admin:false});
    const session={id:signed.data.user.id,csrf:signed.data.csrf,cookie:signed.cookies.find(value=>value.startsWith('cp_session=')).split(';')[0]};
    expect((await app.call('username',{username:'EmailStudent'},session)).status).toBe(200);
    expect((await app.call('admin/users',{search:''},session)).status).toBe(403);
    expect((await app.call('email/verify',{code:delivered.code},{csrf:challenge.data.csrf,cookie:challenge.cookies[0].split(';')[0]})).status).toBe(401);
  });
  it('allows slow sign-in for fifteen minutes, then rejects the expired challenge',async()=>{
    let at=Date.parse('2026-10-24T12:00:00Z');
    const app=await fixture({now:()=>at});
    const challenge=await app.call('challenge',{});
    expect(challenge.cookies[0]).toContain('Max-Age=900');
    at+=6*60000;
    expect((await app.call('google',{credential:'alice'},{csrf:challenge.data.csrf,cookie:challenge.cookies[0].split(';')[0]})).status).toBe(200);
    const expired=await app.call('challenge',{});
    at+=15*60000+1;
    expect((await app.call('google',{credential:'bob'},{csrf:expired.data.csrf,cookie:expired.cookies[0].split(';')[0]})).status).toBe(403);
  });
  it('requires same-origin challenge/CSRF, consumes challenges and never trusts a claimed role',async()=>{
    const app=await fixture();
    expect((await app.call('challenge',{}, {},{Origin:'https://evil.example'})).status).toBe(403);
    const challenge=await app.call('challenge',{});
    const loginCookie=challenge.cookies[0].split(';')[0];
    expect((await app.call('google',{credential:'alice'},{cookie:loginCookie,csrf:'wrong'})).status).toBe(403);
    const signed=await app.call('google',{credential:'alice',admin:true},{cookie:loginCookie,csrf:challenge.data.csrf});
    expect(signed.status).toBe(200);expect(signed.data.user.admin).toBe(false);
    expect(signed.cookies[0]).toContain('HttpOnly');expect(signed.cookies[0]).toContain('SameSite=Lax');
    expect((await app.call('google',{credential:'alice'},{cookie:loginCookie,csrf:challenge.data.csrf})).status).toBe(403);
    expect((await app.call('me',undefined,{}, {'Sec-Fetch-Site':'cross-site'})).status).toBe(403);
  });
  it('enforces case-insensitive username uniqueness and persistent authenticated sessions',async()=>{
    const app=await fixture(),alice=await app.login('alice'),bob=await app.login('bob');
    expect((await app.call('username',{username:'My_Name'},alice)).status).toBe(200);
    expect((await app.call('username',{username:'my_name'},bob)).status).toBe(409);
    expect((await app.call('username',{username:'@bad'},bob)).status).toBe(400);
    app.reopen();
    expect((await app.call('me',undefined,alice)).data.user.username).toBe('My_Name');
    expect((await app.call('username',{username:'stolen'},{...alice,csrf:bob.csrf})).status).toBe(401);
    expect((await app.call('username',{username:'stolen'},{...alice,id:bob.id})).status).toBe(401);
  });
  it('keeps progress per account, strips code/settings, and revokes sessions on logout',async()=>{
    const app=await fixture(),alice=await app.login('alice'),bob=await app.login('bob');
    const progress={...empty(),completed:{python1:'2026-10-24T12:00:00Z'},code:'private draft',settings:{demoAccount:true}};
    const merged=await app.call('progress',{action:'merge',progress,userId:bob.id},alice);
    expect(merged.status).toBe(200);expect(merged.data.progress.code).toBeUndefined();expect(merged.data.progress.settings).toBeUndefined();
    expect((await app.call('progress',{action:'read'},bob)).data.progress.completed).toEqual({});
    expect((await app.call('logout',{},alice)).status).toBe(200);
    expect((await app.call('progress',{action:'merge',progress},alice)).status).toBe(401);
    expect((await app.call('me',undefined,alice)).data.user).toBeNull();
  });
  it('permits the admin summary only to explicitly configured verified Google subjects',async()=>{
    const app=await fixture({adminSubjects:['owner']}),owner=await app.login('owner'),bob=await app.login('bob');
    await app.call('username',{username:'Student'},bob);
    await app.call('activity',{page:'learn'},bob);
    expect((await app.call('admin/users',{search:''},bob)).status).toBe(403);
    const result=await app.call('admin/users',{search:'Stud'},owner);
    expect(result.status).toBe(200);expect(result.data.users).toHaveLength(1);
    expect(result.data.users[0]).toMatchObject({username:'Student',activity:'learn',completed:0});
    expect(result.data.users[0].google_subject).toBeUndefined();expect(result.data.users[0].data).toBeUndefined();
  });
  it('rejects public HTTP and mixed secure/insecure deployments',()=>{
    for(const origins of [['http://example.com'],['https://example.com','http://localhost:5173']])expect(()=>new Accounts({clientId,databaseFile:':memory:',origins})).toThrow();
  });
});
it('merges learning evidence without losing completions, hints or an older device’s results',()=>{
  const a={...empty(),completed:{one:'2026-10-23T12:00:00Z'},lessonPractice:{one:{schemaVersion:1,versions:{'1':{version:1,currentExerciseId:'two',exercises:{one:{passedAt:'2026-10-23T12:00:00Z',help:{hintLevel:2}}}}}}}};
  const b={...empty(),completed:{two:'2026-10-24T12:00:00Z'},lessonPractice:{one:{schemaVersion:1,versions:{'1':{version:1,currentExerciseId:'one',exercises:{one:{help:{hintLevel:0}}}}}}}};
  const merged=mergeAccountProgress(a,b);
  expect(Object.keys(merged.completed)).toEqual(['one','two']);
  expect(merged.lessonPractice.one.versions['1'].exercises.one).toMatchObject({passedAt:'2026-10-23T12:00:00.000Z',help:{hintLevel:2}});
  expect(mergeAccountProgress(merged,merged)).toEqual(merged);
});
it('preserves full local history and assistance even when the cloud window is bounded',()=>{
  const attempts=Array.from({length:2005},(_,index)=>({lessonId:'one',at:new Date(Date.parse('2026-10-01T00:00:00Z')+index*1000).toISOString(),passed:false,failedTests:['wrong'],failedCriteria:['output'],assistance:{hintLevel:2}}));
  const profile={version:1,completed:{},attempts,settings:{theme:'dark',fontSize:14,wordWrap:true,demoUsername:'existing'},aiConsent:{enabled:false,at:'2026-10-01T00:00:00Z'}};
  const remote=accountProgress({...profile,attempts:attempts.slice(-2000)});
  const merged=mergeAccountProgressWithLocal(profile,remote);
  expect(merged.attempts).toHaveLength(2005);expect(merged.attempts[0].assistance.hintLevel).toBe(2);
  expect(merged.attempts.at(-1).failedCriteria).toEqual(['output']);expect(merged.settings).toBe(profile.settings);expect(merged.aiConsent).toBe(profile.aiConsent);
});

it('creates a scoped GitHub account only after a matching, one-use OAuth callback',async()=>{
  const calls=[];
  const syntheticToken=randomBytes(24).toString('hex');
  const api=await fixture({adminSubjects:['github:123'],github:{clientId:'fixture-client',clientSecret:randomBytes(24).toString('hex')},githubFetch:async(url,options)=>{
    calls.push({url,options});
    return url.endsWith('/user')?Response.json({id:123,login:'fixture'}):Response.json({access_token:syntheticToken,token_type:'bearer'});
  }});
  const start=await api.call('github/start',{});
  expect(start.status).toBe(200);
  const redirect=new URL(start.data.url);
  expect(redirect.searchParams.get('code_challenge_method')).toBe('S256');
  expect(redirect.searchParams.get('code_challenge')).toHaveLength(43);
  const cookie=start.cookies[0].split(';')[0],state=redirect.searchParams.get('state');
  const callback=(value)=>fetch(api.origin+'/api/accounts/github/callback?code=fixture-code&state='+value,{redirect:'manual',headers:{Cookie:cookie,'Sec-Fetch-Site':'cross-site'}});
  const wrong=await callback('a'.repeat(43));
  expect(wrong.headers.get('location')).toContain('signin=github-error');
  expect(calls).toHaveLength(0);
  const signed=await callback(state);
  expect(signed.status).toBe(303);
  const session=signed.headers.getSetCookie().find(value=>value.startsWith('cp_session=')).split(';')[0];
  const result=await api.call('me',undefined,{cookie:session});
  expect(result.data.user).toMatchObject({provider:'github',admin:false,username:null});
  expect(calls[0].options.body.get('code_verifier')).toHaveLength(43);
  expect((await callback(state)).headers.get('location')).toContain('signin=github-error');
  expect(calls).toHaveLength(2);
});

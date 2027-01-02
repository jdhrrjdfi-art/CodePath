import {expect,it} from 'vitest';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import worker from './pages-entry.mjs';

const origin='https://codepath.fixture.test';
const now=Date.now(), at=new Date(now).toISOString();
const token='a'.repeat(43), csrf='b'.repeat(43);
const progress=(lessonId,passed=true)=>({version:1,completed:passed?{[lessonId]:at}:{},
 attempts:[{lessonId,at,passed,failedTests:passed?[]:['stdout']}]});

function fixture({existing=false,barrier=false,rejectWrites=false}={}){
 const sqlite=new DatabaseSync(':memory:');
 sqlite.exec(readFileSync(new URL('./migrations/0001_accounts.sql',import.meta.url),'utf8'));
 sqlite.prepare('INSERT INTO account_users(id,google_subject,username,created_at,last_seen) VALUES(?,?,?,?,?)').run('one','email:test-fixture','Fixture',now,now);
 sqlite.prepare('INSERT INTO account_sessions VALUES(?,?,?,?)').run(createHash('sha256').update(token).digest('base64url'),'one',csrf,now+600000);
 if(existing)sqlite.prepare('INSERT INTO account_progress VALUES(?,?,?,?)').run('one',JSON.stringify(progress('older')),1,now);
 let release;
 const gate=new Promise(resolve=>{release=resolve});
 const readRevisions=[];
 let writeAttempts=0;
 const DB={prepare(query){let values=[];return {
  bind(...args){values=args;return this},
  async run(){return sqlite.prepare(query).run(...values)},
  async first(){
   if(/^(?:INSERT INTO|UPDATE) account_progress\b/u.test(query)){
    writeAttempts++;
    if(rejectWrites)return null;
   }
   const row=sqlite.prepare(query).get(...values)??null;
   if(barrier&&query.startsWith('SELECT * FROM account_progress')&&readRevisions.length<2){
    readRevisions.push(row?.revision??0);
    if(readRevisions.length===2)release();
    await gate;
   }
   return row;
  }
 }}};
 const send=input=>worker.fetch(new Request(origin+'/api/accounts/progress',{
  method:'POST',headers:{'Content-Type':'application/json',Origin:origin,Cookie:'cp_session='+token,'X-CodePath-CSRF':csrf,'X-CodePath-Account-Id':'one'},
  body:JSON.stringify(input),
 }),{DB});
 return {sqlite,send,readRevisions,attempts:()=>writeAttempts};
}

it.each([false,true])('merges simultaneous account progress when both writers observe the same revision (existing=%s)',async existing=>{
 const {sqlite,send,readRevisions}=fixture({existing,barrier:true});
 try{
  const initial=existing?1:0;
  const replies=await Promise.all([
   send({action:'merge',progress:progress('first-tab')}),
   send({action:'merge',progress:progress('second-tab',false)}),
  ]);
  expect(readRevisions).toEqual([initial,initial]);
  expect(replies.map(r=>r.status)).toEqual([200,200]);
  const results=await Promise.all(replies.map(r=>r.json()));
  const final=await (await send({action:'read'})).json();
  expect(final.progress.attempts.map(a=>a.lessonId).sort()).toEqual(existing?['first-tab','older','second-tab']:['first-tab','second-tab']);
  expect(Object.keys(final.progress.completed).sort()).toEqual(existing?['first-tab','older']:['first-tab']);
  expect(final.revision).toBe(initial+2);
  expect(results.map(r=>r.revision).sort()).toEqual([initial+1,initial+2]);
 }finally{sqlite.close();}
});

it('reports bounded conflicts without applying settings if no progress write can win',async()=>{
 const {sqlite,send,attempts}=fixture({existing:true,rejectWrites:true});
 try{
  const reply=await send({action:'merge',progress:progress('pending'),baseStateRevision:0,
   state:{settings:{theme:'light',fontSize:18,wordWrap:true}}});
  expect(reply.status).toBe(409);
  expect(attempts()).toBeGreaterThan(1);
  expect(attempts()).toBeLessThanOrEqual(8);
  expect(sqlite.prepare('SELECT COUNT(*) AS n FROM account_preferences').get().n).toBe(0);
  const final=await (await send({action:'read'})).json();
  expect(final.revision).toBe(1);
  expect(final.progress.attempts.map(a=>a.lessonId)).toEqual(['older']);
 }finally{sqlite.close();}
});

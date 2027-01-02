import {expect,it} from 'vitest';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {mergeProjectLibraries} from '../src/content/project-sync.mjs';
import worker from './pages-entry.mjs';

const origin='https://project-fixture.test';
const now=Date.now(), token='a'.repeat(43), csrf='b'.repeat(43);
const project=(id,value)=>({id,name:id,entry:'main.py',files:{'main.py':'print('+value+')'},folders:[],stdin:''});
const library=(revision,projects=[])=>({version:1,revision,projects});

function fixture(){
 const sqlite=new DatabaseSync(':memory:');
 sqlite.exec(readFileSync(new URL('./migrations/0001_accounts.sql',import.meta.url),'utf8'));
 sqlite.prepare('INSERT INTO account_users(id,google_subject,username,created_at,last_seen) VALUES(?,?,?,?,?)').run('one','email:fixture','Fixture',now,now);
 sqlite.prepare('INSERT INTO account_sessions VALUES(?,?,?,?)').run(createHash('sha256').update(token).digest('base64url'),'one',csrf,now+600000);
 let snapshots=[],release,both;
 const DB={
  prepare(query){
   let values=[];
   return {bind(...args){values=args;return this},
    async first(){
     const row=sqlite.prepare(query).get(...values)??null;
     if(both&&query.startsWith('SELECT revision,data FROM account_projects WHERE')&&snapshots.length<2){
      snapshots.push(row?.revision??0);
      if(snapshots.length===2)release();
      await both;
     }
     return row;
    },
    async all(){return {results:sqlite.prepare(query).all(...values)}},
    async run(){return execute()},
    execute,
   };
   function execute(){
    const statement=sqlite.prepare(query);
    if(/\bRETURNING\b/u.test(query)){
     const results=statement.all(...values);
     return {results,meta:{changes:results.length}};
    }
    const result=statement.run(...values);
    return {results:[],meta:{changes:result.changes}};
   }
  },
  async batch(statements){
   sqlite.exec('BEGIN IMMEDIATE');
   try{const results=statements.map(statement=>statement.execute());sqlite.exec('COMMIT');return results;}
   catch(error){sqlite.exec('ROLLBACK');throw error;}
  },
 };
 const send=input=>worker.fetch(new Request(origin+'/api/accounts/projects',{
  method:'POST',headers:{'Content-Type':'application/json',Origin:origin,Cookie:'cp_session='+token,'X-CodePath-CSRF':csrf,'X-CodePath-Account-Id':'one'},
  body:JSON.stringify(input),
 }),{DB});
 return {send,sqlite,snapshots,startRace:()=>{both=new Promise(resolve=>{release=resolve});}};
}

it.each([false,true])('returns an ordinary conflict for a simultaneous cloud project write (existing=%s)',async existing=>{
 const {sqlite,send,startRace,snapshots}=fixture();
 try{
  const initial=existing?1:0, original=existing?[project('shared-existing',0)]:[];
  if(existing)expect((await send({action:'write',baseRevision:0,library:library(0,original)})).status).toBe(200);
  const base=library(initial,original);
  const files=[library(initial,[...original,project('first-tab',1)]),library(initial,[...original,project('second-tab',2)])];
  startRace();
  const replies=await Promise.all(files.map(value=>send({action:'write',baseRevision:initial,library:value})));
  expect(snapshots).toEqual([initial,initial]);
  expect(replies.map(reply=>reply.status)).toEqual([200,200]);
  const payloads=await Promise.all(replies.map(reply=>reply.json()));
  expect(payloads.filter(reply=>reply.conflict)).toHaveLength(1);
  const loser=payloads.findIndex(reply=>reply.conflict), winner=payloads[1-loser];
  expect(payloads[loser]).toEqual({...winner,conflict:true});
  expect(winner.revision).toBe(initial+1);
  expect(winner.library.projects).toEqual(files[1-loser].projects);
  expect(winner.history.map(row=>row.revision)).toEqual(existing?[2,1]:[1]);
  const merged=mergeProjectLibraries(base,files[loser],winner.library,()=>{throw Error('Disjoint edits must not need a conflict copy');});
  const saved=await (await send({action:'write',baseRevision:winner.revision,library:merged.library})).json();
  expect(saved.revision).toBe(initial+2);
  expect(saved.library.projects.map(p=>p.id).sort()).toEqual(existing?['first-tab','second-tab','shared-existing']:['first-tab','second-tab']);
  const historical=await (await send({action:'read',revision:winner.revision})).json();
  expect(historical.library).toEqual(winner.library);
  const current=await (await send({action:'read'})).json();
  expect(current.library).toEqual(saved.library);
  expect(current.history.map(row=>row.revision)).toEqual(existing?[3,2,1]:[2,1]);
 }finally{sqlite.close();}
});

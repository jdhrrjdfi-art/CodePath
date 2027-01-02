import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {describe,it,expect} from 'vitest';
import {budgetStatus,modelCost,reserveBudget,settleBudget} from './ai-budget.mjs';

function database(){
  const sqlite=new DatabaseSync(':memory:');
  sqlite.exec('CREATE TABLE account_users(id TEXT PRIMARY KEY)');
  sqlite.exec(readFileSync(new URL('./migrations/0004_account_ai_budget.sql',import.meta.url),'utf8'));
  return {sqlite,db:{prepare:sql=>({bind:(...values)=>({first:async()=>sqlite.prepare(sql).get(...values),run:async()=>sqlite.prepare(sql).run(...values)})})}};
}

describe('CodePath model budget',()=>{
  it('uses measured input and output prices, one charge per job and an hourly reset',async()=>{
    const {db}=database(),now=Date.UTC(2026,10,29,12,10);
    const args={id:'job-1',subject:'ip:test',model:'@cf/qwen/qwen3.8-27b',inputTokens:104,maxOutputTokens:280,now};
    expect(modelCost(args.model,104,195)).toBe(671);
    expect((await reserveBudget(db,args)).duplicate).toBe(false);
    expect((await reserveBudget(db,args)).duplicate).toBe(true);
    await settleBudget(db,args.id,args.model,104,195);
    await settleBudget(db,args.id,args.model,10000,10000);
    expect((await budgetStatus(db,args.subject,now)).used).toBe(671);
    expect((await budgetStatus(db,args.subject,now+3600000)).used).toBe(0);
  });
  it('enforces the free budget and fivefold server entitlement without using a browser claim',async()=>{
    const {db,sqlite}=database(),now=Date.UTC(2026,10,29,12,10);
    const model='@cf/qwen/qwen3.8-27b';
    expect((await reserveBudget(db,{id:'big-free',subject:'ip:test',model,inputTokens:1000,maxOutputTokens:20000,now})).reserved).toBe(false);
    sqlite.prepare('INSERT INTO account_users(id) VALUES (?)').run('user-1');
    sqlite.prepare('INSERT INTO account_ai_entitlements(user_id,tier) VALUES (?,?)').run('user-1','pro');
    expect((await budgetStatus(db,'user:user-1',now)).limit).toBe(300000);
    expect((await reserveBudget(db,{id:'big-pro',subject:'user:user-1',model,inputTokens:1000,maxOutputTokens:20000,now})).reserved).toBe(true);
  });
  it('uses the reserved model rate and keeps prior hours in the ledger without blocking a new hour', async () => {
    const {db,sqlite}=database();
    sqlite.exec("INSERT INTO account_users(id) VALUES ('member'); INSERT INTO account_ai_entitlements(user_id,tier) VALUES ('member','pro')");
    const now=Date.UTC(2026,11,31,23,30), subject='user:member';
    const job={subject,model:'@cf/qwen/qwen3.8-27b',inputTokens:104,maxOutputTokens:195,now,rubPerUsd:200};
    await reserveBudget(db,{...job,id:'first'});
    await settleBudget(db,'first','@cf/ibm-granite/granite-4.0-h-micro',104,195);
    const status=await budgetStatus(db,subject,now);
    expect(status.used).toBe(671);
    expect(status).not.toHaveProperty('monthly');
    sqlite.prepare('INSERT INTO account_ai_usage VALUES (?,?,?,?,?,?,?)').run('prior',subject,job.model,now-3600000,999000,999000,1);
    expect((await reserveBudget(db,{...job,id:'same-hour'})).reserved).toBe(true);
    expect(sqlite.prepare('SELECT charged_units FROM account_ai_usage WHERE id=?').get('prior').charged_units).toBe(999000);
    const january=Date.UTC(2027,0,1);
    expect((await budgetStatus(db,subject,january)).used).toBe(0);
    expect((await reserveBudget(db,{...job,now:january,id:'allowed'})).reserved).toBe(true);
  });
  it('releases abandoned reservations once, without charging for a late reply',async()=>{
    const {db}=database(),now=Date.UTC(2026,11,12,10);
    const job={id:'stalled',subject:'ip:offline',model:'@cf/qwen/qwen3.8-27b',inputTokens:100,maxOutputTokens:300,now};
    const reservation=await reserveBudget(db,job);
    expect((await budgetStatus(db,job.subject,now+239999)).used).toBe(reservation.reserve);
    expect((await budgetStatus(db,job.subject,now+300000)).used).toBe(0);
    await settleBudget(db,job.id,job.model,50,200);
    expect((await budgetStatus(db,job.subject,now+300001)).used).toBe(0);
  });
  it('uses one server window across time zones, tabs, reloads and the UTC month boundary',async()=>{
    const {db,sqlite}=database();
    sqlite.prepare('INSERT INTO account_users(id) VALUES (?)').run('owner');
    sqlite.prepare('INSERT INTO account_ai_entitlements(user_id,tier) VALUES (?,?)').run('owner','pro');
    const subject='user:owner',model='@cf/qwen/qwen3.8-27b-instruct';
    const now=Date.UTC(2026,10,30,23,58);
    const job={id:'same-request',subject,model,inputTokens:100,maxOutputTokens:100,now};
    const results=await Promise.all([reserveBudget(db,job),reserveBudget(db,job)]);
    expect(results.filter(result=>result.duplicate)).toHaveLength(1);
    expect((await budgetStatus(db,subject,now)).used).toBe(results[0].reserve);
    expect((await budgetStatus(db,subject,now+2*60000)).used).toBe(0);
    expect((await budgetStatus(db,subject,now)).limit).toBe(300000);
  });
});

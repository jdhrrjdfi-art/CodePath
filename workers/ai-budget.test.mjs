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

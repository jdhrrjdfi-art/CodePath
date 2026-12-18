import {expect,it,vi,afterEach} from 'vitest';
import {ServiceRouter,compatibility,FairQueue} from './service-router.mjs';
import {executionLanguages} from '../src/content/execution-contract.mjs';
import {modelCost} from './ai-budget.mjs';

const ok={response:{text:'ok',recommendations:[]},usage:{prompt_tokens:101,completion_tokens:12}};
const input=(owner,language='javascript')=>({owner,language,intent:'curriculum-plan',args:{max_tokens:5000,
  messages:[{role:'system',content:'JSON'},{role:'user',content:JSON.stringify({language})}]}});
const signal=()=>new AbortController().signal;
afterEach(()=>vi.unstubAllGlobals());

it('uses one mocked binding call per attempted model and bills only the returned model',async()=>{
  const run=vi.fn().mockRejectedValueOnce({status:429}).mockResolvedValue(ok);
  const router=new ServiceRouter({AI:{run}});
  const result=await router.infer(input('one'),signal());
  expect(run).toHaveBeenCalledTimes(2);
  expect(run.mock.calls[0][0]).not.toBe(run.mock.calls[1][0]);
  expect(result.routed.model).toBe(run.mock.calls[1][0]);
  expect(result.routed.units).toBe(modelCost(result.routed.model,101,12));
  expect(run.mock.calls[1][1].messages[1]).toEqual(run.mock.calls[0][1].messages[1]);
});
it('does not retry a shared allocation error across Cloudflare models',async()=>{
  const run=vi.fn().mockRejectedValue({code:4006});
  const router=new ServiceRouter({AI:{run}});
  for(const owner of ['one','two'])await expect(router.infer(input(owner),signal())).rejects.toMatchObject({code:'DAILY_ALLOCATION'});
  expect(run).toHaveBeenCalledTimes(1);
});
it('uses only a configured independent provider with matching capabilities',async()=>{
  const send=vi.fn(async()=>Response.json({choices:[{message:{content:JSON.stringify(ok.response)}}],usage:ok.usage}));
  vi.stubGlobal('fetch',send);
  const router=new ServiceRouter({AI:{run:vi.fn().mockRejectedValue({code:4006})},
    CODEPATH_SERVICE_ROUTES:JSON.stringify([{provider:'openai',model:'fixture',freeOnly:true,contextWindow:32768,languages:['javascript'],rates:[100000,100000]}]),
    CODEPATH_SERVICE_OPENAI_KEY:crypto.randomUUID()});
  const result=await router.infer(input('one'),signal());
  expect(result.routed).toEqual({model:'openai:fixture',units:12});
  expect(send.mock.calls[0][0]).toBe('https://api.openai.com/v1/chat/completions');
  expect(JSON.parse(send.mock.calls[0][1].body).messages[1].content).toContain('javascript');
  await expect(router.infer(input('two','ruby'),signal())).rejects.toMatchObject({code:'DAILY_ALLOCATION'});
  expect(send).toHaveBeenCalledTimes(1);
});
it('isolates language quality evidence and limits retries on invalid JSON',async()=>{
  const run=vi.fn().mockResolvedValue({response:'invalid'});
  const router=new ServiceRouter({AI:{run}});
  expect(executionLanguages).toHaveLength(20);
  for(const {id} of executionLanguages){
    expect(compatibility(id,'curriculum-plan')).toMatchObject({id,executionVerified:false});
    await expect(router.infer(input('owner',id),signal())).rejects.toMatchObject({status:503});
  }
  expect(run).toHaveBeenCalledTimes(40);
});
it('schedules 100 concurrent synthetic learners without starvation or duplicate inference',async()=>{
  const calls=new Set();let busy=0,peak=0;
  const run=vi.fn(async(model,args)=>{
    const id=args.messages[1].content;
    expect(calls.has(id)).toBe(false);calls.add(id);
    peak=Math.max(++busy,peak);await new Promise(resolve=>setTimeout(resolve,5));busy--;return ok;
  });
  const router=new ServiceRouter({AI:{run}});
  const start=Date.now();
  const times=await Promise.all(Array.from({length:100},async(_,i)=>{
    const request=input('learner'+i);
    request.args.messages[1].content=JSON.stringify({id:i});
    await router.infer(request,signal());return Date.now()-start;
  }));
  expect(new Set(run.mock.calls.slice(0,8).map(([model])=>model)).size).toBe(6);
  expect(peak).toBe(8);expect(calls.size).toBe(100);expect(run).toHaveBeenCalledTimes(100);
  console.log('100 synthetic requests, peak='+peak+', p95='+times.sort((a,b)=>a-b)[94]+' ms');
});
it('serializes one owner and cancels a queued item without starting it',async()=>{
  const q=new FairQueue(2),order=[],pending=new AbortController();
  let release;const block=new Promise(resolve=>{release=resolve});
  const a=q.run('a',signal(),async()=>{order.push('a1');await block});
  const b=q.run('a',pending.signal,()=>order.push('a2'));
  const c=q.run('b',signal(),()=>order.push('b'));
  pending.abort();await expect(b).rejects.toMatchObject({name:'AbortError'});await c;release();await a;
  expect(order).toEqual(['a1','b']);
});

it('diagnoses failed routes without retaining provider text, credentials or learner data',async()=>{
  const secret=crypto.randomUUID();
  const router=new ServiceRouter({AI:{run:async()=>{throw Object.assign(new Error('schema unsupported '+secret),{status:400,code:3003});}}});
  await expect(router.infer(input('private-owner'),signal())).rejects.toMatchObject({status:503});
  const snapshot=router.snapshot(),serialized=JSON.stringify(snapshot);
  expect(snapshot.filter(r=>r.lastFailure)).toHaveLength(2);
  expect(snapshot.find(r=>r.lastFailure).lastFailure).toEqual({kind:'schema',status:400,code:3003});
  expect(serialized).not.toContain(secret);expect(serialized).not.toContain('private-owner');expect(serialized).not.toContain('JSON');
});

it('records consumed service quota even when returned JSON is rejected',async()=>{
  const run=vi.fn(async()=>({response:'not JSON',usage:{prompt_tokens:100,completion_tokens:40}}));
  const router=new ServiceRouter({AI:{run}});
  await expect(router.infer(input('one'),signal())).rejects.toMatchObject({status:503});
  expect(router.observed).toBe(run.mock.calls.reduce((sum,[model])=>sum+modelCost(model,100,40),0));
  expect(router.observed).toBeGreaterThan(0);
});

it('uses independent lesson validation in language quality and prefers the structured lesson route',async()=>{
  const router=new ServiceRouter({AI:{run:vi.fn(async()=>ok)}});
  const first=await router.infer(input('one'),signal());
  await router.recordOutcome({models:[first.routed.model],language:'javascript',intent:'curriculum-plan',locale:'ru',passed:false,reason:'duplicate-options'});
  expect(router.snapshot().find(r=>r.model===first.routed.model).lastValidation).toEqual({passed:false,reason:'duplicate-options'});
  const second=await router.infer(input('two'),signal());
  expect(second.routed.model).not.toBe(first.routed.model);
  expect(compatibility('javascript','curriculum-material').preferred).toBe('@cf/google/gemma-4-26b-a4b-it');
  expect(router.evidence(router.routes[0],'ruby','curriculum-plan-ru').samples).toBe(0);
});

it('tries an independent configured route before a second unavailable Cloudflare model',async()=>{
 const run=vi.fn(async()=>{throw {status:503}});
 const send=vi.fn(async()=>Response.json({choices:[{message:{content:JSON.stringify(ok.response)}}],usage:ok.usage}));
 vi.stubGlobal('fetch',send);
 const router=new ServiceRouter({AI:{run},CODEPATH_SERVICE_ROUTES:JSON.stringify([
  {provider:'openai',model:'fixture',freeOnly:true,contextWindow:32768,languages:['javascript'],rates:[100000,100000]}
 ]),CODEPATH_SERVICE_OPENAI_KEY:crypto.randomUUID()});
 expect((await router.infer(input('one'),signal())).routed.model).toBe('openai:fixture');
 expect(run).toHaveBeenCalledTimes(1);expect(send).toHaveBeenCalledTimes(1);
});

it('restores quality evidence and cooldowns after the dispatcher is recreated',async()=>{
 const records=new Map(),storage={get:async key=>records.get(key),put:async(key,value)=>records.set(key,structuredClone(value))};
 const env={AI:{run:vi.fn(async()=>ok)}},first=new ServiceRouter(env,storage);
 const selected=await first.infer(input('one'),signal());
 await first.recordOutcome({models:[selected.routed.model],language:'javascript',intent:'curriculum-plan',locale:'ru',passed:false,reason:'duplicate-options'});
 const restored=new ServiceRouter(env,storage);await restored.loadHealth();
 expect(restored.snapshot().find(route=>route.model===selected.routed.model).lastValidation).toEqual({passed:false,reason:'duplicate-options'});
 expect((await restored.infer(input('two'),signal())).routed.model).not.toBe(selected.routed.model);
 expect(JSON.stringify(records.get('service-health-v1'))).not.toContain('learner');
});

it('routes around two overloaded models and leaves both on cooldown',async()=>{
  const run=vi.fn().mockRejectedValueOnce({status:429}).mockRejectedValueOnce({status:503}).mockResolvedValue(ok);
  const router=new ServiceRouter({AI:{run}});
  const result=await router.infer(input('learner'),signal());
  const models=run.mock.calls.map(([model])=>model);
  expect(new Set(models).size).toBe(3);
  expect(result.routed.model).toBe(models[2]);
  expect(router.snapshot().filter(r=>r.cooldownUntil>Date.now())).toHaveLength(2);
});

import { afterEach, expect, it, vi } from 'vitest';
import { executionLanguages } from '../content/execution-contract.mjs';
import { executeOnServer } from './server-execution';

const input={language:'python',entry:'main.py',files:{'main.py':'print(2)'},stdin:''};
const result={status:'success',stdout:'2\n',stderr:'',exitCode:0};
const root='/api/tutor/executions';
const id='00000000-0000-4000-8000-000000000001';
const receipt='0'.repeat(72);
const catalog={session:'fixture-session',languages:executionLanguages.map(item=>({...item,available:item.id==='python'}))};

function transport(poll:()=>Response|Promise<Response>, status=202){
  const calls={submissions:0,polls:0,cancellations:0};
  const fetch=vi.fn(async(url:string,options:RequestInit={})=>{
    if(url===root&&options.method==='POST'){
      calls.submissions++;
      return Response.json({id,receipt},{status});
    }
    if(url===root)return Response.json(catalog);
    expect(url).toBe(root+'/'+id);
    const headers=new Headers(options.headers);
    expect(headers.get('X-Execution-Receipt')).toBe(receipt);
    expect(headers.get('X-CodePath-Session')).toBe(catalog.session);
    if(options.method==='DELETE'){
      calls.cancellations++;
      return Response.json({id,state:'canceled'});
    }
    calls.polls++;
    return poll();
  });
  vi.stubGlobal('fetch',fetch);
  return calls;
}
afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers();});

it('recovers the same execution after dropped and unavailable polls without resubmission',async()=>{
  vi.useFakeTimers();
  let attempts=0;
  const calls=transport(()=>{
    attempts++;
    if(attempts===1)throw new TypeError('Network error');
    if(attempts===2)return Response.json({error:'Unavailable'},{status:503});
    return Response.json({id,state:'completed',result});
  });
  const run=executeOnServer(input,new AbortController().signal);
  await Promise.all([expect(run).resolves.toEqual(result),vi.runAllTimersAsync()]);
  expect(calls).toEqual({submissions:1,polls:3,cancellations:0});
});
it('limits failed polls and cancels the original job instead of submitting again',async()=>{
  vi.useFakeTimers();
  const calls=transport(()=>Response.json({error:'Unavailable'},{status:503}));
  const run=executeOnServer(input,new AbortController().signal);
  const check=expect(run).rejects.toThrow();
  await vi.runAllTimersAsync();
  await check;
  expect(calls).toEqual({submissions:1,polls:3,cancellations:1});
});
it('ends polling immediately if the learner cancels while the network is unavailable',async()=>{
  vi.useFakeTimers();
  const controller=new AbortController();
  let attempted!:()=>void;
  const attemptedPoll=new Promise<void>(resolve=>{attempted=resolve;});
  const calls=transport(()=>{attempted();throw new TypeError('Network error');});
  const run=executeOnServer(input,controller.signal);
  const check=expect(run).rejects.toThrow();
  await attemptedPoll;
  controller.abort();
  await vi.runAllTimersAsync();
  await check;
  expect(calls).toEqual({submissions:1,polls:1,cancellations:1});
});
it('does not retry a non-transient poll or an overloaded submission',async()=>{
  const denied=transport(()=>Response.json({error:'Not available'},{status:403}));
  await expect(executeOnServer(input,new AbortController().signal)).rejects.toThrow();
  expect(denied).toEqual({submissions:1,polls:1,cancellations:1});
  const overloaded=transport(()=>Response.json({id,state:'completed',result}),429);
  await expect(executeOnServer(input,new AbortController().signal)).rejects.toThrow('Сервер выполнения занят');
  expect(overloaded).toEqual({submissions:1,polls:0,cancellations:0});
});

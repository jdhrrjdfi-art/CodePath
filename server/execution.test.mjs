import { afterEach, expect, it, vi } from 'vitest';
import { ExecutionQueue } from './execution-queue.mjs';
import { createExecutionWorker } from './execution-worker.mjs';
import { createTutorServer } from './app.mjs';
import { ExecutionProxy } from './execution-proxy.mjs';
import { containerArguments, DockerExecution } from './docker-execution.mjs';
import { executionLanguages, normalizedLanguage, validateExecution } from '../src/content/execution-contract.mjs';
import { listenForHttpTests } from './test-http.mjs';
const servers=[],queues=[];
afterEach(async()=>{for(const q of queues.splice(0))q.close();for(const s of servers.splice(0)){s.closeAllConnections();await new Promise(resolve=>s.close(resolve));}});
const input={language:'python',files:{'main.py':'print(input())'},entry:'main.py',stdin:'hello\n'};
it('rechecks the session after receiving an upload before creating an execution or debugger',async()=>{
 let calls=0;const execution={catalog:async()=>executionLanguages.map(item=>({...item,available:true})),create:vi.fn(),debugCreate:vi.fn()};
 const server=createTutorServer({execution,accountSessions:{session:async()=>++calls%2?{id:'alice'}:null}});servers.push(server);await listenForHttpTests(server);
 const base='http://127.0.0.1:'+server.address().port,catalog=await(await fetch(base+'/api/tutor/executions')).json();
 const headers={Origin:'http://127.0.0.1:5173','Content-Type':'application/json','X-CodePath-Session':catalog.session,Cookie:'cp_execution='+'a'.repeat(43)};
 for(const endpoint of ['executions','debuggers'])expect((await fetch(base+'/api/tutor/'+endpoint,{method:'POST',headers,body:JSON.stringify(input)})).status).toBe(401);
 expect(calls).toBe(4);expect(execution.create).not.toHaveBeenCalled();expect(execution.debugCreate).not.toHaveBeenCalled();
});
it('does not fall back to guest ownership when the authoritative account service fails',async()=>{
 const execution={catalog:async()=>executionLanguages.map(item=>({...item,available:true})),create:vi.fn(),debugCreate:vi.fn()};
 const server=createTutorServer({execution,accountSessions:{session:async()=>{throw new Error('Account service unavailable');}}});servers.push(server);await listenForHttpTests(server);
 const base='http://127.0.0.1:'+server.address().port,catalog=await(await fetch(base+'/api/tutor/executions')).json();
 const headers={Origin:'http://127.0.0.1:5173','Content-Type':'application/json','X-CodePath-Session':catalog.session};
 for(const endpoint of ['executions','debuggers'])expect((await fetch(base+'/api/tutor/'+endpoint,{method:'POST',headers,body:JSON.stringify(input)})).status).toBe(503);
 expect(execution.create).not.toHaveBeenCalled();expect(execution.debugCreate).not.toHaveBeenCalled();
});
const success={status:'success',stdout:'hello\n',stderr:'',exitCode:0};
it('shares precisely twenty executable language identities and normalizes aliases without substituting unknown names',()=>{
  expect(executionLanguages).toHaveLength(20);
  expect(new Set(executionLanguages.map(x=>x.id)).size).toBe(20);
  expect(normalizedLanguage('  C++  ')).toEqual({id:'cpp',title:'C++',known:true});
  expect(normalizedLanguage('  ZIG ')).toEqual({id:'zig',title:'ZIG',known:false});
  expect(normalizedLanguage('constructor').known).toBe(false);
  for(const value of [{...input,entry:'../main.py'},{...input,files:{'/etc/passwd':'x'}},{...input,image:'host'},{...input,command:'host'},{...input,language:'zig'}])expect(()=>validateExecution(value)).toThrow();
});
it('serializes execution, protects receipts and discards private source after cancellation',async()=>{
  let release;const wait=new Promise(resolve=>{release=resolve;});
  const run=vi.fn(async(_,signal)=>{await wait;signal.throwIfAborted();return success;});
  const queue=new ExecutionQueue({adapter:{run}});queues.push(queue);
  const first=queue.create('account:a',input),second=queue.create('account:b',input);
  await vi.waitFor(()=>expect(run).toHaveBeenCalledTimes(1));
  expect(queue.read('account:b',second.id,second.receipt).state).toBe('queued');
  expect(()=>queue.read('account:b',first.id,first.receipt)).toThrow('not found');
  expect(()=>queue.read('account:a',first.id,'я'.repeat(72))).toThrow('not found');
  queue.cancel('account:a',first.id,first.receipt);release();
  await vi.waitFor(()=>expect(queue.read('account:b',second.id,second.receipt).state).toBe('completed'));
  expect(queue.jobs.get(first.id).payload).toBeNull();
  expect(JSON.stringify(queue.read('account:b',second.id,second.receipt))).not.toContain('print(input())');
});
it('never starts host interpreters when isolation or an installed image is absent',async()=>{
  const spawnProcess=vi.fn(),adapter=new DockerExecution({platform:'win32',spawnProcess});
  expect((await adapter.catalog()).every(x=>!x.available)).toBe(true);
  await expect(adapter.run(input,new AbortController().signal)).rejects.toThrow('not installed');
  expect(spawnProcess).not.toHaveBeenCalled();
  const args=containerArguments({name:'cp-exec-00000000-0000-0000-0000-000000000000',directory:'/private/job',image:'sha256:test',entry:'main.py',command:'trusted'});
  for(const flag of ['--network=none','--user=65534:65534','--cap-drop=ALL','--read-only','--security-opt=no-new-privileges','--memory=512m','--pids-limit=64','--log-driver=none','--pull=never'])expect(args).toContain(flag);
  expect(args).not.toContain('--privileged');
});
it('serves real authenticated worker RPC through the existing origin-protected app endpoint',async()=>{
  const credential='placeholder'.repeat(5);
  const adapter={catalog:async()=>executionLanguages.map(x=>({...x,available:x.id==='python'})),run:vi.fn(async()=>success)};
  const worker=createExecutionWorker({credential,adapter});servers.push(worker.server);await listenForHttpTests(worker.server);
  const endpoint='http://127.0.0.1:'+worker.server.address().port;
  expect((await fetch(endpoint+'/catalog')).status).toBe(401);
  const proxy=new ExecutionProxy({endpoint,credential});
  const server=createTutorServer({execution:proxy});servers.push(server);await listenForHttpTests(server);
  const base='http://127.0.0.1:'+server.address().port;
  const catalog=await(await fetch(base+'/api/tutor/executions')).json();
  expect(catalog.languages.filter(x=>x.available).map(x=>x.id)).toEqual(['python']);
  const headers={Origin:'http://127.0.0.1:5173','Content-Type':'application/json','X-CodePath-Session':catalog.session};
  expect((await fetch(base+'/api/tutor/executions',{method:'POST',headers:{...headers,Origin:'https://other.invalid'},body:JSON.stringify(input)})).status).toBe(403);
  const response=await fetch(base+'/api/tutor/executions',{method:'POST',headers,body:JSON.stringify(input)});expect(response.status).toBe(202);
  const job=await response.json();
  await vi.waitFor(async()=>{
    const result=await(await fetch(base+'/api/tutor/executions/'+job.id,{headers:{...headers,'X-Execution-Receipt':job.receipt}})).json();
    expect(result.state).toBe('completed');expect(result.result).toEqual(success);
  });
  expect((await fetch(base+'/api/tutor/executions/'+job.id,{headers})).status).toBe(400);
  expect(adapter.run).toHaveBeenCalledOnce();
});

it('reports a full worker queue as temporary even through the execution proxy',async()=>{
  const credential='placeholder'.repeat(5);
  let finish;const paused=new Promise(resolve=>{finish=resolve;});
  const adapter={catalog:async()=>executionLanguages.map(x=>({...x,available:x.id==='python'})),run:vi.fn(async()=>{await paused;return success;})};
  const worker=createExecutionWorker({credential,adapter});servers.push(worker.server);await listenForHttpTests(worker.server);
  const endpoint='http://127.0.0.1:'+worker.server.address().port;
  const server=createTutorServer({execution:new ExecutionProxy({endpoint,credential})});servers.push(server);await listenForHttpTests(server);
  const root='http://127.0.0.1:'+server.address().port+'/api/tutor/executions';
  const catalog=await(await fetch(root)).json(),headers={Origin:'http://127.0.0.1:5173','Content-Type':'application/json','X-CodePath-Session':catalog.session};
  const create=()=>fetch(root,{method:'POST',headers,body:JSON.stringify(input)});
  try{
    expect((await create()).status).toBe(202);
    expect((await create()).status).toBe(202);
    const full=await create();
    expect(full.status).toBe(429);
    expect(await full.json()).toEqual({error:'Execution queue is full'});
    expect(adapter.run).toHaveBeenCalledTimes(1);
  }finally{finish();}
});
it('reports a dropped worker connection as temporary, without surfacing internals',async()=>{
  const fetchImpl=vi.fn(async url=>{
    if(url.endsWith('/catalog'))return Response.json(executionLanguages.map(x=>({...x,available:x.id==='python'})));
    throw new TypeError('Private worker transport diagnostic');
  });
  const proxy=new ExecutionProxy({endpoint:'http://127.0.0.1:8789',credential:'placeholder'.repeat(5),fetchImpl});
  const server=createTutorServer({execution:proxy});servers.push(server);await listenForHttpTests(server);
  const root='http://127.0.0.1:'+server.address().port+'/api/tutor/executions';
  const catalog=await(await fetch(root)).json(),headers={Origin:'http://127.0.0.1:5173','Content-Type':'application/json','X-CodePath-Session':catalog.session};
  const unavailable=await fetch(root,{method:'POST',headers,body:JSON.stringify(input)});
  expect(unavailable.status).toBe(503);
  expect(await unavailable.json()).toEqual({error:'Execution service unavailable'});
  expect(fetchImpl).toHaveBeenCalledTimes(2);
});

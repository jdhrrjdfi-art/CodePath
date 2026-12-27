import {it,expect} from 'vitest';
import {build,rolldown} from 'rolldown';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {learningRequest,tenLessonCurriculum} from '../tests/dynamic-fixtures.mjs';

it('builds a single Worker module without the native Python runtime',async()=>{
 const bundle=await rolldown({input:'workers/tutor-coordinator.mjs',platform:'browser',
  external:id=>id.startsWith('cloudflare:')||id.startsWith('node:')});
 try{
  const {output}=await bundle.generate({file:'worker.mjs',format:'esm'});
  expect(output).toHaveLength(1);
  expect(output[0].type).toBe('chunk');
  expect(output[0].moduleIds.filter(id=>/pyodide|local-lesson-check|python-lesson-check/i.test(id))).toEqual([]);
 }finally{await bundle.close();}
});

it('keeps a completed job through feedback failure, duplicate submission and recovery',async()=>{
 const directory=await mkdtemp(path.join(tmpdir(),'codepath-coordinator-')),objects=new Map(),databases=[];
 try{
  const file=path.join(directory,'worker.mjs');
  await build({input:'workers/tutor-coordinator.mjs',platform:'node',external:id=>id.startsWith('node:'),plugins:[{
   name:'synthetic-cloudflare-bindings',
   resolveId:id=>id.startsWith('cloudflare:')?'\0'+id:null,
   load(id){
    if(id==='\0cloudflare:workers')return 'export class DurableObject {constructor(ctx,env){this.ctx=ctx;this.env=env;}}';
    if(id==='\0cloudflare:node')return `export function httpServerHandler(server){
     const ready=new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
     server.once('close',()=>{server.closeAllConnections();server.close()});
     return {async fetch(request){await ready;return fetch('http://127.0.0.1:'+server.address().port+new URL(request.url).pathname,{
      method:request.method,headers:request.headers,...(!['GET','HEAD'].includes(request.method)?{body:await request.text()}:{}),
     })}};
    }`;
   },
  }],output:{file,format:'esm'}});
  const {TutorJob}=await import(pathToFileURL(file).href);
  let calls=0,feedbackUnavailable=false,cancelDuringFeedback;
  const env={CODEPATH_JOB_SECRET:randomUUID()+randomUUID(),AI:{run:async()=>{calls++;return {
   response:tenLessonCurriculum,usage:{prompt_tokens:100,completion_tokens:100}
  }}}};
  const identity=name=>({name,equals(other){return other.name===name}});
  env.TUTOR_JOBS={idFromName:identity,get(id){
   if(!objects.has(id.name)){
    const sqlite=new DatabaseSync(':memory:');databases.push(sqlite);const data=new Map();
    let alarmAt=null;
    const ctx={id,blockConcurrencyWhile:fn=>fn(),storage:{
     async get(key){return data.get(key)},async put(key,value){data.set(key,structuredClone(value))},
     async deleteAll(){data.clear()},async setAlarm(time){alarmAt=time},async getAlarm(){return alarmAt},async deleteAlarm(){alarmAt=null},
     sql:{exec(query,...values){const statement=sqlite.prepare(query);
      if(statement.columns().length)return {toArray:()=>statement.all(...values)};
      statement.run(...values);return {toArray:()=>[]};
     }},
    }};
    objects.set(id.name,{ctx,instance:new TutorJob(ctx,env)});
   }
   const target=objects.get(id.name).instance;
   return {async fetch(request){
    if(feedbackUnavailable&&new URL(request.url).pathname.includes('service-inference')&&request.method==='POST'){
     if((await request.clone().json()).feedback){
      if(cancelDuringFeedback)await cancelDuringFeedback();
      throw Error('Synthetic telemetry failure');
     }
    }
    return target.fetch(request);
   }};
  }};
  // An admission write can lose its alarm. The identical manual POST must
  // leave one real wake, not an indefinitely queued job or another inference.
  {
   const id=randomUUID(),owner=randomUUID(),stub=env.TUTOR_JOBS.get(identity(id)),{ctx,instance}=objects.get(id);
   let due=null,failNext=true;
   ctx.storage.getAlarm=async()=>due;
   ctx.storage.setAlarm=async time=>{if(failNext){failNext=false;throw Error('Transient alarm failure')}due=time};
   const headers={'content-type':'application/json','x-codepath-job-owner':owner,'x-codepath-server-model':'auto'};
   const url='https://internal/api/tutor/jobs/'+id;
   const body=JSON.stringify({consent:true,intent:'curriculum-plan',question:'Synthetic plan',languageId:'dynamic',completedLessonIds:[],learningRequest,
    planFormat:'ten-lessons-v1',lessonFormat:'activities-v2',curriculum:null,nodeId:null,revisionNote:''});
   const submit=()=>stub.fetch(new Request(url,{method:'POST',headers,body}));
   expect((await submit()).status).toBe(500);
   expect(due).toBeNull();expect(await ctx.storage.get('request')).toBeUndefined();
   const retry=await submit();expect(retry.ok).toBe(true);
   expect((await retry.json()).state).toBe('waiting-model');
   expect(due).toBeTypeOf('number');
   // A queued record left by an earlier version with no underlying alarm.
   due=null;expect((await submit()).ok).toBe(true);expect(due).toBeTypeOf('number');
   const scheduled=due;expect((await submit()).ok).toBe(true);expect(due).toBe(scheduled);
   due=null;await instance.alarm();
   expect((await (await submit()).json()).state).toBe('generated');
   expect(calls).toBe(1);
  }
  for(const mode of ['ok','metrics-failed','cancelled']){
   feedbackUnavailable=mode!=='ok';
   cancelDuringFeedback=null;
   const id=randomUUID(),owner=randomUUID(),stub=env.TUTOR_JOBS.get(identity(id));
   const headers={'content-type':'application/json','x-codepath-job-owner':owner,'x-codepath-server-model':'auto'};
   const url='https://internal/api/tutor/jobs/'+id;
   const create=()=>stub.fetch(new Request(url,{method:'POST',headers,body:JSON.stringify({
    consent:true,intent:'curriculum-plan',question:'Synthetic plan',languageId:'dynamic',completedLessonIds:[],learningRequest,
    planFormat:'ten-lessons-v1',lessonFormat:'activities-v2',curriculum:null,nodeId:null,revisionNote:'',
   })}));
   if(mode==='cancelled')cancelDuringFeedback=()=>stub.fetch(new Request(url,{method:'DELETE',headers}));
   expect((await create()).status).toBe(202);
   const instance=objects.get(id).instance;
   if(mode==='ok'){
    // A status poll and an idempotent resubmit can race the inner POST after durable admission.
    const forward=instance.forward.bind(instance);
    const entered=Promise.withResolvers(),resume=Promise.withResolvers();
    instance.forward=async(request,...args)=>{
     if(request.method==='POST'){entered.resolve();await resume.promise;}
     return forward(request,...args);
    };
    const run=instance.alarm();
    try{
     await entered.promise;
     const poll=await stub.fetch(new Request(url,{headers}));
     expect(poll.status).toBe(200);
     expect(await poll.json()).toMatchObject({id,state:'waiting-model'});
     const duplicate=await create();
     expect(duplicate.status).toBe(200);
     expect(await duplicate.json()).toMatchObject({id,state:'waiting-model'});
     const denied=await stub.fetch(new Request(url,{headers:{...headers,'x-codepath-job-owner':randomUUID()}}));
     expect(denied.status).toBe(404);
    }finally{resume.resolve();await run;}
   }else await instance.alarm();
   const read=async()=>await(await stub.fetch(new Request(url,{headers}))).json();
   const first=await read();
   if(mode==='cancelled'){expect(first.state).toBe('cancelled');expect(first).not.toHaveProperty('result');continue;}
   expect(first.state,first.error).toBe('generated');
   expect((await create()).status).toBe(200);
   expect((await read()).result).toEqual(first.result);
   const {ctx}=objects.get(id),record=await ctx.storage.get('request');
   // Reproduce a wrapper failure after the validated SQL result exists.
   await ctx.storage.put('request',{...record,state:'failed',error:'Synthetic wrapper failure'});
   expect((await read()).result).toEqual(first.result);
   const denied=await stub.fetch(new Request(url,{headers:{...headers,'x-codepath-job-owner':randomUUID()}}));
   expect(denied.status).toBe(404);
   await ctx.storage.put('request',{...record,state:'cancelled'});
   expect(await read()).not.toHaveProperty('result');
  }
  expect(calls).toBe(4);
  const routes=await(await env.TUTOR_JOBS.get(identity('service-dispatch-v1')).fetch(new Request('https://internal/internal/service-inference'))).json();
  expect(routes.routes.some(route=>route.lastValidation?.passed===true)).toBe(true);
 }finally{
  for(const db of databases)db.close();
  if(path.dirname(path.resolve(directory))!==path.resolve(tmpdir())||!path.basename(directory).startsWith('codepath-coordinator-'))throw Error('Unexpected test directory');
  await rm(directory,{recursive:true,force:true});
 }
},30000);

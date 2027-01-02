// Durable background generation for one job per object.
// Each Durable Object handles one job; the only HTTP entry is a service binding.
import {ServiceRouter,dispatcherPath,inferService} from './service-router.mjs';
import {dailyAllocationError} from '../src/content/provider-limit.mjs';
import {createCipheriv,createDecipheriv,createHash,randomBytes} from 'node:crypto';
import {DurableObject} from 'cloudflare:workers';
import {httpServerHandler} from 'cloudflare:node';
import {createTutorServer} from '../server/app.mjs';
import {providerContext,providerSpecification} from '../server/provider-contract.mjs';
import {usesCompactLesson,expandCompactLesson} from '../server/compact-lesson.mjs';
import {generationTokens} from '../src/content/dynamic-contract.mjs';
import {sealAiKey,openAiKey,requestUserAi} from './user-ai.mjs';
const encoder=new TextEncoder();
function compatibleSchema(value){if(Array.isArray(value))return value.map(compatibleSchema);if(!value||typeof value!=='object')return value;return Object.fromEntries(Object.entries(value).filter(([key,item])=>key!=='uniqueItems'&&!(key==='pattern'&&/\(\?[=!<]/.test(item)&&!item.startsWith('^(?!constructor$|prototype$)'))).map(([key,item])=>[key,key==='pattern'&&item.startsWith('^(?!constructor$|prototype$)')?item.replace('^(?!constructor$|prototype$)','^'):compatibleSchema(item)]));}
function encryptRecord(secret,id,value){const key=createHash('sha256').update(secret).digest(),iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(Buffer.from(id));const data=Buffer.concat([cipher.update(JSON.stringify(value),'utf8'),cipher.final()]);return Buffer.concat([iv,cipher.getAuthTag(),data]).toString('base64url');}
function decryptRecord(secret,id,value){const bytes=Buffer.from(value,'base64url');if(bytes.length<29)throw Error('Invalid record');const key=createHash('sha256').update(secret).digest(),cipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));cipher.setAAD(Buffer.from(id));cipher.setAuthTag(bytes.subarray(12,28));return JSON.parse(Buffer.concat([cipher.update(bytes.subarray(28)),cipher.final()]).toString('utf8'));}
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(s))),x=>x.toString(16).padStart(2,'0')).join('');
const idPattern=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const json=(status,value)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
export class TutorJob extends DurableObject {
 constructor(ctx,env){super(ctx,env);this.ctx=ctx;this.env=env;ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS jobs (id TEXT PRIMARY KEY, record TEXT NOT NULL)');}
 async requestIdentity(request){
  const id=new URL(request.url).pathname.split('/').at(-1),owner=request.headers.get('x-codepath-job-owner');
  if(!idPattern.test(id??'')||!idPattern.test(owner??''))throw Error('Invalid job identity');
  return {id,owner,ownerHash:await hash(owner)};
 }
 async fetch(request){
  if(new URL(request.url).pathname===dispatcherPath){
   // No public route forwards here. Never hold the storage lock across inference.
   if(!this.ctx.id.equals(this.env.TUTOR_JOBS.idFromName('service-dispatch-v1')))return json(404,{});
   this.router??=new ServiceRouter(this.env,this.ctx.storage);
   await this.router.loadHealth();
   if(request.method==='GET'){
    await this.router.refreshWindow();
    return json(200,{routes:this.router.snapshot()});
   }
   if(request.method!=='POST')return json(405,{});
   try{
    const input=await request.json();
    if(input.feedback){await this.router.recordOutcome(input.feedback);return json(200,{ok:true});}
    const signal=AbortSignal.any([request.signal,AbortSignal.timeout(120000)]);
    return json(200,await this.router.infer(input,signal));
   }catch(error){return json(error?.code==='DAILY_ALLOCATION'?429:503,{});}
  }
  return this.ctx.blockConcurrencyWhile(async()=>{try{
   const {id,owner,ownerHash}=await this.requestIdentity(request);
   const record=await this.ctx.storage.get('request');
   if(request.method==='POST'){
    const model=request.headers.get('x-codepath-server-model');
    if(model!=='auto'&&!/^@cf\/[a-z0-9.\/-]+$/i.test(model??''))return json(400,{error:'Модель не выбрана'});
    let providerConfig=null;
    const encoded=request.headers.get('x-codepath-provider-config');
    if(encoded){
     if(encoded.length>2048||!/^[A-Za-z0-9_-]+$/u.test(encoded))return json(400,{error:'Некорректный провайдер'});
     try{providerConfig=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(encoded.replaceAll('-','+').replaceAll('_','/').padEnd(Math.ceil(encoded.length/4)*4,'=')),c=>c.charCodeAt(0))));}catch{return json(400,{error:'Некорректный провайдер'});}
     if(!['openai','openrouter','google','anthropic'].includes(providerConfig?.provider)||typeof providerConfig.model!=='string'||!/^[A-Za-z0-9._:/-]{1,120}$/u.test(providerConfig.model)||typeof providerConfig.key!=='string'||providerConfig.key.length<10||providerConfig.key.length>512)return json(400,{error:'Некорректный провайдер'});
    }
    const principal=request.headers.get('x-codepath-service-principal')??ownerHash;
    let body=await request.text();
    if(request.headers.get('x-codepath-private-request')==='1'){
     const wrapped=JSON.parse(body);
     providerConfig=wrapped.providerConfig;
     if(!['openai','openrouter','google','anthropic'].includes(providerConfig?.provider)||typeof providerConfig.key!=='string'||!providerConfig.key||typeof wrapped.body!=='string')return json(400,{error:'Некорректный провайдер'});
     body=wrapped.body;
    }
    if(body.length>131072)return json(413,{error:'Запрос слишком большой'});
    const fingerprint=await hash(model+'\n'+body+'\n'+JSON.stringify(providerConfig));
    if(record){
     if(record.ownerHash!==ownerHash||record.fingerprint!==fingerprint)return json(409,{error:'Задача уже существует'});
     // Only an explicit identical submission can repair a missing wake on
     // a previously admitted job. Never restart running or terminal work.
     if(record.state==='waiting-model'&&Date.now()<record.expiresAt&&(await this.ctx.storage.getAlarm())===null){
      await this.ctx.storage.setAlarm(Date.now()+1);
     }
     return this.status(id,owner,record);
    }
    const secret=this.env.CODEPATH_JOB_SECRET;if(typeof secret!=='string'||secret.length<32)return json(503,{error:'Сервис задач не настроен'});
    const sealed=await sealAiKey(secret,id,JSON.stringify({body,owner,providerConfig}));const now=Date.now();
    // blockConcurrencyWhile keeps the alarm handler out until admission finishes.
    // A failed alarm write must not leave a durable but unscheduled job.
    await this.ctx.storage.setAlarm(now+1);
    await this.ctx.storage.put('request',{id,ownerHash,fingerprint,model,principal,sealed,state:'waiting-model',createdAt:now,expiresAt:now+1800000});
    return json(202,{id,state:'waiting-model',createdAt:now,expiresAt:now+1800000});
   }
   if(!record||record.ownerHash!==ownerHash)return json(404,{error:'Задача не найдена'});
   if(request.method==='DELETE'){
    if(this.handler){const response=await this.forward(request,id,owner);if(!response.ok)return response;}
    await this.ctx.storage.put('request',{...record,sealed:null,state:'cancelled'});
    await this.ctx.storage.setAlarm(record.expiresAt);
    return json(200,{id,state:'cancelled',createdAt:record.createdAt,expiresAt:record.expiresAt});
   }
   if(request.method==='GET')return this.status(id,owner,record);
   return json(405,{error:'Метод не поддерживается'});
  }catch{return json(500,{error:'Не удалось обработать задачу'});}});
 }
 async status(id,owner,record){
  if(Date.now()>=record.expiresAt)return json(404,{error:'Срок хранения задачи истёк'});
  // A completion persisted before a non-critical follow-up failure must remain
  // recoverable. Cancellation and expiry still take precedence.
  if(record.state==='failed'){
   const row=this.ctx.storage.sql.exec('SELECT record FROM jobs WHERE id = ?',id).toArray()[0];
   if(row){const job=decryptRecord(this.env.CODEPATH_JOB_SECRET,id,row.record);
    if(job.owner===record.ownerHash&&job.state==='generated')return json(200,{id,state:job.state,createdAt:job.createdAt,expiresAt:job.expiresAt,result:job.result,...(record.usage?{usage:record.usage}:{})});
   }
  }
  if(record.state==='waiting-model'||record.state==='cancelled'||record.state==='failed')return json(200,{id,state:record.state,createdAt:record.createdAt,expiresAt:record.expiresAt,...(record.error?{error:record.error}:{}),...(record.usage?{usage:record.usage}:{})});
  // The durable POST is accepted before the inner HTTP registry sees it. Polls/replays
  // during this handoff must not turn a queued lesson into a terminal not-found.
  if(this.admittingId===id)return json(200,{id,state:'waiting-model',createdAt:record.createdAt,expiresAt:record.expiresAt});
  if(this.handler){
   const response=await this.forward(new Request('https://internal/api/tutor/jobs/'+id),id,owner);
   if(!response.ok||!record.usage)return response;
   const current=await response.json();
   return json(response.status,{...current,usage:record.usage});
  }
  const row=this.ctx.storage.sql.exec('SELECT record FROM jobs WHERE id = ?',id).toArray()[0];
  if(row){const job=decryptRecord(this.env.CODEPATH_JOB_SECRET,id,row.record);if(job.owner!==record.ownerHash)return json(404,{error:'Задача не найдена'});return json(200,{id,state:job.state,createdAt:job.createdAt,expiresAt:job.expiresAt,...(job.error?{error:job.error}:{}),...(record.usage?{usage:record.usage}:{}),...(job.validationStage?{validationStage:job.validationStage,validationReason:job.validationReason}:{}),...(job.state==='generated'?{result:job.result}:{})});}
  return json(200,{id,state:'failed',createdAt:record.createdAt,expiresAt:record.expiresAt,error:'Задача прервалась. Повтори вручную.'});
 }
 async forward(request,id,owner){
  const headers=new Headers(request.headers);headers.set('Origin','https://internal');headers.set('Content-Type','application/json');headers.set('X-CodePath-Session',this.session);headers.set('X-CodePath-Job-Owner',owner);
  return this.handler.fetch(new Request('https://internal/api/tutor/jobs/'+id,{method:request.method,headers,...(request.method==='POST'?{body:await request.text()}: {})}),this.env,this.ctx);
 }
 async alarm(){
  let pending,body,owner,providerConfig,work,server;
  try {
  const start=await this.ctx.blockConcurrencyWhile(async()=>{
  pending=await this.ctx.storage.get('request');if(!pending)return false;
  if(Date.now()>=pending.expiresAt){await this.ctx.storage.deleteAll();return;}
  if(pending.state==='generating'){await this.ctx.storage.put('request',{...pending,state:'failed',sealed:null,error:'Подготовка прервалась. Повтори вручную.'});await this.ctx.storage.setAlarm(pending.expiresAt);return;}
  if(pending.state!=='waiting-model'){await this.ctx.storage.setAlarm(pending.expiresAt);return;}
  const secret=this.env.CODEPATH_JOB_SECRET;
   ({body,owner,providerConfig}=JSON.parse(await openAiKey(secret,pending.id,pending.sealed)));
   if(await hash(owner)!==pending.ownerHash)throw Error('Invalid owner');
   await this.ctx.storage.put('request',{...pending,sealed:null,state:'generating'});
   await this.ctx.storage.setAlarm(Date.now()+240000);
   this.session=crypto.randomUUID();
   const provider={kind:'cloud',engine:'cloudflare',status:async()=>({available:true,state:'configured'}),respond:async(context,signal)=>{
    signal?.throwIfAborted();
    const compact={...context,lessonTransport:'compact-v1',cloudLesson:true};
    const useCompact=!providerConfig&&!context.runtimeLanguage&&usesCompactLesson(compact);
    if(useCompact)context=compact;
    const {schema,instructions}=providerSpecification(context);
    const args={max_tokens:generationTokens(context),temperature:0.3,stream:false,chat_template_kwargs:{enable_thinking:false},response_format:{type:'json_schema',json_schema:compatibleSchema(schema)},messages:[{role:'system',content:instructions+'\nReturn only the requested DATA object, not the schema. Output JSON only. For Python, every example must contain only complete executable Python source, with no JSON fragments or Markdown. Schema: '+JSON.stringify(schema)},{role:'user',content:JSON.stringify(providerContext(context))}]};
    if(useCompact){
     // Keep semantic answer roles in the schema, without paying for a second
     // serialized copy of every constraint in the model's input.
     const shape=field=>field.properties?Object.fromEntries(Object.entries(field.properties).map(([k,v])=>[k,shape(v)])):field.anyOf?'string or null':'string';
     args.messages[0].content=instructions+'\nJSON only. Keep titles under six words, each explanation one sentence. Vary every prompt. Required fields: '+JSON.stringify(shape(schema));
    }
    let result;
    if(providerConfig){
     result=await requestUserAi({provider:providerConfig.provider,model:providerConfig.model,key:providerConfig.key,instructions:args.messages[0].content,context:providerContext(context),maxTokens:args.max_tokens,signal,timeoutMs:120000});
    }else if(pending.model==='auto'){
     result=await inferService(this.env,pending.principal??pending.ownerHash,context,args,signal);
    }else{
     const run=async options=>{
      try{
       const response=await this.env.AI.run(pending.model,options);
       if(response?.success===false)throw response;
       return response;
      }catch(error){
       if(dailyAllocationError(error))throw Object.assign(new Error('Daily allocation exhausted'),{code:'DAILY_ALLOCATION'});
       throw error;
      }
     };
     try{result=await run(args);}
     catch(error){
      if(!/schema.*(not supported|unsupported)|unsupported.*schema/i.test(String(error?.message??'')))throw error;
      result=await run({...args,response_format:{type:'json_object'}});
     }
    }
    if(!providerConfig){const usage=result?.usage??result?.response?.usage;const previous=(await this.ctx.storage.get('request'))?.usage??{input:0,output:0};const input=Number.isFinite(usage?.prompt_tokens)?usage.prompt_tokens:Math.ceil(JSON.stringify(args.messages).length/3),output=Number.isFinite(usage?.completion_tokens)?usage.completion_tokens:Math.ceil(JSON.stringify(result).length/3);const current=await this.ctx.storage.get('request');if(current)await this.ctx.storage.put('request',{...current,usage:{input:previous.input+input,output:previous.output+output,
      ...(result?.routed&&pending.model==='auto'?{routed:{
       units:(previous.routed?.units??0)+result.routed.units,
       models:[...new Set([...(previous.routed?.models??[]),result.routed.model])].slice(0,6),
       model:previous.routed&&previous.routed.model!==result.routed.model?'auto:mixed':result.routed.model
      }}:{})}});}
    signal?.throwIfAborted();const content=result?.response?.choices?.[0]?.message?.content??result?.choices?.[0]?.message?.content??result?.response??result;
    const decode=value=>useCompact?expandCompactLesson(value,context):value;
    if(content&&typeof content==='object'&&!Array.isArray(content))return decode(content);
    if(typeof content!=='string')throw Error('Invalid model output');
    const output=JSON.parse(content.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,''));
    if(!output||typeof output!=='object'||Array.isArray(output))throw Error('Invalid model output');return decode(output);
   }};
   const sql=this.ctx.storage.sql;
   const store={load:()=>sql.exec('SELECT id,record FROM jobs').toArray().map(row=>decryptRecord(secret,row.id,row.record)),save:record=>sql.exec('INSERT OR REPLACE INTO jobs (id,record) VALUES (?,?)',record.id,encryptRecord(secret,record.id,record)),remove:id=>sql.exec('DELETE FROM jobs WHERE id=?',id)};
   server=createTutorServer({provider,tuneServer:false,origin:'https://internal',initialSession:this.session,jobOptions:{store,hold:promise=>{work=promise;}}});this.handler=httpServerHandler(server);this.admittingId=pending.id;
   return true;
  });
   if(!start)return;
   const response=await this.forward(new Request('https://internal/api/tutor/jobs/'+pending.id,{method:'POST',body,headers:{'Content-Type':'application/json'}}),pending.id,owner);
   this.admittingId=undefined;
   if(!response.ok)throw Error('Job rejected');
   if(work)await work;
   server.emit('close');this.handler=undefined;server=undefined;
   const latest=await this.ctx.storage.get('request');
   if(pending.model==='auto' && latest?.state!=='cancelled'){
    try{
    const row=this.ctx.storage.sql.exec('SELECT record FROM jobs WHERE id = ?',pending.id).toArray()[0];
    const completed=row?decryptRecord(this.env.CODEPATH_JOB_SECRET,pending.id,row.record):null;
    if(completed?.state==='generated'||(completed?.state==='failed'&&completed.validationReason)){
     const context=JSON.parse(body);
     const feedback={models:latest?.usage?.routed?.models??[],language:context.learningRequest?.subject?.key,
      intent:context.intent,locale:context.learningRequest?.locale,passed:completed.state==='generated',
      ...(completed.validationReason?{reason:completed.validationReason}:{})};
     // Only fixed validation codes and model names leave the job object.
     // A metrics failure must never change a completed job or replay inference.
     await this.env.TUTOR_JOBS.get(this.env.TUTOR_JOBS.idFromName('service-dispatch-v1')).fetch(
      new Request('https://internal'+dispatcherPath,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({feedback})}));
    }
    }catch{}
   }
   await this.ctx.blockConcurrencyWhile(async()=>{
    const terminal=await this.ctx.storage.get('request');
    if(terminal&&terminal.state!=='cancelled')await this.ctx.storage.put('request',{...terminal,state:'finished',sealed:null});
   });
   await this.ctx.storage.setAlarm(pending.expiresAt);
  } catch {
   if(server){server.emit('close');this.handler=undefined;this.admittingId=undefined;}
   const current=await this.ctx.storage.get('request');
   if(current?.state!=='cancelled')await this.ctx.storage.put('request',{...current,state:'failed',sealed:null,error:'Не удалось подготовить занятие. Попробуй ещё раз.'});
   if(current?.expiresAt)await this.ctx.storage.setAlarm(current.expiresAt);
  }
 }
}

export default {fetch(){return new Response('Not found',{status:404});}};

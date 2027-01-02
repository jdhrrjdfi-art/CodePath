import {executionLanguages, normalizedLanguage} from '../src/content/execution-contract.mjs';
import {dailyAllocationError} from '../src/content/provider-limit.mjs';
import {MODEL_PRICES, maxRates, usageCost, estimateTokens, measuredTokens} from './ai-budget.mjs';
import {requestUserAi} from './user-ai.mjs';

// Only the internal Worker binding can reach the dispatcher. Its queue and
// quality counters hold no credentials or prompts after a request completes.
export const dispatcherPath='/internal/service-inference';
const serviceProviders=['openai','openrouter','google','anthropic'];
const [qwen,coder,llama,gemma,granite,gpt]=Object.keys(MODEL_PRICES);
// Context windows from Workers AI model metadata. Unknown context sizes are
// never treated as unlimited. Availability is observed at request time.
const windows=new Map([[qwen,262144],[coder,32768],[llama,24000],[gemma,256000],[granite,131000],[gpt,128000]]);
const general=Array.from(windows.keys());
const dailyNeurons=10000;
const unitsPerNeuron=11;
const textRequestsPerMinute=300;
// Eligibility is not proof that generated code compiles. Prefer a code model
// for code-specific requests, keep lesson/locale outcomes separate.
const codeTasks=new Set(['exercise-variant','activity-review']);
export function compatibility(language,task){
  const id=normalizedLanguage(language).id;
  return {id:langIds.includes(id)?id:'other',preferred:['home-advice','curriculum-material'].includes(task)?gemma:langIds.includes(id)&&codeTasks.has(task)?coder:qwen,
    executionVerified:false};
}
const langIds=executionLanguages.map(item=>item.id);
const unavailable=()=>Object.assign(new Error('Service unavailable'),{status:503});
const classify=error=>{
  const message=String(error?.message??'');
  if(error instanceof SyntaxError)return 'invalid-json';
  if(/schema|response.format|pattern|grammar/i.test(message))return 'schema';
  if(/context|tokens?.*(?:limit|length)|length.*tokens?/i.test(message))return 'context-length';
  if(error?.name==='TimeoutError'||error?.name==='AbortError')return 'timeout';
  if(error?.status===429)return 'rate-limit';
  return 'provider-unavailable';
};
const allocation=()=>Object.assign(new Error('Allocation exhausted'),{code:'DAILY_ALLOCATION',status:429});
function routes(env){
  const available=general.map(model=>({model,provider:'cloudflare',rates:MODEL_PRICES[model],languages:langIds,window:windows.get(model)}));
  if(!env.CODEPATH_SERVICE_ROUTES)return available;
  let extras;
  try{extras=JSON.parse(env.CODEPATH_SERVICE_ROUTES);}catch{return available;}
  if(!Array.isArray(extras))return available;
  for(const item of extras){
    // A deployment must explicitly attest a separate free-only quota. No
    // credentials from the account API store can enter the service pool.
    if(item?.freeOnly!==true||!Number.isSafeInteger(item.contextWindow)||item.contextWindow<=0)continue;
    if(item.provider==='openrouter'&&!String(item.model).endsWith(':free'))continue;
    if(!item || !serviceProviders.includes(item.provider) || !env['CODEPATH_SERVICE_'+item.provider.toUpperCase()+'_KEY'])continue;
    if(typeof item.model!=='string'||!/^[A-Za-z0-9._:/-]{1,120}$/.test(item.model)||item.model.includes('..'))continue;
    if(!Array.isArray(item.languages)||!item.languages.length||item.languages.some(id=>!langIds.includes(id)))continue;
    if(!Array.isArray(item.rates)||item.rates.length!==2||!item.rates.every((n,i)=>Number.isSafeInteger(n)&&n>0&&n<=maxRates[i]))continue;
    if(!available.some(r=>r.model===item.model&&r.provider===item.provider))
      available.push({model:item.model,provider:item.provider,languages:item.languages,rates:item.rates,window:item.contextWindow});
  }
  return available;
}

export class FairQueue {
  constructor(limit=8){this.limit=limit;this.running=0;this.byOwner=new Map();this.active=new Set();}
  run(owner,signal,work){
    signal.throwIfAborted();
    return new Promise((resolve,reject)=>{
      const list=this.byOwner.get(owner)??[];
      const task={work,resolve,reject,signal,abort:()=>{
        const index=list.indexOf(task);
        if(index>=0)list.splice(index,1);
        if(!list.length)this.byOwner.delete(owner);
        reject(signal.reason);
      }};
      list.push(task);
      signal.addEventListener('abort',task.abort,{once:true});
      this.byOwner.set(owner,list);
      this.pump();
    });
  }
  pump(){
    while(this.running<this.limit){
      const owner=Array.from(this.byOwner.keys()).find(id=>!this.active.has(id));
      if(!owner)break;
      const list=this.byOwner.get(owner),task=list.shift();
      this.byOwner.delete(owner);
      if(list.length)this.byOwner.set(owner,list);
      this.running++;this.active.add(owner);
      task.signal.removeEventListener('abort',task.abort);
      Promise.resolve().then(()=>{task.signal.throwIfAborted();return task.work();})
        .then(task.resolve,task.reject).finally(()=>{this.running--;this.active.delete(owner);this.pump();});
    }
  }
}

function extract(result){
  const body=result?.response?.choices?result.response:result;
  const raw=body?.choices?.[0]?.message?.content??body?.response??body;
  const value=typeof raw==='string'?JSON.parse(raw.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'')):raw;
  if(!value||typeof value!=='object'||Array.isArray(value))throw new SyntaxError('Invalid model response');
  return value;
}

export class ServiceRouter {
  constructor(env,storage){
    this.env=env;
    this.routes=routes(env);
    this.health=new Map();
    this.failures=new Map();
    this.validations=new Map();
    this.loads=new Map();
    this.storage=storage;
    this.minute=[];
    this.cooldown=new Map();
    this.quotaUntil=0;
    this.day=-1;this.observed=0;
    this.queue=new FairQueue();
  }
  snapshot(){
    return this.routes.map(route=>({
      provider:route.provider,model:route.model,contextWindow:route.window,
      cooldownUntil:Math.max(this.cooldown.get(route)??0,route.provider==='cloudflare'?this.quotaUntil:0),
      ...(this.validations.has(route)?{lastValidation:this.validations.get(route)}:{}),
      ...(this.failures.has(route)?{lastFailure:this.failures.get(route)}:{}),
    }));
  }
  async loadHealth(){
    this.healthReady??=(async()=>{
      const state=await this.storage?.get('service-health-v1');
      if(!state||state.version!==1)return;
      this.health=new Map((state.health??[]).slice(-256));
      for(const route of this.routes){
        const key=route.provider+':'+route.model;
        const saved=state.routes?.find(item=>item.key===key);
        if(!saved)continue;
        if(saved.cooldown> Date.now())this.cooldown.set(route,saved.cooldown);
        if(saved.failure)this.failures.set(route,saved.failure);
        if(saved.validation)this.validations.set(route,saved.validation);
      }
    })().catch(()=>{});
    await this.healthReady;
  }
  async saveHealth(){
    try{await this.storage?.put('service-health-v1',{version:1,health:[...this.health].slice(-256),
      routes:this.routes.map(route=>({key:route.provider+':'+route.model,cooldown:this.cooldown.get(route)??0,
        failure:this.failures.get(route),validation:this.validations.get(route)}))});}catch{}
  }
  async recordOutcome({models,language,intent,locale,passed,reason}){
    await this.loadHealth();
    if(!Array.isArray(models)||models.length>6||typeof passed!=='boolean'||
       (!passed&&(!/^[a-z-]{1,80}$/.test(reason??''))))return;
    const {id:lang}=compatibility(language,intent);
    const task=intent+'-'+(locale==='en'?'en':'ru');
    for(const route of this.routes){
      const model=route.provider==='cloudflare'?route.model:route.provider+':'+route.model;
      if(!models.includes(model))continue;
      const evidence=this.evidence(route,lang,task);
      evidence.samples++;evidence.ok+=passed?1:0;
      if(!passed)evidence.until=Date.now()+30000;
      this.validations.set(route,{passed,...(!passed?{reason}:{})});
    }
    await this.saveHealth();
  }
  // Evidence is per language and task, never inferred from a different language.
  evidence(route,lang,task){
    const key=[route.provider,route.model,lang,task].join('|');
    if(!this.health.has(key))this.health.set(key,{samples:0,ok:0,latency:0,until:0});
    const value=this.health.get(key);
    this.health.delete(key);this.health.set(key,value);
    if(this.health.size>256)this.health.delete(this.health.keys().next().value);
    return value;
  }
  async refreshWindow(){
    const today=Math.floor(Date.now()/86400000);
    if(this.day!==today){
      const saved=await this.storage?.get('service-daily');
      if(this.day!==today){
        this.day=today;
        this.observed=saved?.day===today?saved.observed:0;
        this.quotaUntil=saved?.day===today?saved.quotaUntil:0;
      }
    }
    this.minute=this.minute.filter(at=>Date.now()-at<60000);
  }
  async recordCost(units){
    this.observed+=units;
    // A telemetry write failure must never replay an already completed inference.
    try{await this.storage?.put('service-daily',{day:this.day,observed:this.observed,quotaUntil:this.quotaUntil});}catch{}
  }
  infer({owner,language,intent,args,locale},signal){
    return this.queue.run(owner,signal,async()=>{
      const {id:lang,preferred}=compatibility(language,intent);
      await this.loadHealth();
      await this.refreshWindow();
      const category=['curriculum-plan','curriculum-material','curriculum-next','home-advice','exercise-variant','activity-review'].includes(intent)?intent:'other';
      const task=category+'-'+(locale==='en'?'en':'ru');
      const input=estimateTokens(args.messages);
      const minWindow=input+args.max_tokens;
      const remaining=Math.max(1,dailyNeurons*unitsPerNeuron-this.observed);
      const score=r=>{
        const e=this.evidence(r,lang,task);
        const estimated=usageCost(r.rates,input,args.max_tokens);
        const base=r.model===preferred?0:((r.model===coder&&lang!=='other')||r.model===qwen)?1:2;
        return base+estimated/Math.min(30000,remaining)+(this.loads.get(r)??0)*2.25+e.latency/30000+
          (e.samples?4*(1-e.ok/e.samples):0);
      };
      const candidates=this.routes.filter(r=>r.window>=minWindow && (lang==='other'?r.provider==='cloudflare':r.languages.includes(lang))&&this.evidence(r,lang,task).until<=Date.now())
        .sort((a,b)=>score(a)-score(b));
      // Keep the normal two-attempt budget for invalid content. A busy endpoint
      // may be skipped once more, without retrying the same model or owner.
      let last, attempts=0, maxAttempts=2;
      while(candidates.length && attempts<maxAttempts){
        const route=candidates.shift();
        signal.throwIfAborted();
        if(this.cooldown.get(route)>Date.now())continue;
        if(route.provider==='cloudflare'&&(this.quotaUntil>Date.now()||this.minute.length>=textRequestsPerMinute))continue;
        attempts++;
        const started=Date.now(),health=this.evidence(route,lang,task);
        this.loads.set(route,(this.loads.get(route)??0)+1);
        try{
          let result;
          if(route.provider==='cloudflare'){
            this.minute.push(Date.now());
            try{result=await this.env.AI.run(route.model,args);}
            catch(error){
              if(!/schema.*(?:unsupported|not supported)|unsupported.*schema/i.test(String(error?.message)))throw error;
              signal.throwIfAborted();
              if(this.minute.length>=textRequestsPerMinute)throw error;
              this.minute.push(Date.now());
              result=await this.env.AI.run(route.model,{...args,response_format:{type:'json_object'}});
            }
            if(result?.success===false)throw result;
          }else{
            const key=this.env['CODEPATH_SERVICE_'+route.provider.toUpperCase()+'_KEY'];
            result=await requestUserAi({provider:route.provider,key,model:route.model,withUsage:true,
              instructions:args.messages[0].content,context:JSON.parse(args.messages[1].content),maxTokens:args.max_tokens,signal,timeoutMs:60000});
          }
          signal.throwIfAborted();
          // Provider quota is consumed even when the returned JSON is unusable.
          // Learner budget settlement still waits for content validation.
          const tokens=measuredTokens(result,input,estimateTokens(result?.response??result));
          if(route.provider==='cloudflare')await this.recordCost(usageCost(route.rates,tokens.input,tokens.output));
          const value=extract(result);
          this.failures.delete(route);
          const required=args.response_format?.json_schema?.required??[];
          // Keep partial structured lessons for the existing item-level repair pipeline.
          const coverage=required.length?required.filter(key=>Object.hasOwn(value,key)).length/required.length:1;
          const prose=JSON.stringify([value.title,value.summary,value.text,value.advice?.[0]?.reason]);
          const mismatch=locale==='ru'&&/[a-z]{4,} [a-z]{4,}/i.test(prose)&&!/[а-яё]/i.test(prose);
          health.samples++;health.ok+=mismatch?0:coverage;
          health.latency=health.samples===1?Date.now()-started:health.latency*.8+(Date.now()-started)*.2;
          const model=route.provider==='cloudflare'?route.model:route.provider+':'+route.model;
          return {response:value,usage:{prompt_tokens:tokens.input,completion_tokens:tokens.output},
            routed:{model,units:usageCost(route.rates,tokens.input,tokens.output)}};
        }catch(error){
          signal.throwIfAborted();
          this.failures.set(route,{kind:classify(error),status:Number.isInteger(error?.status)?error.status:0,code:Number.isSafeInteger(Number(error?.code))?Number(error.code):0});
          if(route.provider==='cloudflare'&&dailyAllocationError(error)){
            this.quotaUntil=(Math.floor(Date.now()/86400000)+1)*86400000;
            await this.recordCost(0);
            last=allocation();continue;
          }
          health.samples++;health.until=Date.now()+30000;
          if(route.provider==='cloudflare'){
            const next=candidates.findIndex(r=>r.provider!=='cloudflare'&&!(this.cooldown.get(r)>Date.now()));
            if(next>0)candidates.unshift(...candidates.splice(next,1));
          }
          if(error?.status===429||error?.status>=500){
            this.cooldown.set(route,health.until);
            maxAttempts=3;
          }
          last=unavailable();
        }finally{this.loads.set(route,this.loads.get(route)-1);await this.saveHealth();}
      }
      throw last??(this.quotaUntil>Date.now()?allocation():unavailable());
    });
  }
}

export async function inferService(env,owner,context,args,signal){
  const stub=env.TUTOR_JOBS.get(env.TUTOR_JOBS.idFromName('service-dispatch-v1'));
  const language=context.learningRequest?.subject?.key??context.dynamicStudy?.subject?.key??context.languageId;
  const response=await stub.fetch(new Request('https://internal'+dispatcherPath,{method:'POST',
    headers:{'content-type':'application/json'},body:JSON.stringify({owner,language,locale:context.learningRequest?.locale??context.locale,intent:context.intent,args}),signal}));
  if(response.status===429)throw allocation();
  if(!response.ok)throw unavailable();
  return response.json();
}

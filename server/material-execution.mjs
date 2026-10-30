import {executionLanguages,validateExecution} from '../src/content/execution-contract.mjs';
import {checkedMaterial} from './generated-material.mjs';
import {usesCompactLesson} from './compact-lesson.mjs';
const unavailable=()=>Object.assign(new Error('Generated material execution unavailable'),{code:'EXECUTION_UNAVAILABLE'});
const pause=signal=>new Promise((resolve,reject)=>{
 const cancel=()=>{clearTimeout(timer);reject(signal.reason);};
 const timer=setTimeout(()=>{signal.removeEventListener('abort',cancel);resolve();},150);
 signal.addEventListener('abort',cancel,{once:true});if(signal.aborted)cancel();
});
// Private worker ownership is scoped to the generation job, never an account
// selected by model output. Only generated code enters this execution path.
export function materialExecutor(worker,owner){
 const cache=new Map();
 return async(input,signal,{fresh=false}={})=>{
  signal.throwIfAborted();const payload=validateExecution(input),key=JSON.stringify(payload);
  const run=async()=>{
   let job,complete=false;
   try{
    job=await worker.create(owner,payload,signal);
    if(!/^[a-f0-9-]{36}$/.test(job?.id)||!/^[-a-f0-9]{72}$/.test(job?.receipt))throw new Error('Invalid execution receipt');
    while(true){
     signal.throwIfAborted();const current=await worker.read(owner,job.id,job.receipt,signal);
     if(['completed','failed','canceled'].includes(current.state)){
      complete=true;const result=current.result;
      if(!result||!['success','error','timeout','output-limit','unavailable'].includes(result.status)||typeof result.stdout!=='string'||typeof result.stderr!=='string')throw unavailable();
      return result;
     }
     if(!['queued','running'].includes(current.state))throw new Error('Invalid execution state');await pause(signal);
    }
   }catch(error){if(signal.aborted)throw signal.reason;throw unavailable();}
   finally{if(job&&!complete)await worker.cancel(owner,job.id,job.receipt,AbortSignal.timeout(5000)).catch(()=>{});}
  };
  if(fresh)return run();
  if(!cache.has(key))cache.set(key,run());
  return cache.get(key);
 };
}
const invalid=(activityId,reason)=>Object.assign(new Error(reason),{code:'MATERIAL_RUNTIME',activityId});
export async function repairGeneratedSection(section,diagnostic,context,provider,signal){
 if(context.intent!=='curriculum-material'||context.lessonFormat!=='activities-v2'||!context.runtimeLanguage||typeof diagnostic!=='string'||!diagnostic.trim())throw new Error('No generated section repair contract');
 signal.throwIfAborted();
 const answer=await provider.respond({...context,sectionRepair:{section,diagnostic:diagnostic.slice(-4000)}},signal);
 signal.throwIfAborted();
 if(!answer||Object.keys(answer).sort().join(',')!=='body,codeLines,explanation,title'||[['title',150],['body',1800],['explanation',600]].some(([key,max])=>typeof answer[key]!=='string'||!answer[key].trim()||answer[key].length>max)||!Array.isArray(answer.codeLines)||answer.codeLines.length<1||answer.codeLines.length>16||answer.codeLines.some(line=>typeof line!=='string'||line.length>300||line.includes('\n')))throw new Error('Invalid generated section correction');
 const example=answer.codeLines.join('\n');if(!example.trim()||example.length>1500)throw new Error('Invalid generated section correction');
 return {id:section.id,title:answer.title,body:answer.body,example,explanation:answer.explanation,...(Object.hasOwn(section,'stdin')?{stdin:section.stdin}:{})};
}
export async function explainCheckedError(content,context,provider,execute,signal){
 if(context.intent!=='curriculum-material'||context.lessonFormat!=='activities-v2'||!context.runtimeLanguage)return content;
 const activities=content.activitySet.items.filter(item=>item.kind==='find-error'),format=executionLanguages.find(item=>item.id===content.practice.verification?.language);
 if(!activities.length||!format)throw new Error('Missing checked error exercise');
 let current=content;
 for(const activity of activities){
 if(activity.answers.length!==1)throw new Error('Missing checked error exercise');
 const code=activity.options[activity.answers[0]];
 signal.throwIfAborted();
 const result=await execute({language:format.id,entry:format.entry,files:{[format.entry]:code},stdin:''},signal);
 if(result.status!=='error'||typeof result.stderr!=='string'||!result.stderr.trim())throw new Error('Missing actual interpreter/compiler error');
 // Only model-generated source/diagnostics enter this internal request. Do not
 // carry the old invented explanation, profile or unrelated learner history.
 const answer=await provider.respond({...context,errorExplanation:{code,diagnostic:result.stderr.slice(-4000)}},signal);
 signal.throwIfAborted();
 if(!answer||Object.keys(answer).sort().join(',')!=='explanation,title')throw new Error('Invalid grounded explanation');
 const items=current.activitySet.items.map(item=>item.id===activity.id?{...item,title:answer.title,explanation:answer.explanation}:item);
 current=checkedMaterial({lesson:{title:current.title,sections:current.sections,sources:current.sources,practice:{...current.practice,activitySet:{version:1,items}}}},context);
 }
 return current;
}
export async function inspectMaterialExecution(content,execute,signal,{errorChoices=false}={}){
 const verification=content.practice?.verification,format=executionLanguages.find(item=>item.id===verification?.language);
 if(!verification||!format)throw new Error('Missing installed material runtime');
 const run=(code,stdin='')=>execute({language:format.id,entry:format.entry,files:{[format.entry]:code},stdin},signal);
 for(const section of content.sections)if(section.example!==null){const result=await run(section.example,section.stdin??'');if(result.status==='unavailable')throw unavailable();if(result.status!=='success')throw Object.assign(invalid(null,'The lesson example does not execute'),{sectionId:section.id,diagnostic:result.stderr});}
 if(errorChoices)for(const activity of content.activitySet.items.filter(item=>item.kind==='find-error')){
  for(const [index,source]of activity.options.entries()){
   const result=await run(source);
   if(result.status==='unavailable')throw unavailable();
   const expectedBroken=activity.answers.includes(index);
   if(expectedBroken?result.status!=='error':result.status!=='success')throw invalid(activity.id,'Find-error option '+index+(expectedBroken?' executes successfully instead of failing. A different stdout is not an execution error.':' does not execute successfully but is marked valid. Generate two different working snippets and exactly one failing snippet.'));
  }
 }
 for(const task of verification.checks){
  const activity=content.activitySet.items.find(item=>item.id===task.activityId);
  let negativeFailed=false,starterFailed=activity?.kind!=='repair-code';
  for(const test of task.tests){
   const reference=await run(task.reference,test.stdin);
   if(reference.status==='unavailable')throw unavailable();
   if(reference.status!=='success'||reference.stdout!==test.stdout)throw invalid(task.activityId,'The reference does not produce exact expected stdout. Check final newlines and input.');
   const negative=await run(task.incorrect,test.stdin);
   if(['unavailable','canceled'].includes(negative.status))throw unavailable();
   negativeFailed ||= negative.status!=='success'||negative.stdout!==test.stdout;
   if(activity?.kind==='repair-code'){
    const starter=await run(activity.starter,test.stdin);
    if(['unavailable','canceled'].includes(starter.status))throw unavailable();
    starterFailed ||= starter.status!=='success'||starter.stdout!==test.stdout;
   }
  }
  if(!negativeFailed)throw invalid(task.activityId,'The incorrect program PASSED ALL TESTS. Changing quotation style does not change output. Generate a negative program that produces a DIFFERENT output for the provided test.');
  if(!starterFailed)throw invalid(task.activityId,'The repair starter already passes all tests. Generate genuinely broken starter code for this goal.');
 }
}
// At most two targeted model repairs, once per failed section/activity. Never
// regenerate a whole lesson for a known failing test or loop until it passes.
export async function verifyGeneratedMaterial(content,context,provider,execute,signal){
 const repaired=new Set();
 const errorChoices=usesCompactLesson(context)||context.lessonFormat==='activities-v2'&&Boolean(context.runtimeLanguage);
 while(true){
  signal.throwIfAborted();
  try{await inspectMaterialExecution(content,execute,signal,{errorChoices});return await explainCheckedError(content,context,provider,execute,signal);}
  catch(error){
   signal.throwIfAborted();
   if(error.code==='MATERIAL_RUNTIME'&&error.sectionId&&context.lessonFormat==='activities-v2'&&repaired.size<2&&!repaired.has('section:'+error.sectionId)){
    const section=content.sections.find(item=>item.id===error.sectionId);if(!section)throw error;
    repaired.add('section:'+section.id);
    const fixed=await repairGeneratedSection(section,error.diagnostic,context,provider,signal);
    content=checkedMaterial({lesson:{title:content.title,sections:content.sections.map(item=>item.id===section.id?fixed:item),sources:content.sources,practice:{...content.practice,activitySet:content.activitySet}}},context);
    continue;
   }
   if(error.code!=='MATERIAL_RUNTIME'||!error.activityId||repaired.size>=2||repaired.has(error.activityId))throw error;
   const activity=content.activitySet.items.find(item=>item.id===error.activityId),verification=content.practice.verification.checks.find(item=>item.activityId===error.activityId);
   const choice=errorChoices&&activity?.kind==='find-error';
   if(!activity||(!verification&&!choice))throw error;
   repaired.add(activity.id);
   const response=await provider.respond({...context,activityDraft:{id:activity.id,kind:activity.kind,previous:{...activity,verification},reason:error.message}},signal);
   if(response?.activity?.id!==activity.id||response.activity.kind!==activity.kind||(choice?response.verification!==null:response.verification?.activityId!==activity.id))throw new Error('Invalid runtime correction');
   const lesson={title:content.title,sections:content.sections,sources:content.sources,practice:{...content.practice,activitySet:{version:1,items:content.activitySet.items.map(item=>item.id===activity.id?response.activity:item)},verification:{...content.practice.verification,checks:content.practice.verification.checks.map(item=>item.activityId===activity.id?response.verification:item)}}};
   content=checkedMaterial({lesson},context);
  }
 }
}

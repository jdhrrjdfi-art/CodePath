import {executionLanguages,requiresBrowserApi,validateExecution} from '../src/content/execution-contract.mjs';
import {runtimePracticeFiles} from '../src/content/runtime-practice.mjs';
import {checkedMaterial} from './generated-material.mjs';
import {usesCompactLesson} from './compact-lesson.mjs';
import {assertWriteSolutionHidden} from './generation-privacy.mjs';
import {negativeProbe,withIndependentNegativeProbe} from './negative-probe.mjs';
import {applySourceEdit,sourceEditCandidates} from './source-edit.mjs';
import {nodeEventTaskFor,repairNodeEventActivity} from './node-event-source.mjs';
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
const browserDependency = (language, result, source) => ['javascript', 'typescript'].includes(language) && result.status === 'error' &&
 (/(?:^|\n)ReferenceError: (?:document|window|addEventListener) is not defined\b/.test(result.stderr)||
  /(?:^|\n)ReferenceError:/.test(result.stderr)&&requiresBrowserApi(source));
const unsupportedBrowserTask = id => Object.assign(invalid(id,
 'This task depends on a browser global absent from Node.js. Rebuild it around a plain object and call the function with sample data.'),
 {browserDependency:true});
async function repairStandaloneNodeSource(activity,verification,context,provider,execute,signal){
 const {stdout}=verification.tests[0];
 const eventTask=nodeEventTaskFor(activity,verification,context);
 const repair=activity.kind==='repair-code'&&requiresBrowserApi(activity.starter);
 if(eventTask)return repairNodeEventActivity(activity,verification,context,provider,execute,signal,eventTask,repair);
 const sourceContext={...context,lessonTransport:'grounded-v1',node:{...context.node,outcome:activity.prompt}};
 const draft=async sourceDraft=>{
  const result=await provider.respond({...sourceContext,sourceDraft:{...sourceDraft,stdin:''}},signal);
  signal.throwIfAborted();
  if(typeof result?.code!=='string'||!result.code.trim())throw new Error('Invalid runtime correction');
  return result.code;
 };
 const reference=await draft({kind:'reference',targetStdout:stdout,
   task:'Write only the complete runnable Node.js source for the exercise. Implement the requested function or operation with initialized sample data and call it directly. Do not replace the requested operation with a constant print. The fixed output must match exactly.'});
 const starter=repair?await draft({kind:'broken',source:reference,task:'Write a broken starter for this same Node.js exercise. Use a plain initialized object and a direct call. Introduce one wrong property or value so it cannot produce the expected output. Do not use browser APIs.'}):activity.starter;
 const label=context.learningRequest.locale==='ru'?'Ожидаемый вывод':'Expected output';
 const goal=label+':\n'+stdout;
 const prompt=activity.prompt.includes(goal.trimEnd())?activity.prompt:activity.prompt+'\n\n'+goal;
 return {activity:{...activity,prompt,starter},verification:{...verification,reference,incorrect:negativeProbe(context.runtimeLanguage,reference,verification.tests)}};
}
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
 const run=(code,stdin='',requirement)=>execute({language:format.id,entry:format.entry,files:runtimePracticeFiles(format.entry,code,requirement),stdin},signal);
 for(const section of content.sections)if(section.example!==null){const result=await run(section.example,section.stdin??'');if(result.status==='unavailable')throw unavailable();if(result.status!=='success')throw Object.assign(invalid(null,'The lesson example does not execute'),{sectionId:section.id,diagnostic:result.stderr});}
 if(errorChoices)for(const activity of content.activitySet.items.filter(item=>item.kind==='find-error')){
  for(const [index,source]of activity.options.entries()){
   const result=await run(source);
   if(result.status==='unavailable')throw unavailable();
   const expectedBroken=activity.answers.includes(index);
   if(expectedBroken?result.status!=='error':result.status!=='success')throw Object.assign(invalid(activity.id,'Find-error option '+index+(expectedBroken?' executes successfully instead of failing. A different stdout is not an execution error.':' does not execute successfully but is marked valid. Generate two different working snippets and exactly one failing snippet.')),{choiceSucceeded:expectedBroken&&result.status==='success'});
  }
 }
 for(const task of verification.checks){
  const activity=content.activitySet.items.find(item=>item.id===task.activityId);
  let negativeFailed=false,starterFailed=activity?.kind!=='repair-code';
  for(const test of task.tests){
   const reference=await run(task.reference,test.stdin,task.requirement);
   if(reference.status==='unavailable')throw unavailable();
   if(browserDependency(format.id,reference,task.reference))throw unsupportedBrowserTask(task.activityId);
   if(reference.status==='success'&&!reference.stdout&&test.stdout)throw Object.assign(invalid(task.activityId,
    'The reference prints nothing. Include a concrete call with sample values and produce the required stdout.'),{silentReference:true});
   if(reference.status!=='success'||reference.stdout!==test.stdout)throw invalid(task.activityId,'The reference does not produce exact expected stdout. Check final newlines and input.');
   const negative=await run(task.incorrect,test.stdin,task.requirement);
   if(['unavailable','canceled'].includes(negative.status))throw unavailable();
   negativeFailed ||= negative.status!=='success'||negative.stdout!==test.stdout;
   if(activity?.kind==='repair-code'){
    const starter=await run(activity.starter,test.stdin,task.requirement);
    if(['unavailable','canceled'].includes(starter.status))throw unavailable();
    if(browserDependency(format.id,starter,activity.starter))throw unsupportedBrowserTask(task.activityId);
    starterFailed ||= starter.status!=='success'||starter.stdout!==test.stdout;
   }
  }
  if(!negativeFailed)throw invalid(task.activityId,'The incorrect program PASSED ALL TESTS. Changing quotation style does not change output. Generate a negative program that produces a DIFFERENT output for the provided test.');
  if(!starterFailed)throw Object.assign(invalid(task.activityId,'The repair starter already passes all tests. Generate genuinely broken starter code for this goal.'),{starterAlreadyWorks:true});
 }
}
function applyRuntimeRepair(content,activity,verification,context){
 if(activity.kind==='write-code')for(const item of content.activitySet.items.filter(item=>item.options.length)){
  for(const prompt of [item.prompt,...item.options])assertWriteSolutionHidden({kind:'write-code',prompt},verification);
 }
 const lesson={title:content.title,sections:content.sections,sources:content.sources,practice:{...content.practice,
  activitySet:{version:1,items:content.activitySet.items.map(item=>item.id===activity.id?activity:item)},
  verification:{...content.practice.verification,checks:content.practice.verification.checks.map(check=>check.activityId===activity.id?verification:check)}}};
 return checkedMaterial({lesson},context);
}

async function editWorkingSource(source,context,provider,signal){
 const edit=await provider.respond({...context,lessonTransport:'runtime-cases-v1',runtimeLesson:{phase:'source-edit',facts:{workingSource:source}}},signal);
 signal.throwIfAborted();
 return applySourceEdit(source,edit).code;
}

// At most two general repairs plus one bounded edit to a working Node.js starter.
export async function verifyGeneratedMaterial(content,context,provider,execute,signal){
 const repaired=new Set();
 let editedStarterId;
 const embeddedNode=provider.engine==='embedded'&&['javascript','typescript'].includes(context.runtimeLanguage);
 const errorChoices=usesCompactLesson(context)||context.lessonFormat==='activities-v2'&&Boolean(context.runtimeLanguage);
 if(context.runtimeLanguage==='javascript'&&provider.engine==='embedded'&&context.lessonFormat==='activities-v2'){
  const needsConsole=source=>typeof source==='string'&&(requiresBrowserApi(source)||/\bprocess\s*\.\s*(?:on|once|addListener)\s*\(\s*['"]message['"]/.test(source));
  for(const verification of content.practice.verification?.checks??[]){
   signal.throwIfAborted();
   const activity=content.activitySet.items.find(item=>item.id===verification.activityId);
   if(!activity)continue;
   const replaceStarter=activity.kind==='repair-code'&&needsConsole(activity.starter);
   if(!replaceStarter&&!needsConsole(verification.reference))continue;
   const eventTask=nodeEventTaskFor(activity,verification,context);
   if(!eventTask)continue;
   const replacement=await repairNodeEventActivity(activity,verification,context,provider,execute,signal,eventTask,replaceStarter);
   content=applyRuntimeRepair(content,replacement.activity,replacement.verification,context);
   repaired.add(activity.id);
   if(repaired.size===2)break;
  }
 }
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
   if(error.code!=='MATERIAL_RUNTIME'||!error.activityId)throw error;
   const activity=content.activitySet.items.find(item=>item.id===error.activityId),verification=content.practice.verification.checks.find(item=>item.activityId===error.activityId);
   if(error.starterAlreadyWorks&&embeddedNode&&context.lessonFormat==='activities-v2'&&activity?.kind==='repair-code'&&verification&&
     !editedStarterId&&activity.starter.length<=300&&sourceEditCandidates(activity.starter).length){
    editedStarterId=activity.id;
    const starter=await editWorkingSource(activity.starter,context,provider,signal);
    const explanation=context.learningRequest.locale==='ru'
      ? 'Проверь имена в изменённом фрагменте. После исправления сравни вывод с условием.'
      : 'Check the names in the changed snippet, then compare the output with the task.';
    content=applyRuntimeRepair(content,{...activity,starter,explanation},verification,context);
    continue;
   }
   if(repaired.size>=2||repaired.has(error.activityId)||(error.starterAlreadyWorks&&editedStarterId===activity?.id))throw error;
   const choice=errorChoices&&activity?.kind==='find-error';
   if(!activity||(!verification&&!choice))throw error;
   repaired.add(activity.id);
   const fixedNodeTests=(error.silentReference||error.browserDependency)&&['javascript','typescript'].includes(context.runtimeLanguage);
   const preservePrompt=fixedNodeTests&&(error.silentReference||activity.kind==='write-code'&&!requiresBrowserApi(activity.prompt));
   const duplicatePythonRepair=error.starterAlreadyWorks&&provider.engine==='embedded'&&context.runtimeLanguage==='python'&&
    content.practice.verification.checks.some(check=>check!==verification&&check.reference===verification.reference&&JSON.stringify(check.tests)===JSON.stringify(verification.tests));
   const previous=fixedNodeTests?{prompt:activity.prompt,tests:verification.tests}:duplicatePythonRepair?{prompt:activity.prompt}:{...activity,verification};
   const reason=error.message+(fixedNodeTests?' Keep the original test inputs and outputs. With empty stdin, put an initialized sample object in the program itself. Call the function at top level and print immediately. Do not assume an event variable already exists or wait for process.on, IPC, a timer or a browser event.':'')+
    (duplicatePythonRepair?' The earlier repair repeated the same program and output as the writing task. Create a separate repair exercise within this lesson with a different expected result. State the exact target in the prompt. Its starter must fail that test. Do not include the fixed solution in the prompt.':'');
   let choiceEdit;
   if(choice&&error.choiceSucceeded&&provider.engine==='embedded'){
    if(context.runtimeLanguage==='python'){
     choiceEdit=activity.options.find((source,index)=>!activity.answers.includes(index)&&sourceEditCandidates(source).length);
    }else if(['javascript','typescript'].includes(context.runtimeLanguage)){
     const workingSource=activity.options[activity.answers[0]];
     if(workingSource.length<=300&&sourceEditCandidates(workingSource).length)choiceEdit=workingSource;
    }
   }
   const standaloneNodeRepair=fixedNodeTests&&provider.engine==='embedded'&&!requiresBrowserApi(activity.prompt)&&
    verification.tests.length===1&&verification.tests[0].stdin===''&&verification.tests[0].stdout.trim()&&
    activity.prompt.length+verification.tests[0].stdout.length<=575;
   let response;
   if(choiceEdit){
    const code=await editWorkingSource(choiceEdit,context,provider,signal);
    response={activity:{...activity,options:activity.options.map((source,index)=>activity.answers.includes(index)?code:source)},verification:null};
   }else if(standaloneNodeRepair)response=await repairStandaloneNodeSource(activity,verification,context,provider,execute,signal);
   else response=await provider.respond({...context,activityDraft:{id:activity.id,kind:activity.kind,previous,reason},
    ...(duplicatePythonRepair?{recentExercises:content.activitySet.items.filter(item=>item.kind==='write-code').map(({kind,prompt})=>({kind,prompt}))}:{})},signal);
   if(response?.activity?.id!==activity.id||response.activity.kind!==activity.kind||(choice?response.verification!==null:response.verification?.activityId!==activity.id))throw new Error('Invalid runtime correction');
   if(duplicatePythonRepair&&Array.isArray(response.verification.tests)&&JSON.stringify(response.verification.tests.map(test=>test?.stdout))===JSON.stringify(verification.tests.map(test=>test.stdout)))throw new Error('Corrected repair repeats the writing goal');
   const proposedCheck=fixedNodeTests?{...response.verification,tests:verification.tests}:response.verification;
   const replacementCheck = !choice && provider.engine === 'embedded' && context.lessonFormat === 'activities-v2' &&
    ['javascript','typescript','python'].includes(context.runtimeLanguage)
    ? withIndependentNegativeProbe(proposedCheck,context.runtimeLanguage) : proposedCheck;
   const fixedActivity=preservePrompt&&!standaloneNodeRepair?{...response.activity,prompt:activity.prompt}:response.activity;
   content=applyRuntimeRepair(content,fixedActivity,replacementCheck,context);
  }
 }
}

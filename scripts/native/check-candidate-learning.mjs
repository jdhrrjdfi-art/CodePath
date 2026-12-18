// Explicit local QA only. Does not write app/model selection or download resources.
import {createConnection} from 'node:net';import {randomUUID} from 'node:crypto';import {readFile,writeFile,open} from 'node:fs/promises';import {existsSync} from 'node:fs';import path from 'node:path';import {pathToFileURL} from 'node:url';import {execFile} from 'node:child_process';import {promisify} from 'node:util';
const project=process.cwd(),arg=name=>process.argv.includes(name)?process.argv[process.argv.indexOf(name)+1]:undefined;
if(!process.argv.includes('--run-local-model'))throw Error('Explicit --run-local-model required');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function portClosed(port){return new Promise((resolve,reject)=>{const s=createConnection({host:'127.0.0.1',port});const finish=error=>{s.destroy();error?reject(error):resolve();};s.setTimeout(1200,()=>finish(Error('Unknown site state; no inference')));s.once('connect',()=>finish(Error('CodePath is running; stop its server before offline model QA')));s.once('error',e=>finish(e.code==='ECONNREFUSED'?null:Error('Unknown site state; no inference')));});}
async function siteOffline(){await Promise.all([portClosed(8787),portClosed(5173)]);}
await siteOffline();
if(process.platform!=='win32')throw Error('This installed-model proof is Windows-only');
const {stdout}=await promisify(execFile)('powershell.exe',['-NoProfile','-Command',"@(Get-Process -Name llama-server -ErrorAction SilentlyContinue).Count"],{windowsHide:true});if(stdout.trim()!=='0')throw Error('Another native model is running; no inference');
const imported=async name=>import(pathToFileURL(path.join(project,name)));
const [{workspaceDirectory},{EmbeddedProvider,verifyEmbeddedBundle},{verifyConnection},{ExecutionProxy},{GenerationJobs},{dynamicContext,validateGeneratedCurriculum},{normalizedLanguage}]=await Promise.all([imported('scripts/workspace-paths.mjs'),imported('server/embedded-provider.mjs'),imported('server/connection-check.mjs'),imported('server/execution-proxy.mjs'),imported('server/generation-jobs.mjs'),imported('src/content/dynamic-contract.mjs'),imported('src/content/execution-contract.mjs')]);
const {loadLocalPythonCheck}=await imported('server/local-lesson-check.mjs');
const catalog=JSON.parse(await readFile(path.join(project,'server/model-candidates.pending.json'),'utf8')),resources=workspaceDirectory(project,'resources');
const selected=arg('--model');if(!selected||!catalog.some(m=>m.id===selected&&m.platform==='windows-x64'))throw Error('Explicit candidate model required');
const models=catalog.filter(m=>m.platform==='windows-x64'&&m.id===selected).map(m=>({...m,root:['-vulkan','-cuda',''].map(s=>path.join(resources,'candidate-windows-'+m.id+s)).find(p=>existsSync(path.join(p,'bundle.json')))})).filter(m=>m.root);
if(!models.length)throw Error('No installed models found; nothing will be downloaded');
const file=arg('--report')??'C:/Windows/Temp/codepath-offline-catalog-'+randomUUID().slice(0,8)+'.json';await(await open(file,'wx')).close();
const report={at:new Date().toISOString(),synthetic:true,cloudRequests:0,selectedModelChanged:false,downloaded:false,qualityAccepted:false,samples:[]};const save=()=>writeFile(file,JSON.stringify(report,null,2));
const worker=new ExecutionProxy({endpoint:process.env.CODEPATH_EXECUTION_ENDPOINT,credential:process.env.CODEPATH_EXECUTION_CREDENTIAL});const runtimes=await worker.catalog();if(!Array.isArray(runtimes)||runtimes.length!==20)throw Error('Unexpected worker registry');
for(const model of models){await siteOffline();const sample={modelId:model.id,connection:false,subjects:[],qualityAccepted:false};report.samples.push(sample);let provider,jobs,busy=false;
 try{provider=new EmbeddedProvider({resourceRoot:model.root,verifyBundle:root=>verifyEmbeddedBundle(root,catalog)});await verifyConnection(provider);sample.connection=true;
  jobs=new GenerationJobs({provider,execution:worker,loadLocalPythonCheck,timeoutMs:180000,acquire:()=>{if(busy)throw Error('Overlapping QA jobs');busy=true;return()=>{busy=false;};}});
  const run=async input=>{await siteOffline();const context=dynamicContext(input),language=normalizedLanguage(input.learningRequest.subject.title);if(input.intent==='curriculum-material'&&input.learningRequest.subject.kind==='language'&&language.known&&runtimes.some(x=>x.id===language.id&&x.available))context.runtimeLanguage=language.id;
   const id=randomUUID(),owner=randomUUID(),began=Date.now();jobs.create(id,owner,context);const deadline=Date.now()+190000;let job;
   try{while(Date.now()<deadline){await siteOffline();job=jobs.get(id,owner);if(['generated','failed','cancelled'].includes(job.state))break;await delay(250);}if(!job||!['generated','failed','cancelled'].includes(job.state))throw Error('Observation incomplete; no retry');return {ms:Date.now()-began,...job};}finally{jobs.cancel(id,owner);}};
  for(const subject of [{kind:'language',key:'python',title:'Python'},{kind:'language',key:'javascript',title:'JavaScript'},{kind:'topic',key:'course:computer-science',title:'Основы информатики'}]){
   const result={subject,passed:false};sample.subjects.push(result);const input={intent:'curriculum-plan',planFormat:'ten-lessons-v1',consent:true,question:'Создай программу обучения',languageId:'dynamic',completedLessonIds:[],learningRequest:{subject,goal:subject.kind==='topic'?'Логика, алгоритмы и устройство компьютера':'Писать простые программы на '+subject.title,level:'beginner',style:'examples',locale:'ru'},revisionNote:'',curriculum:null,nodeId:null,lessonFormat:'activities-v2'};
   try{result.plan=await run(input);if(result.plan.state!=='generated')throw Error(result.plan.error??'Plan rejected');const curriculum=validateGeneratedCurriculum(result.plan.result.content,'ten-lessons-v1');const node=curriculum.nodes.find(n=>!n.prerequisites.length);if(!node)throw Error('No initial lesson');result.lesson=await run({...input,intent:'curriculum-material',curriculum,nodeId:node.id});if(result.lesson.state!=='generated')throw Error(result.lesson.error??'Lesson rejected');result.assessment=result.lesson.result.executionValidation?'actual-execution':'model-assessment';result.passed=true;}catch(error){result.error=error.message;}
   await save();console.log(JSON.stringify({model:model.id,subject:subject.title,passed:result.passed,error:result.error,assessment:result.assessment}));
  }
 }catch(error){sample.error=error.message;}
 finally{jobs?.dispose();provider?.dispose();if(provider)await provider.whenStopped();await save();}
}
report.pipelinePassed=report.samples.every(s=>s.connection&&s.subjects.length===3&&s.subjects.every(r=>r.passed));await save();console.log(JSON.stringify({file,pipelinePassed:report.pipelinePassed,qualityAccepted:false,note:'Independent review of prose and keys still required'}));if(!report.pipelinePassed)process.exitCode=2;

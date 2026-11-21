import assert from 'node:assert/strict';
import {writeFile,access} from 'node:fs/promises';
import {executionLanguages} from '../../src/content/execution-contract.mjs';
import {executionExamples} from '../../src/content/execution-examples.mjs';
import {stdinExamples,loops,flood} from './execution-scenarios.mjs';
const base=process.env.CODEPATH_VERIFY_BASE??'http://127.0.0.1:8787',origin='http://127.0.0.1:5173';
assert.match(base,/^http:\/\/127\.0\.0\.1:\d{4,5}$/);
const reportPath=process.env.CODEPATH_VERIFY_REPORT;if(!reportPath)throw Error('Set a new private report path');try{await access(reportPath);throw Error('Report already exists');}catch(error){if(error.code!=='ENOENT')throw error;}
const catalog=await fetch(base+'/api/tutor/executions').then(response=>response.json());
assert.equal(catalog.languages.length,20);
const headers={Origin:origin,'Content-Type':'application/json','X-CodePath-Session':catalog.session};
const selected=(process.env.CODEPATH_VERIFY_LANGUAGES??executionLanguages.map(item=>item.id).join(',')).split(',');assert.ok(selected.length&&selected.every(id=>executionLanguages.some(item=>item.id===id)));
const onlyCases=process.env.CODEPATH_VERIFY_CASES?.split(',');assert.ok(!onlyCases||onlyCases.length&&onlyCases.every(name=>['correct','wrong','stdin','syntax','outputLimit','cancel','timeout'].includes(name))); 
const active=new Map(),report={started:new Date().toISOString(),kind:'real-http-execution',modelCalls:0,results:[]};
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function request(method,path,input,receipt){const response=await fetch(base+path,{method,headers:{...headers,...(receipt?{'X-Execution-Receipt':receipt}:{})},signal:AbortSignal.timeout(15000),...(input?{body:JSON.stringify(input)}:{})});if(!response.ok)throw Error('Execution HTTP '+response.status);return response.json();}
async function run(language,source,stdin='',cancel=false){
 const created=await request('POST','/api/tutor/executions',{language:language.id,entry:language.entry,files:{[language.entry]:source},stdin});assert.match(created.id,/^[a-f0-9-]{36}$/);assert.match(created.receipt,/^[a-f0-9-]{72}$/);
 const path='/api/tutor/executions/'+created.id;active.set(path,created.receipt);const began=Date.now();let canceled=false;
 try{while(Date.now()-began<80000){if(cancel&&!canceled&&Date.now()-began>=1000){await request('DELETE',path,null,created.receipt);canceled=true;}
  const job=await request('GET',path,null,created.receipt);if(job.state==='canceled')return {status:'canceled',stdout:''};if(['completed','failed'].includes(job.state)){assert.ok(job.result);return job.result;}assert.ok(['queued','running'].includes(job.state));await pause(150);
 }throw Error('Observation deadline; no duplicate job submitted');}
 finally{await request('DELETE',path,null,created.receipt).catch(()=>{});active.delete(path);}
}
try{for(const language of executionLanguages.filter(item=>selected.includes(item.id))){
 assert.ok(catalog.languages.find(item=>item.id===language.id)?.available,'Unavailable '+language.id);const row={language:language.id,cases:{}};
 for(const [name,source,stdin]of [['correct',executionExamples[language.id],''],['wrong',executionExamples[language.id].replaceAll('2','3'),''],['stdin',stdinExamples[language.id],'hello\n'],['syntax',language.id==='php'?'<?php function {':'@@@ broken syntax @@@',''],['outputLimit',flood[language.id],''],['cancel',loops[language.id],''],['timeout',loops[language.id],'']]){
  if(onlyCases&&!onlyCases.includes(name))continue;
  const result=await run(language,source,stdin,name==='cancel');const passed=name==='correct'?result.status==='success'&&result.stdout==='2\n':name==='wrong'?result.status==='success'&&result.stdout==='3\n'&&result.stdout!=='2\n':name==='stdin'?result.status==='success'&&result.stdout==='hello\n':name==='syntax'?result.status==='error':name==='outputLimit'?result.status==='output-limit':name==='cancel'?result.status==='canceled':result.status==='timeout';row.cases[name]={passed,status:result.status,stdout:result.stdout?.slice(0,100),stderr:result.stderr?.slice(0,500)};
 }
 row.passed=Object.values(row.cases).every(item=>item.passed);report.results.push(row);await writeFile(reportPath,JSON.stringify(report,null,2));console.log(JSON.stringify({language:language.id,passed:row.passed,failed:Object.entries(row.cases).filter(([,value])=>!value.passed).map(([name])=>name)}));
 }
 report.passed=report.results.length===selected.length&&report.results.every(row=>row.passed);if(!report.passed)process.exitCode=1;
}finally{for(const [path,receipt]of active)await request('DELETE',path,null,receipt).catch(()=>{});report.finished=new Date().toISOString();await writeFile(reportPath,JSON.stringify(report,null,2));}

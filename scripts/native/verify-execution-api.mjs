import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
const base=process.env.CODEPATH_VERIFY_BASE??'http://127.0.0.1:8787';
if(!/^http:\/\/127\.0\.0\.1:\d{4,5}$/.test(base))throw new Error('Use a local private app endpoint');
const origin=process.env.CODEPATH_VERIFY_ORIGIN??'http://127.0.0.1:5173';
const catalog=await fetch(base+'/api/tutor/executions').then(r=>r.json());
assert.equal(catalog.languages.filter(x=>x.available).length,20);
const headers={Origin:origin,'Content-Type':'application/json','X-CodePath-Session':catalog.session};
async function request(method,path,body,receipt){
 const response=await fetch(base+path,{method,signal:AbortSignal.timeout(15000),headers:{...headers,...(receipt?{'X-Execution-Receipt':receipt}:{})},...(body?{body:JSON.stringify(body)}:{})});
 assert.ok(response.ok,'HTTP '+response.status);return response.json();
}
const results=[];
for(const language of ['python','javascript']){
 const entry=language==='python'?'main.py':'main.js';
 const source=language==='python'?'x = 3\ny = x * 2\nprint(y)':'let x = 3;\nlet y = x * 2;\nconsole.log(y);';
 const job=await request('POST','/api/tutor/debuggers',{project:{language,entry,files:{[entry]:source},stdin:''},breakpoints:[2]});
 const path='/api/tutor/debuggers/'+job.id;
 async function until(predicate){const end=Date.now()+30000;while(Date.now()<end){const state=await request('GET',path,null,job.receipt);if(predicate(state))return state;await new Promise(resolve=>setTimeout(resolve,200));}throw new Error('Debugger observation timeout');}
 try{
   let paused=await until(state=>['paused','terminated'].includes(state.state));assert.equal(paused.state,'paused',paused.error);
   // Both debuggers initially pause at entry, before executing the first line.
   if(paused.frames[0]?.line===1){const version=paused.version;await request('POST',path,{command:'continue'},job.receipt);paused=await until(state=>state.version>version&&['paused','terminated'].includes(state.state));}
   assert.equal(paused.state,'paused',paused.error);assert.equal(paused.frames[0]?.line,2);
   assert.ok(paused.frames.some(frame=>frame.variables.some(variable=>variable.name==='x'&&variable.value==='3')));
   const rejected=await fetch(base+path,{headers});assert.equal(rejected.status,400);
   await request('POST',path,{command:'continue'},job.receipt);
   const finished=await until(state=>state.state==='terminated');assert.equal(finished.stdout.trim(),'6');
   results.push({language,breakpoint:2,x:3,stdout:finished.stdout.trim(),passed:true});
 }finally{await request('DELETE',path,null,job.receipt);}
}
const report={at:new Date().toISOString(),installed:20,results};
if(process.env.CODEPATH_VERIFY_REPORT)await writeFile(process.env.CODEPATH_VERIFY_REPORT,JSON.stringify(report,null,2),{flag:'wx'});
console.log(JSON.stringify(report));

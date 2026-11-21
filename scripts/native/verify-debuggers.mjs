import { writeFileSync } from 'node:fs';
import { DockerExecution } from '../../server/docker-execution.mjs';
import { Debuggers } from '../../server/debuggers.mjs';
const adapter=new DockerExecution();await adapter.catalog();const manager=new Debuggers(adapter),results=[];
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const sources={python:'def twice(value):\n    result = value * 2\n    return result\nx = 3\ny = twice(x)\nprint(y)\n',javascript:'function twice(value) {\n  const result = value * 2;\n  return result;\n}\nconst x = 3;\nconst y = twice(x);\nconsole.log(y);\n'};
async function wait(job,predicate){const deadline=Date.now()+20000;let state;while(Date.now()<deadline){state=manager.read('synthetic',job.id,job.receipt);if(predicate(state))return state;await sleep(100);}throw new Error('Debugger wait timed out: '+JSON.stringify(state));}
try{
 for(const [language,source]of Object.entries(sources)){
  const entry=language==='python'?'src/main.py':'src/main.js';
  const main=language==='python'?source.replace('result = value * 2','from helper import offset; result = value * 2 + offset'):source.replace('const result = value * 2;','const result = value * 2 + require("./helper").offset;');
  const helper=language==='python'?'src/helper.py':'src/helper.js';
  const job=manager.create('synthetic',{project:{language,entry,files:{[entry]:main,[helper]:language==='python'?'offset = 0':'exports.offset=0;'},stdin:''},breakpoints:[language==='python'?5:6]});
  try{
   const first=await wait(job,state=>state.state==='paused'||state.state==='terminated');
   if(first.state!=='paused')throw new Error('Debugger did not pause: '+JSON.stringify(first));
   manager.command('synthetic',job.id,job.receipt,{command:'next'});
   const stepped=await wait(job,state=>state.version>first.version+1&&state.state==='paused');
   if(stepped.frames[0].line<=first.frames[0].line)throw new Error('Step over did not advance the actual program');
   let atCall=stepped;
   if(stepped.frames[0].line!==(language==='python'?5:6)){
    manager.command('synthetic',job.id,job.receipt,{command:'continue'});
    atCall=await wait(job,state=>state.version>stepped.version+1&&state.state==='paused');
   }
   if(!atCall.frames.some(frame=>frame.line===(language==='python'?5:6)))throw new Error('Breakpoint not reached');
   const x=atCall.frames[0].variables.find(item=>item.name==='x');if(x?.value!=='3')throw new Error('Live variable x is not 3: '+JSON.stringify(atCall));
   manager.command('synthetic',job.id,job.receipt,{command:'stepIn'});
   const inside=await wait(job,state=>state.version>atCall.version+1&&state.state==='paused');
   if(!inside.frames.some(frame=>frame.name==='twice')||inside.frames.length<2)throw new Error('Step into did not expose a live call stack: '+JSON.stringify(inside));
   manager.command('synthetic',job.id,job.receipt,{command:'stepOut'});
   const outside=await wait(job,state=>state.version>inside.version+1&&state.state==='paused');
   if(outside.frames[0].name==='twice')throw new Error('Step out did not leave the called function');
   manager.command('synthetic',job.id,job.receipt,{command:'continue'});
   const done=await wait(job,state=>state.state==='terminated');
   if(done.stdout!=='6\n')throw new Error('Actual debugged output was incorrect: '+JSON.stringify(done));
   results.push({language,passed:true,entry:first.frames[0]?.line,breakpoint:atCall.frames[0]?.line,inside:inside.frames.map(frame=>({name:frame.name,line:frame.line})),outside:outside.frames[0]?.line,stdout:done.stdout});
  }catch(error){results.push({language,passed:false,error:error.message});manager.cancel('synthetic',job.id,job.receipt);}
  await sleep(500);
 }
}finally{manager.close();}
writeFileSync('debugger-verification.json',JSON.stringify({at:new Date().toISOString(),results},null,2)+'\n',{mode:0o600});
console.log(JSON.stringify(results));if(results.some(item=>!item.passed))process.exitCode=1;

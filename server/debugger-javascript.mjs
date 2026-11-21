import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import path from 'node:path';
const marker=process.env.CP_DEBUG_MARKER,entry=path.resolve(process.env.CP_ENTRY);
let child=null,socket=null,stdout='',stderr='',bytes=0,nextId=0,started=false,closed=false;
const pending=new Map(),scripts=new Map();let breakpointIds=[];
const emit=(state,extra={})=>process.stdout.write(marker+JSON.stringify({state,stdout,stderr,...extra})+'\n');
const stop=()=>{if(closed)return;closed=true;socket?.close();child?.kill('SIGKILL');setTimeout(()=>process.exit(0),50);};
const append=(kind,data)=>{bytes+=data.length;if(bytes>65536){emit('terminated',{reason:'output-limit',frames:[]});stop();return;}if(kind==='stdout')stdout+=data.toString();else stderr+=data.toString();};
function post(method,params={}){return new Promise((resolve,reject)=>{
 const id=++nextId,timer=setTimeout(()=>{pending.delete(id);reject(new Error('Debugger response timeout'));},5000);
 pending.set(id,{resolve:value=>{clearTimeout(timer);resolve(value);},reject:error=>{clearTimeout(timer);reject(error);}});
 socket.send(JSON.stringify({id,method,params}));
});}
async function breakpoints(lines){
 for(const breakpointId of breakpointIds)await post('Debugger.removeBreakpoint',{breakpointId});breakpointIds=[];
 for(const line of lines){const result=await post('Debugger.setBreakpointByUrl',{url:'file://'+entry,lineNumber:line-1});breakpointIds.push(result.breakpointId);}
}
async function paused(params){
 const frames=[];
 for(const frame of params.callFrames){
  const url=frame.url||scripts.get(frame.location.scriptId)||'';
  if(!url.startsWith('file:///workspace/')&&!url.startsWith('/workspace/'))continue;
  const variables=[],names=new Set();
  for(const scope of frame.scopeChain){
   if(!['local','script','closure'].includes(scope.type)||variables.length>=12)continue;
   const props=await post('Runtime.getProperties',{objectId:scope.object.objectId,ownProperties:true,generatePreview:false});
   for(const prop of props.result??[]){
    if(names.has(prop.name)||['require','exports','module','__filename','__dirname'].includes(prop.name)||!prop.value||variables.length>=12)continue;
    names.add(prop.name);variables.push({name:prop.name,type:prop.value.type,value:String(prop.value.description??prop.value.value??prop.value.type).slice(0,160)});
   }
  }
  frames.push({file:url.replace(/^file:\/\/\/workspace\/|^\/workspace\//,''),line:frame.location.lineNumber+1,name:frame.functionName||'<module>',variables});
  if(frames.length===20)break;
 }
 emit('paused',{reason:params.reason,frames});
}
async function start(config){
 if(started)return;started=true;
 const endpoint=new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(new Error('Inspector did not start')),5000);
  child=spawn(process.execPath,['--inspect-brk=127.0.0.1:0',entry],{stdio:['pipe','pipe','pipe'],shell:false});
  child.stdout.on('data',data=>append('stdout',data));
  child.stderr.on('data',data=>{
   const text=data.toString(),match=text.match(/ws:\/\/127\.0\.0\.1:\d+\/[a-f0-9-]+/);
   if(match){clearTimeout(timer);resolve(match[0]);return;}
   if(text.includes('Waiting for the debugger to disconnect')){socket?.close();return;}
   if(text.includes('Debugger attached')||text.includes('For help, see:'))return;
   append('stderr',data);
  });
  child.once('error',reject);child.once('exit',code=>{emit('terminated',{reason:code===0?'completed':'error',frames:[]});stop();});
  child.stdin.on('error',()=>{});child.stdin.end(config.stdin??'');
 });
 socket=new WebSocket(await endpoint);
 await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true});});
 socket.addEventListener('message',event=>{
  const message=JSON.parse(String(event.data));
  if(message.id){const request=pending.get(message.id);pending.delete(message.id);if(request)message.error?request.reject(new Error('Inspector rejected command')):request.resolve(message.result);}
  else if(message.method==='Debugger.scriptParsed')scripts.set(message.params.scriptId,message.params.url);
  else if(message.method==='Debugger.paused')void paused(message.params).catch(error=>{emit('terminated',{reason:'error',error:error.message,frames:[]});stop();});
 });
 await post('Runtime.enable');await post('Debugger.enable');await post('Debugger.setPauseOnExceptions',{state:'uncaught'});
 await breakpoints(config.breakpoints??[]);await post('Runtime.runIfWaitingForDebugger');
}
for await(const line of createInterface({input:process.stdin,crlfDelay:Infinity})){
 try{
  const input=JSON.parse(line);
  if(input.command==='start'){await start(input);continue;}
  if(input.command==='stop'){stop();break;}
  if(input.command==='breakpoints'){await breakpoints(input.lines??[]);continue;}
  const method={continue:'Debugger.resume',next:'Debugger.stepOver',stepIn:'Debugger.stepInto',stepOut:'Debugger.stepOut'}[input.command];
  if(method){emit('running');await post(method);}
 }catch(error){emit('terminated',{reason:'error',error:error.message,frames:[]});stop();}
}
stop();

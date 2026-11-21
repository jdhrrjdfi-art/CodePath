import { spawn } from 'node:child_process';
import { request } from 'node:http';
import {createConnection} from 'node:net';
import {setTimeout as sleep} from 'node:timers/promises';
import {superviseTunnel} from './tunnel-supervisor.mjs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import config from '../server/accounts-config.json' with { type:'json' };

function probe(){return new Promise(resolve=>{
  const call=request({host:'127.0.0.1',port:18788,path:'/api/accounts/config',headers:{Host:'127.0.0.1:5173'},timeout:1200},response=>{
    let body='';response.setEncoding('utf8');response.on('error',()=>resolve(false));response.on('aborted',()=>resolve(false));response.on('data',chunk=>{body+=chunk;if(body.length>4000)call.destroy();});response.on('end',()=>{try{resolve(response.statusCode===200&&JSON.parse(body).clientId===config.localClientId);}catch{resolve(false);}});
  });call.on('timeout',()=>call.destroy());call.on('error',()=>resolve(false));call.end();
});}
function executionProbe(){return new Promise(resolve=>{
 const socket=createConnection({host:'127.0.0.1',port:18789});socket.setTimeout(800);
 const finish=value=>{socket.destroy();resolve(value);};
 socket.once('connect',()=>finish(true));socket.once('error',()=>finish(false));socket.once('timeout',()=>finish(false));
});}
export async function openAccountsTunnel({signal,spawnProcess=spawn,accountProbe=probe,workerProbe=executionProbe,pause=(ms,signal)=>sleep(ms,undefined,{signal})}={}){
  signal?.throwIfAborted();
  const [accountsReady,workerReady]=await Promise.all([accountProbe(),workerProbe()]);
  if(accountsReady&&workerReady)return null;
  signal?.throwIfAborted();
  const ssh=process.platform==='win32'?path.join(process.env.WINDIR||'C:\\Windows','System32','OpenSSH','ssh.exe'):'ssh';
  const forwards=[...(!accountsReady?['-L','127.0.0.1:18788:127.0.0.1:8788']:[]),...(!workerReady?['-L','127.0.0.1:18789:127.0.0.1:8789']:[])];
  const child=spawnProcess(ssh,['-N','-o','BatchMode=yes','-o','ExitOnForwardFailure=yes','-o','ServerAliveInterval=15','-o','ServerAliveCountMax=3','-o','ConnectTimeout=15',...forwards,process.env.CODEPATH_ACCOUNT_SSH_HOST||'codepath-firstvds'],{stdio:['ignore','ignore','inherit'],windowsHide:true});
  let ended=false;child.on('exit',()=>{ended=true;});child.on('error',()=>{ended=true;});
  let stopped=false;const stop=()=>{if(!stopped){stopped=true;child.kill();}};
  signal?.addEventListener('abort',stop,{once:true});
  try{for(let i=0;i<30;i++){
    signal?.throwIfAborted();
    if(ended)throw new Error('SSH connection failed');
    const [accounts,worker]=await Promise.all([accountProbe(),workerProbe()]);
    signal?.throwIfAborted();
    if(accounts&&worker)return child;
    await pause(500,signal);
  }throw new Error('Private services did not respond through SSH');}
  catch(error){stop();throw error;}
  finally{signal?.removeEventListener('abort',stop);}
}
export function startAccountsTunnel(){
 return superviseTunnel({connect:openAccountsTunnel,healthy:async()=>{const status=await Promise.all([probe(),executionProbe()]);return status.every(Boolean);},log:state=>console.log('CodePath private connection '+state)});
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
  try{
    const tunnel=startAccountsTunnel();
    for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>tunnel.kill());
    await tunnel.done;
  }catch{console.error('Could not connect to CodePath accounts - check SSH access and the account service');process.exitCode=1;}
}

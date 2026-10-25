import { spawn } from 'node:child_process';
import { request } from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import config from '../server/accounts-config.json' with { type:'json' };

function probe(){return new Promise(resolve=>{
  const call=request({host:'127.0.0.1',port:18788,path:'/api/accounts/config',headers:{Host:'127.0.0.1:5173'},timeout:1200},response=>{
    let body='';response.setEncoding('utf8');response.on('data',chunk=>{body+=chunk;if(body.length>4000)call.destroy();});response.on('end',()=>{try{resolve(response.statusCode===200&&JSON.parse(body).clientId===config.localClientId);}catch{resolve(false);}});
  });call.on('timeout',()=>call.destroy());call.on('error',()=>resolve(false));call.end();
});}
export async function openAccountsTunnel(){
  if(await probe())return null;
  const ssh=process.platform==='win32'?path.join(process.env.WINDIR||'C:\\Windows','System32','OpenSSH','ssh.exe'):'ssh';
  const child=spawn(ssh,['-N','-o','BatchMode=yes','-o','ExitOnForwardFailure=yes','-o','ServerAliveInterval=30','-o','ServerAliveCountMax=3','-o','ConnectTimeout=15','-L','127.0.0.1:18788:127.0.0.1:8788',process.env.CODEPATH_ACCOUNT_SSH_HOST||'codepath-firstvds'],{stdio:['ignore','ignore','inherit'],windowsHide:true});
  let ended=false;child.on('exit',()=>{ended=true;});child.on('error',()=>{ended=true;});
  for(let i=0;i<30;i++){
    if(ended)throw new Error('SSH connection failed - check your SSH key and server access');
    if(await probe())return child;
    await new Promise(resolve=>setTimeout(resolve,500));
  }
  child.kill();throw new Error('Account service did not respond through SSH');
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
  try{
    const tunnel=await openAccountsTunnel();
    console.log('CodePath account connection ready');
    if(tunnel){tunnel.on('exit',code=>{process.exitCode=code??1;});for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>tunnel.kill());}
  }catch{console.error('Could not connect to CodePath accounts - check SSH access and the account service');process.exitCode=1;}
}

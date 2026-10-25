import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { openAccountsTunnel } from './accounts-tunnel.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const children=[];
let closing=false;
function stop(){if(closing)return;closing=true;for(const child of children)child.kill();}
try{
  const tunnel=await openAccountsTunnel();if(tunnel)children.push(tunnel);
  const environment={...process.env,CODEPATH_ACCOUNTS_PROXY:'http://127.0.0.1:18788'};
  for(const args of [['--env-file-if-exists=.env','server/index.mjs'],['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5173','--strictPort']]){
    const child=spawn(process.execPath,args,{cwd:root,env:environment,stdio:'inherit',windowsHide:true});children.push(child);
    child.on('error',()=>{console.error('CodePath process could not start');stop();process.exitCode=1;});
    child.on('exit',code=>{if(!closing){stop();process.exitCode=code??1;}});
  }
  tunnel?.on('exit',()=>{if(!closing){console.error('Account connection closed');stop();process.exitCode=1;}});
  for(const signal of ['SIGINT','SIGTERM'])process.once(signal,stop);
}catch{console.error('Could not start CodePath - check SSH access and available local ports');stop();process.exitCode=1;}

import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, mkdir, writeFile, chmod, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { validateExecution, executionLanguages } from '../src/content/execution-contract.mjs';
import { runtimeDefinitions } from './execution-runtimes.mjs';
const exec = promisify(execFile);
export async function prepareExecutionDirectory(job){
  const root=await mkdtemp(path.join(tmpdir(),'codepath-execution-')),directory=path.join(root,'workspace');
  try{
    await mkdir(directory,{mode:0o777});await chmod(directory,0o777);
    for(const folder of job.folders){const target=path.join(directory,folder);await mkdir(target,{recursive:true,mode:0o777});await chmod(target,0o777);}
    for(const [filename,source]of Object.entries(job.files)){
      const target=path.join(directory,filename);await mkdir(path.dirname(target),{recursive:true,mode:0o777});await chmod(path.dirname(target),0o777);await writeFile(target,source,{mode:0o666});await chmod(target,0o666);
    }
    return {root,directory};
  }catch(error){await removeExecutionDirectory(root);throw error;}
}
export async function removeExecutionDirectory(root){
  const absolute=path.resolve(root),parent=path.resolve(tmpdir());
  if(path.dirname(absolute)!==parent||!path.basename(absolute).startsWith('codepath-execution-'))throw new Error('Unsafe execution cleanup');
  await rm(absolute,{recursive:true,force:true});
}
export function containerArguments({name,directory,image,entry,command}) {
  if(!/^cp-exec-[a-f0-9-]{36}$/.test(name))throw new Error('Invalid container identity');
  return ['run','--rm','-i','--name',name,'--pull=never','--network=none','--ipc=none','--cgroupns=private',
    '--user=65534:65534','--cap-drop=ALL','--security-opt=no-new-privileges','--read-only',
    '--memory=512m','--memory-swap=512m','--cpus=0.75','--pids-limit=64','--ulimit=nofile=1024:1024','--ulimit=core=0:0','--log-driver=none',
    '--tmpfs=/tmp:rw,exec,nosuid,nodev,size=256m,mode=1777','--mount',`type=bind,src=${directory},dst=/workspace`,
    '--workdir=/workspace','--env','HOME=/tmp','--env','TMPDIR=/tmp','--env','GOCACHE=/tmp/go-cache','--env','GOPROXY=off',
    '--env','DOTNET_CLI_HOME=/tmp','--env','DOTNET_SKIP_FIRST_TIME_EXPERIENCE=1','--env','DOTNET_NOLOGO=1',
    '--env','DOTNET_CLI_TELEMETRY_OPTOUT=1','--env','PYTHONDONTWRITEBYTECODE=1',
    '--env','ERL_FLAGS=+S 1:1 +SDcpu 1 +SDio 1 +A 1','--env','MSBuildEnableWorkloadResolver=false',
    '--env','JAVA_TOOL_OPTIONS=-XX:MaxRAMPercentage=40 -XX:ReservedCodeCacheSize=64m -XX:ActiveProcessorCount=1',
    '--env','CP_ENTRY=./'+entry,'--env','CP_CLASS='+entry.replace(/\.java$/,'').replaceAll('/','.'),
    '--entrypoint=/bin/sh',image,'-c',command];
}
export class DockerExecution {
  constructor({docker='docker',platform=process.platform,timeoutMs=30000,spawnProcess=spawn,execute=exec}={}){Object.assign(this,{docker,platform,timeoutMs,spawnProcess,execute});this.images=new Map();this.slot=Promise.resolve();}
  async acquire(signal){
    const previous=this.slot;let release;this.slot=new Promise(resolve=>{release=resolve;});await previous;
    try{signal.throwIfAborted();}catch(error){release();throw error;}
    let freed=false;return ()=>{if(!freed){freed=true;release();}};
  }
  async catalog(){
    const results=[];
    for(const language of executionLanguages){
      let image=null;
      if(this.platform==='linux')try{
        const result=await this.execute(this.docker,['image','inspect','--format','{{.Id}}',runtimeDefinitions[language.id].image],{timeout:5000,maxBuffer:4096});
        if(/^sha256:[a-f0-9]{64}$/.test(result.stdout.trim()))image=result.stdout.trim();
      }catch{}
      if(image)this.images.set(language.id,image);else this.images.delete(language.id);
      results.push({...language,available:Boolean(image),debugger:false});
    }
    return results;
  }
  async run(input,signal,onStart=()=>{}){
    const job=validateExecution(input);signal.throwIfAborted();
    const image=this.images.get(job.language);
    if(this.platform!=='linux'||!image)throw new Error('Isolated runtime is not installed');
    const release=await this.acquire(signal);let prepared;
    const name='cp-exec-'+randomUUID();
    try{
      onStart();
      prepared=await prepareExecutionDirectory(job);const {directory}=prepared;
      signal.throwIfAborted();
      return await new Promise((resolve,reject)=>{
        const stdout=[],stderr=[];let bytes=0,reason=null;
        const child=this.spawnProcess(this.docker,containerArguments({name,directory,image,entry:job.entry,command:runtimeDefinitions[job.language].command}),{stdio:['pipe','pipe','pipe'],windowsHide:true,shell:false});
        const kill=()=>{child.kill();void this.execute(this.docker,['rm','-f',name],{timeout:5000,maxBuffer:4096}).catch(()=>{});};
        const cancel=()=>{reason='canceled';kill();};
        const timer=setTimeout(()=>{reason='timeout';kill();},this.timeoutMs);
        signal.addEventListener('abort',cancel,{once:true});
        const collect=channel=>chunk=>{bytes+=chunk.length;if(bytes>65536){reason='output-limit';kill();return;}if(channel==='stdout')stdout.push(chunk);else stderr.push(chunk);};
        child.stdout.on('data',collect('stdout'));child.stderr.on('data',collect('stderr'));
        child.stdin.on('error',()=>{});child.stdin.end(job.stdin);
        const clean=()=>{clearTimeout(timer);signal.removeEventListener('abort',cancel);};
        child.once('error',error=>{clean();reject(error);});
        child.once('close',code=>{clean();resolve({status:reason??(code===0?'success':'error'),stdout:Buffer.concat(stdout).toString('utf8'),stderr:Buffer.concat(stderr).toString('utf8'),exitCode:code});});
        if(signal.aborted)cancel();
      });
    }finally{
      await this.execute(this.docker,['rm','-f',name],{timeout:5000,maxBuffer:4096}).catch(()=>{});
      try{if(prepared)await removeExecutionDirectory(prepared.root);}finally{release();}
    }
  }
}

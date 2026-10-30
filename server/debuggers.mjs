import { randomUUID, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { StringDecoder } from 'node:string_decoder';
import { validateExecution } from '../src/content/execution-contract.mjs';
import { containerArguments, prepareExecutionDirectory, removeExecutionDirectory } from './docker-execution.mjs';

export class Debuggers {
  constructor(adapter,{now=Date.now}={}){this.adapter=adapter;this.now=now;this.sessions=new Map();this.timer=setInterval(()=>this.sweep(),5000);this.timer.unref();}
  create(owner,input){
    this.sweep();
    if(this.sessions.size>=100){const oldest=[...this.sessions.values()].find(item=>item.state.state==='terminated');if(oldest)this.sessions.delete(oldest.id);else throw new Error('Debugger is busy');}
    if(!input||Object.keys(input).sort().join(',')!=='breakpoints,project')throw new Error('Invalid debugger request');
    const project=validateExecution(input.project);this.lines(input.breakpoints,project);
    if(!['python','javascript'].includes(project.language)||!this.adapter.images.has(project.language))throw new Error('Live debugger is not installed');
    if([...this.sessions.values()].some(item=>item.state.state!=='terminated'))throw new Error('Debugger is busy');
    const id=randomUUID(),receipt=randomUUID()+randomUUID(),abort=new AbortController();
    const session={id,owner,receipt,abort,created:this.now(),expires:this.now()+120000,state:{state:'queued',frames:[],stdout:'',stderr:''},project,breakpoints:input.breakpoints,version:0};
    this.sessions.set(id,session);void this.launch(session);
    return {id,receipt,...this.view(session)};
  }
  lines(lines,project){if(!Array.isArray(lines)||lines.length>100||new Set(lines).size!==lines.length||lines.some(line=>!Number.isInteger(line)||line<1||line>project.files[project.entry].split('\n').length))throw new Error('Invalid breakpoints');}
  owned(owner,id,receipt){this.sweep();const session=this.sessions.get(id);if(!session||session.owner!==owner||typeof receipt!=='string'||!/^[-a-f0-9]{72}$/.test(receipt)||!timingSafeEqual(Buffer.from(receipt),Buffer.from(session.receipt)))throw new Error('Debugger not found');return session;}
  view(session){return {id:session.id,...session.state,version:session.version};}
  read(owner,id,receipt){return this.view(this.owned(owner,id,receipt));}
  command(owner,id,receipt,input){
    const session=this.owned(owner,id,receipt);
    if(!input||!['continue','next','stepIn','stepOut','breakpoints'].includes(input.command)||Object.keys(input).some(key=>!['command','lines'].includes(key))||session.state.state!=='paused')throw new Error('Debugger is not paused');
    if(input.command==='breakpoints')this.lines(input.lines,session.project);
    else if(input.lines!==undefined)throw new Error('Invalid debugger command');
    session.expires=this.now()+120000;
    if(input.command!=='breakpoints'){session.state={...session.state,state:'running'};session.version++;session.runningDeadline=this.now()+30000;}
    session.child.stdin.write(JSON.stringify(input)+'\n');return this.view(session);
  }
  cancel(owner,id,receipt){const session=this.owned(owner,id,receipt);this.stop(session,'canceled');return this.view(session);}
  stop(session,reason){if(session.state.state==='terminated')return;session.state={...session.state,state:'terminated',reason,frames:[]};session.version++;session.abort.abort();session.child?.kill();if(session.name)void this.adapter.execute(this.adapter.docker,['rm','-f',session.name],{timeout:5000,maxBuffer:4096}).catch(()=>{});}
  sweep(){for(const [id,session]of this.sessions){if(session.state.state!=='terminated'&&(this.now()>session.expires||this.now()-session.created>300000||session.runningDeadline&&this.now()>session.runningDeadline))this.stop(session,'timeout');if(session.state.state==='terminated'&&this.now()-session.created>600000)this.sessions.delete(id);}}
  async launch(session){
    let prepared,release;
    const finish=()=>{if(session.child)session.child.kill();};
    session.abort.signal.addEventListener('abort',finish,{once:true});
    try{
      release=await this.adapter.acquire(session.abort.signal);prepared=await prepareExecutionDirectory(session.project);session.abort.signal.throwIfAborted();
      const python=session.project.language==='python',helper=fileURLToPath(new URL(python?'./debugger-python.txt':'./debugger-javascript.mjs',import.meta.url)),target=python?'/opt/codepath-debugger.py':'/opt/codepath-debugger.mjs';
      const marker=randomUUID()+':',name='cp-exec-'+randomUUID();session.name=name;
      const args=containerArguments({name,directory:prepared.directory,image:this.adapter.images.get(session.project.language),entry:session.project.entry,command:python?'exec python3 -u /opt/codepath-debugger.py':'exec node /opt/codepath-debugger.mjs'});
      args.splice(args.indexOf('--entrypoint=/bin/sh'),0,'--mount',`type=bind,src=${helper},dst=${target},readonly`,'--env','CP_DEBUG_MARKER='+marker);
      const child=this.adapter.spawnProcess(this.adapter.docker,args,{stdio:['pipe','pipe','pipe'],shell:false,windowsHide:true});session.child=child;
      const decoder=new StringDecoder('utf8');let buffer='';session.runningDeadline=this.now()+30000;
      child.stdout.on('data',chunk=>{
        buffer+=decoder.write(chunk);if(buffer.length>524288){this.stop(session,'output-limit');return;}
        let index;while((index=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,index);buffer=buffer.slice(index+1);if(!line.startsWith(marker))continue;
          try{
            const value=JSON.parse(line.slice(marker.length));
            if(!['running','paused','terminated'].includes(value.state)||typeof value.stdout!=='string'||value.stdout.length>65536||typeof value.stderr!=='string'||value.stderr.length>65536)throw new Error();
            const frames=(value.frames??[]).filter(frame=>Object.hasOwn(session.project.files,frame.file)).slice(0,20).map(frame=>{
              if(!Number.isInteger(frame.line)||frame.line<1||frame.line>session.project.files[frame.file].split('\n').length||typeof frame.name!=='string'||!Array.isArray(frame.variables)||frame.variables.length>12)throw new Error();
              return {file:frame.file,line:frame.line,name:frame.name.slice(0,120),variables:frame.variables.map(variable=>({name:String(variable.name).slice(0,100),type:String(variable.type).slice(0,50),value:String(variable.value).slice(0,160)}))};
            });
            if(session.state.state==='terminated')continue;
            session.state={state:value.state,reason:typeof value.reason==='string'?value.reason.slice(0,80):'',frames,stdout:value.stdout,stderr:value.stderr,...(typeof value.error==='string'?{error:value.error.slice(0,1000)}:{})};session.version++;
            session.runningDeadline=value.state==='running'?this.now()+30000:null;session.expires=this.now()+120000;
          }catch{this.stop(session,'invalid-debugger-response');}
        }
      });
      let stderr='';child.stderr.on('data',chunk=>{stderr+=chunk.toString();if(stderr.length>65536)this.stop(session,'output-limit');});
      child.stdin.on('error',()=>{});child.stdin.write(JSON.stringify({command:'start',stdin:session.project.stdin,breakpoints:session.breakpoints})+'\n');
      await new Promise((resolve,reject)=>{child.once('close',resolve);child.once('error',reject);});
      if(session.state.state!=='terminated'){session.state={...session.state,state:'terminated',reason:'error',stderr:stderr.slice(0,65536),frames:[]};session.version++;}
    }catch{this.stop(session,session.abort.signal.aborted?'canceled':'error');}
    finally{
      session.abort.signal.removeEventListener('abort',finish);
      if(session.name)await this.adapter.execute(this.adapter.docker,['rm','-f',session.name],{timeout:5000,maxBuffer:4096}).catch(()=>{});
      try{if(prepared)await removeExecutionDirectory(prepared.root);}finally{release?.();session.project=null;session.child=null;}
    }
  }
  close(){clearInterval(this.timer);for(const session of this.sessions.values())this.stop(session,'canceled');}
}

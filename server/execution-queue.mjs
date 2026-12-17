import { randomUUID, timingSafeEqual } from 'node:crypto';
import { validateExecution } from '../src/content/execution-contract.mjs';

const terminal = state => ['completed','failed','canceled'].includes(state);
const queueFull=()=>Object.assign(new Error('Execution queue is full'),{code:'EXECUTION_QUEUE_FULL'});
export class ExecutionQueue {
  constructor({adapter, capacity=20, ttlMs=600000, now=Date.now}) {
    Object.assign(this,{adapter,capacity,ttlMs,now}); this.jobs=new Map(); this.running=false;
  }
  sweep(){for(const [id,job]of this.jobs)if(terminal(job.state)&&job.expires<=this.now())this.jobs.delete(id);}
  create(owner,input){
    this.sweep();
    const active=[...this.jobs.values()].filter(job=>!terminal(job.state));
    if(active.length>=this.capacity||active.filter(job=>job.owner===owner).length>=2)throw queueFull();
    if(this.jobs.size>=200){const oldest=[...this.jobs.values()].find(job=>terminal(job.state));if(oldest)this.jobs.delete(oldest.id);else throw queueFull();}
    const payload=validateExecution(input),id=randomUUID(),receipt=randomUUID()+randomUUID();
    this.jobs.set(id,{id,owner,receipt,payload,state:'queued',abort:new AbortController(),expires:this.now()+this.ttlMs});
    queueMicrotask(()=>void this.drain());
    return {id,receipt,state:'queued'};
  }
  owned(owner,id,receipt){
    this.sweep();const job=this.jobs.get(id);
    if(!job||job.owner!==owner||typeof receipt!=='string'||!/^[-a-f0-9]{72}$/.test(receipt)||!timingSafeEqual(Buffer.from(receipt),Buffer.from(job.receipt)))throw new Error('Execution not found');
    return job;
  }
  read(owner,id,receipt){const job=this.owned(owner,id,receipt);return {id:job.id,state:job.state,...(job.result?{result:job.result}:{})};}
  cancel(owner,id,receipt){const job=this.owned(owner,id,receipt);if(!terminal(job.state)){job.state='canceled';job.abort.abort();job.payload=null;job.expires=this.now()+this.ttlMs;}return this.read(owner,id,receipt);}
  async drain(){
    if(this.running)return;this.running=true;
    try{for(const job of this.jobs.values()){
      if(job.state!=='queued')continue;if(!this.adapter.acquire)job.state='running';
      try{const result=await this.adapter.run(job.payload,job.abort.signal,()=>{if(job.state!=='canceled')job.state='running';});if(job.state!=='canceled'){job.result=result;job.state='completed';}}
      catch{if(job.state!=='canceled'){job.state='failed';job.result={status:'unavailable',stdout:'',stderr:'Execution could not be completed',exitCode:null};}}
      finally{job.payload=null;job.expires=this.now()+this.ttlMs;}
    }}finally{this.running=false;}
  }
  close(){for(const job of this.jobs.values())job.abort.abort();this.jobs.clear();}
}

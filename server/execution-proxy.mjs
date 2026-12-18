// The browser cannot supply worker addresses, credentials or ownership headers.
import { boundedExecutionJson } from './execution-json.mjs';
export class ExecutionProxy {
  constructor({endpoint,credential,fetchImpl=fetch}){
    const url=new URL(endpoint);
    if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.search||url.hash||url.pathname!=='/'||(url.protocol==='http:'&&!['127.0.0.1','localhost'].includes(url.hostname))||typeof credential!=='string'||credential.length<32)throw new Error('Configure a private authenticated execution worker');
    Object.assign(this,{endpoint:url.origin,credential,fetchImpl});
  }
  async request(method,path,owner,body,receipt,signal){
    let response;
    try{
      response=await this.fetchImpl(this.endpoint+path,{method,redirect:'error',signal:signal?AbortSignal.any([signal,AbortSignal.timeout(10000)]):AbortSignal.timeout(10000),headers:{Authorization:'Bearer '+this.credential,'Content-Type':'application/json','X-Execution-Owner':owner,...(receipt?{'X-Execution-Receipt':receipt}:{})},...(body?{body:JSON.stringify(body)}:{})});
      return await boundedExecutionJson(response);
    }catch(error){
      signal?.throwIfAborted();
      if(response?.status===429)throw Object.assign(new Error('Execution queue is full'),{code:'EXECUTION_QUEUE_FULL'});
      if(!response||response.status>=500||response.ok)throw Object.assign(new Error('Execution service unavailable'),{code:'EXECUTION_SERVICE_UNAVAILABLE'});
      throw error;
    }
  }
  catalog(){return this.request('GET','/catalog','service');}
  create(owner,body,signal){return this.request('POST','/jobs',owner,body,null,signal);}
  read(owner,id,receipt,signal){return this.request('GET','/jobs/'+id,owner,null,receipt,signal);}
  cancel(owner,id,receipt,signal){return this.request('DELETE','/jobs/'+id,owner,null,receipt,signal);}
  debugCreate(owner,input){return this.request('POST','/debuggers',owner,input);}
  debugRead(owner,id,receipt){return this.request('GET','/debuggers/'+id,owner,null,receipt);}
  debugCommand(owner,id,receipt,input){return this.request('POST','/debuggers/'+id,owner,input,receipt);}
  debugCancel(owner,id,receipt){return this.request('DELETE','/debuggers/'+id,owner,null,receipt);}
}

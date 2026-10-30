import {request as httpRequest} from 'node:http';
import {request as httpsRequest} from 'node:https';
export class AccountSessionResolver {
 constructor({endpoint,origin}){
   const url=new URL(endpoint),site=new URL(origin);
   if(!['http:','https:'].includes(url.protocol)||(url.protocol==='http:'&&!['127.0.0.1','localhost'].includes(url.hostname))||url.username||url.password||url.pathname!=='/'||url.search||url.hash||site.origin!==origin)throw new Error('Configure a fixed account service and app origin');
   Object.assign(this,{endpoint:url.origin,origin,host:url.protocol==='https:'?url.host:site.host});
 }
 async session(request){
   const token=(request.headers.cookie??'').split(';').map(value=>value.trim()).find(value=>value.startsWith('cp_execution='))?.slice('cp_execution='.length);
   if(!token)return null;
   if(!/^[A-Za-z0-9_-]{43}$/.test(token))throw Object.assign(new Error('Invalid account session'),{code:'SESSION_INVALID'});
   const url=new URL(this.endpoint+'/api/accounts/session');
   const value=await new Promise((resolve,reject)=>{
     const outgoing=(url.protocol==='https:'?httpsRequest:httpRequest)(url,{method:'GET',headers:{Host:this.host,Origin:this.origin,Cookie:'cp_session='+token},signal:AbortSignal.timeout(3000)},response=>{
       if(response.statusCode!==200||!response.headers['content-type']?.toLowerCase().includes('application/json')||Number(response.headers['content-length'])>2048){response.destroy();reject(new Error('Account service unavailable'));return;}
       let bytes=0;const chunks=[];
       response.on('data',chunk=>{bytes+=chunk.length;if(bytes>2048){response.destroy();outgoing.destroy();reject(new Error('Account reply limit exceeded'));}else chunks.push(chunk);});
       response.on('aborted',()=>reject(new Error('Incomplete account reply')));
       response.on('error',reject);response.on('end',()=>{try{resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));}catch{reject(new Error('Invalid account reply'));}});
     });outgoing.on('error',reject);outgoing.end();
   }).catch(()=>{throw Object.assign(new Error('Account service unavailable'),{code:'SESSION_SERVICE_UNAVAILABLE'});});
   if(!value||Object.keys(value).join(',')!=='user'||value.user!==null&&(!value.user||Object.keys(value.user).join(',')!=='id'||typeof value.user.id!=='string'||!value.user.id||value.user.id.length>100))throw Object.assign(new Error('Invalid account session reply'),{code:'SESSION_SERVICE_UNAVAILABLE'});
   if(!value.user)throw Object.assign(new Error('Account session expired'),{code:'SESSION_INVALID'});
   return value.user;
 }
}

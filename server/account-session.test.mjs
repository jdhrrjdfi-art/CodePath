import {afterEach,expect,it} from 'vitest';
import {createServer} from 'node:http';
import {AccountSessionResolver} from './account-session.mjs';
const servers=[];afterEach(async()=>{for(const server of servers.splice(0)){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}});
async function service(handler){const server=createServer(handler);servers.push(server);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));return 'http://127.0.0.1:'+server.address().port;}
const token='a'.repeat(43),input={headers:{cookie:'cp_execution='+token+'; unrelated=placeholder'}};
it('uses the configured host and forwards only the existing session token to the authoritative service',async()=>{
 let received;
 const endpoint=await service((req,res)=>{received=req.headers;expect(req.url).toBe('/api/accounts/session');res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({user:{id:'synthetic-user'}}));});
 const resolver=new AccountSessionResolver({endpoint,origin:'https://app.example'});
 expect(await resolver.session(input)).toEqual({id:'synthetic-user'});
 expect(received.host).toBe('app.example');expect(received.origin).toBe('https://app.example');expect(received.cookie).toBe('cp_session='+token);
 expect(await resolver.session({headers:{}})).toBeNull();
 await expect(resolver.session({headers:{cookie:'cp_execution=invalid'}})).rejects.toMatchObject({code:'SESSION_INVALID'});
});
it('distinguishes a revoked session from unavailable, redirected, oversized or malformed service replies',async()=>{
 let mode='revoked',calls=0;
 const endpoint=await service((_req,res)=>{calls++;res.writeHead(mode==='redirect'?302:200,{'Content-Type':'application/json',Location:'https://other.example/'});res.end(JSON.stringify(mode==='revoked'?{user:null}:mode==='oversized'?{user:'x'.repeat(3000)}:{user:{id:'student'},unexpected:true}));});
 const resolver=new AccountSessionResolver({endpoint,origin:'https://app.example'});
 await expect(resolver.session(input)).rejects.toMatchObject({code:'SESSION_INVALID'});
 for(const next of ['redirect','oversized','malformed']){mode=next;await expect(resolver.session(input)).rejects.toMatchObject({code:'SESSION_SERVICE_UNAVAILABLE'});}
 expect(calls).toBe(4);
});

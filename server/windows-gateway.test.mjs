import {afterEach,expect,it} from 'vitest';
import {createServer,request} from 'node:http';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createWindowsGateway} from './windows-gateway.mjs';
const servers=[],folders=[];
afterEach(async()=>{for(const server of servers.splice(0)){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}for(const folder of folders.splice(0))rmSync(folder,{recursive:true,force:true});});
function assets(){const root=mkdtempSync(path.join(tmpdir(),'codepath-native-test-'));folders.push(root);writeFileSync(path.join(root,'index.html'),'<title>CodePath</title>');writeFileSync(path.join(root,'app.js'),'const app=true;');return root;}
async function endpoint(handler){const server=createServer(handler);servers.push(server);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));return 'http://127.0.0.1:'+server.address().port;}
const raw=(base,uri,headers={})=>new Promise((resolve,reject)=>{const req=request(new URL(base),{path:uri,headers},res=>{res.resume();res.on('end',()=>resolve(res.statusCode));});req.on('error',reject);req.end();});
it('serves the existing application only on its loopback host and rejects traversal and cross-origin API writes',async()=>{
 let calls=0;const backend=await endpoint((_req,res)=>{calls++;res.setHeader('Content-Type','application/json');res.end('{"available":false}');});
 const app=createWindowsGateway({distRoot:assets(),backend:()=>backend,port:0});servers.push(app.server);await app.listen();const base=app.origin();
 expect(await(await fetch(base+'/')).text()).toContain('CodePath');expect((await(await fetch(base+'/native-health')).json()).ready).toBe(false);app.markReady();
 expect((await(await fetch(base+'/native-health')).json()).ready).toBe(true);
 expect(await raw(base,'/assets/%2e%2e/%2e%2e/private')).toBe(403);expect(await raw(base,'/',{Host:'other.example'})).toBe(403);
 expect((await fetch(base+'/api/tutor',{method:'POST',headers:{Origin:'https://other.example'},body:'{}'})).status).toBe(403);
 expect((await fetch(base+'/api/tutor',{method:'POST',headers:{Origin:base},body:'{}'})).status).toBe(200);
 expect((await(await fetch(base+'/api/accounts/config')).json()).configured).toBe(false);expect(calls).toBe(1);
});
it('keeps model requests local while forwarding account/execution APIs to the configured server without redirects or cookie-domain drift',async()=>{
 const seen=[];const upstream=await endpoint((req,res)=>{
   seen.push({path:req.url,origin:req.headers.origin,cookie:req.headers.cookie});
   if(req.url.endsWith('/redirect')){res.writeHead(302,{Location:'https://other.example/'});res.end();return;}
   res.writeHead(200,{'Content-Type':'application/json','Set-Cookie':['cp_session=placeholder; HttpOnly; SameSite=Lax; Secure; Domain=shared.example; Path=/api/accounts']});res.end('{}');
 });
 let localCalls=0;const local=await endpoint((_req,res)=>{localCalls++;res.end('{}');});
 // A transport shim exercises HTTP headers/body against a local fixture; production uses HTTPS with normal certificate verification.
 const app=createWindowsGateway({distRoot:assets(),backend:()=>local,port:0,serverOrigin:'https://shared.example',upstreamRequest:(url,options,callback)=>{if(url.protocol==='http:')return request(url,options,callback);expect(url.origin).toBe('https://shared.example');return request(upstream+url.pathname+url.search,options,callback);}});servers.push(app.server);await app.listen();const base=app.origin();
 const account=await fetch(base+'/api/accounts/me',{headers:{Origin:base,Cookie:'cp_session=placeholder'}});const cookie=account.headers.getSetCookie()[0];
 expect(cookie).toContain('HttpOnly');expect(cookie).toContain('SameSite=Lax');expect(cookie).toContain('Path=/api/accounts');expect(cookie).not.toContain('Secure');expect(cookie).not.toContain('Domain=');
 await fetch(base+'/api/tutor/executions',{method:'POST',headers:{Origin:base,Cookie:'cp_execution=placeholder'},body:'{}'});
 await fetch(base+'/api/tutor',{method:'POST',headers:{Origin:base},body:'{}'});
 expect(localCalls).toBe(1);expect(seen[0]).toMatchObject({origin:base,cookie:'cp_session=placeholder'});expect(seen[1]).toMatchObject({origin:'https://shared.example',cookie:'cp_execution=placeholder'});
 expect((await fetch(base+'/api/accounts/redirect')).status).toBe(502);expect(seen).toHaveLength(3);
 expect(await raw(base,'/api/accounts/%2e%2e/tutor')).toBe(400);expect(seen).toHaveLength(3);expect(localCalls).toBe(1);
});

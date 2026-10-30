import {createServer,request as httpRequest} from 'node:http';
import {request as httpsRequest} from 'node:https';
import {readFile,stat} from 'node:fs/promises';
import path from 'node:path';
import {sharedServerOrigin} from '../scripts/native/server-origin.mjs';
const types={'.html':'text/html','.js':'application/javascript','.mjs':'application/javascript','.css':'text/css','.json':'application/json','.wasm':'application/wasm','.zip':'application/zip','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon','.woff2':'font/woff2','.woff':'font/woff','.ttf':'font/ttf'};
const hop=new Set(['connection','keep-alive','proxy-authenticate','proxy-authorization','te','trailer','transfer-encoding','upgrade','host']);
export function createWindowsGateway({distRoot,serverOrigin='',backend,version='preview',buildId='',port=5173,upstreamRequest=(url,options,callback)=>(url.protocol==='https:'?httpsRequest:httpRequest)(url,options,callback)}){
 serverOrigin=sharedServerOrigin(serverOrigin);distRoot=path.resolve(distRoot);
 let ready=false;
 const origin=()=>`http://127.0.0.1:${server.address().port}`;
 const fail=(res,status,message)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify({error:message}));};
 function proxy(req,res,target,remote){
   const url=new URL(req.url,target);
   // req.url is validated as a relative path before entering this function.
   if(url.origin!==new URL(target).origin){fail(res,400,'Invalid API address');return;}
   const headers=Object.fromEntries(Object.entries(req.headers).filter(([key])=>!hop.has(key)));
   if(remote&&req.url.startsWith('/api/tutor/'))headers.origin=serverOrigin;
   const upstream=upstreamRequest(url,{method:req.method,headers},reply=>{
     const outgoing=Object.fromEntries(Object.entries(reply.headers).filter(([key])=>!hop.has(key)));
     // HTTPS account cookies become host-only cookies on this loopback-only UI.
     if(remote&&outgoing['set-cookie'])outgoing['set-cookie']=outgoing['set-cookie'].map(value=>value.replace(/;\s*Domain=[^;]+/gi,'').replace(/;\s*Secure(?=;|$)/gi,''));
     // Never let an upstream redirect send the browser's API request elsewhere.
     if(reply.statusCode>=300&&reply.statusCode<400){reply.resume();fail(res,502,'API redirects are not supported');return;}
     res.writeHead(reply.statusCode??502,{...outgoing,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});reply.pipe(res);
     reply.on('error',()=>res.destroy());
   });
   upstream.setTimeout(240000,()=>upstream.destroy(new Error('API timeout')));
   upstream.on('error',()=>{if(!res.headersSent)fail(res,502,'Connection unavailable');else res.destroy();});
   req.on('aborted',()=>upstream.destroy());res.on('close',()=>{if(!res.writableEnded)upstream.destroy();});req.pipe(upstream);
 }
 const server=createServer(async(req,res)=>{
   try{
     if(req.headers.host!==new URL(origin()).host||!req.url?.startsWith('/')||req.url.startsWith('//')||req.url.includes('\\')){fail(res,403,'Invalid local address');return;}
     if(req.url==='/native-health'&&req.method==='GET'){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({app:'CodePath',version,buildId,ready,sharedServerConfigured:Boolean(serverOrigin)}));return;}
     if(req.url.startsWith('/api/')){
       const route=req.url.split('?')[0],decoded=decodeURIComponent(route);
       if(route!==decoded||decoded.includes('//')||decoded.split('/').some(part=>part==='.'||part==='..')){fail(res,400,'Noncanonical API path');return;}
       if(req.headers.origin&&req.headers.origin!==origin()||!['GET','HEAD'].includes(req.method)&&req.headers.origin!==origin()){fail(res,403,'Invalid request origin');return;}
       const accounts=req.url.startsWith('/api/accounts/'),execution=/^\/api\/tutor\/(?:executions|debuggers)(?:\/|\?|$)/.test(req.url);
       if(accounts&&!serverOrigin){if(req.url==='/api/accounts/config'&&req.method==='GET'){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end('{"configured":false}');}else fail(res,503,'Shared account server is not configured');return;}
       const target=(accounts||execution)&&serverOrigin?serverOrigin:backend();
       if(!target){fail(res,503,'Application is starting');return;}
       proxy(req,res,target,Boolean(serverOrigin&&(accounts||execution)));return;
     }
     if(!['GET','HEAD'].includes(req.method)){fail(res,405,'Method not allowed');return;}
     const name=decodeURIComponent(req.url.split('?')[0]);
     if(name.includes('\\')||name.includes('\0')||name.split('/').some(part=>part==='.'||part==='..')){fail(res,403,'Invalid asset path');return;}
     const file=path.resolve(distRoot,'.'+(name==='/'?'/index.html':name));
     if(!file.startsWith(distRoot+path.sep)){fail(res,403,'Invalid asset path');return;}
     const info=await stat(file);if(!info.isFile()){fail(res,404,'Asset not found');return;}
     const bytes=await readFile(file);res.writeHead(200,{'Content-Type':types[path.extname(file)]??'application/octet-stream','Content-Length':bytes.length,'Cache-Control':name==='/'?'no-store':'public, max-age=31536000, immutable','X-Content-Type-Options':'nosniff'});res.end(req.method==='HEAD'?undefined:bytes);
   }catch{if(!res.headersSent)fail(res,404,'Asset not found');else res.destroy();}
 });
 server.headersTimeout=10000;server.requestTimeout=300000;server.maxConnections=32;
 return {server,origin,markReady:()=>{ready=true;},listen:()=>new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);})};
}

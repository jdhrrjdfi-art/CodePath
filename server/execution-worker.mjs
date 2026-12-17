import { createServer } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { DockerExecution } from './docker-execution.mjs';
import { ExecutionQueue } from './execution-queue.mjs';
import { Debuggers } from './debuggers.mjs';

export function createExecutionWorker({credential,adapter=new DockerExecution(),port=8789}={}){
  if(typeof credential!=='string'||credential.length<32||!Number.isInteger(port)||port<1024||port>65535)throw new Error('Configure worker credential and loopback port');
  const queue=new ExecutionQueue({adapter}),debuggers=new Debuggers(adapter);let languages=null;
  const ready=adapter.catalog().then(result=>{languages=result.map(item=>({...item,debugger:item.available&&['python','javascript'].includes(item.id)}));});
  const server=createServer(async(request,response)=>{
    const send=(status,body)=>{response.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});response.end(JSON.stringify(body));};
    const supplied=request.headers.authorization,expected='Bearer '+credential;
    if(typeof supplied!=='string'||Buffer.byteLength(supplied)!==Buffer.byteLength(expected)||!timingSafeEqual(Buffer.from(supplied),Buffer.from(expected)))return send(401,{error:'Unauthorized'});
    const owner=request.headers['x-execution-owner'];if(typeof owner!=='string'||!/^[a-zA-Z0-9:_-]{1,200}$/.test(owner))return send(400,{error:'Invalid owner'});
    try{
      await ready;
      if(request.method==='GET'&&request.url==='/catalog')return send(200,languages);
      if(request.url==='/debuggers'&&request.method==='POST'){
        let bytes=0;const chunks=[];for await(const chunk of request){bytes+=chunk.length;if(bytes>2100000)return send(413,{error:'Source limit'});chunks.push(chunk);}
        return send(202,debuggers.create(owner,JSON.parse(Buffer.concat(chunks).toString('utf8'))));
      }
      const debug=request.url?.match(/^\/debuggers\/([a-f0-9-]{36})$/);
      if(debug){
        const receipt=request.headers['x-execution-receipt'];
        if(request.method==='GET')return send(200,debuggers.read(owner,debug[1],receipt));
        if(request.method==='DELETE')return send(200,debuggers.cancel(owner,debug[1],receipt));
        if(request.method==='POST'){
          let bytes=0;const chunks=[];for await(const chunk of request){bytes+=chunk.length;if(bytes>8000)return send(413,{error:'Command limit'});chunks.push(chunk);}
          return send(200,debuggers.command(owner,debug[1],receipt,JSON.parse(Buffer.concat(chunks).toString('utf8'))));
        }
        return send(405,{error:'Method not allowed'});
      }
      if(request.method==='POST'&&request.url==='/jobs'){
        let bytes=0;const chunks=[];for await(const chunk of request){bytes+=chunk.length;if(bytes>2100000)return send(413,{error:'Source limit'});chunks.push(chunk);}
        const input=JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if(!languages.some(item=>item.id===input.language&&item.available))return send(503,{error:'Runtime not installed'});
        return send(202,queue.create(owner,input));
      }
      const match=request.url?.match(/^\/jobs\/([a-f0-9-]{36})$/);if(!match)return send(404,{error:'Not found'});
      if(request.method==='GET')return send(200,queue.read(owner,match[1],request.headers['x-execution-receipt']));
      if(request.method==='DELETE')return send(200,queue.cancel(owner,match[1],request.headers['x-execution-receipt']));
      send(405,{error:'Method not allowed'});
    }catch(error){
      if(error?.code==='EXECUTION_QUEUE_FULL')return send(429,{error:'Execution queue is full'});
      send(400,{error:'Execution request rejected'});
    }
  });
  server.requestTimeout=15000;server.headersTimeout=10000;server.maxRequestsPerSocket=100;server.maxConnections=16;
  server.on('close',()=>{queue.close();debuggers.close();});
  return {server,queue,debuggers,ready,listen:()=>server.listen(port,'127.0.0.1')};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const worker=createExecutionWorker({credential:process.env.CODEPATH_EXECUTION_CREDENTIAL,port:Number(process.env.CODEPATH_EXECUTION_PORT??8789)});
  worker.listen();const stop=()=>{worker.queue.close();worker.server.close();worker.server.closeAllConnections();};process.once('SIGTERM',stop);process.once('SIGINT',stop);
}

import { executionLanguages } from '../src/content/execution-contract.mjs';
const idPattern=/^[a-f0-9-]{36}$/;
async function requestOwner(accounts,request){
  const actor=await accounts?.session(request);
  if(accounts&&!actor&&/(?:^|;\s*)cp_execution=/.test(request.headers.cookie??''))throw Object.assign(new Error('Expired account session'),{code:'SESSION_INVALID'});
  return actor?.id??'guest';
}
async function confirmOwner(accounts,request,owner){
  if(accounts&&await requestOwner(accounts,request)!==owner)throw Object.assign(new Error('Account changed during upload'),{code:'SESSION_INVALID'});
}
export function executionRoutes({queue,catalog,session,allowedOrigin,accounts=null}) {
  return async(request,send)=>{
    if(!request.url?.startsWith('/api/tutor/execution'))return false;
    const path=request.url;
    if(request.method==='GET'&&path==='/api/tutor/executions'){
      try{send(200,{languages:await catalog(),session:session()});}
      catch{send(503,{languages:executionLanguages.map(item=>({...item,available:false})),error:'Execution service unavailable'});}
      return true;
    }
    if((request.method!=='GET'&&!allowedOrigin(request.headers.origin))||(request.headers.origin&&!allowedOrigin(request.headers.origin))||request.headers['x-codepath-session']!==session()){send(403,{error:'Execution request not authorized'});return true;}
    if(!queue){send(503,{error:'Isolated execution service is not configured'});return true;}
    let owner;try{owner=await requestOwner(accounts,request);}catch(error){send(error?.code==='SESSION_INVALID'?401:503,{error:'Account session could not be verified'});return true;}
    try{
      if(path==='/api/tutor/executions'&&request.method==='POST'){
        if(request.headers['content-type']!=='application/json'){send(415,{error:'JSON required'});return true;}
        let bytes=0;const chunks=[];
        for await(const chunk of request){bytes+=chunk.length;if(bytes>2100000){send(413,{error:'Source limit exceeded'});return true;}chunks.push(chunk);}
        const input=JSON.parse(Buffer.concat(chunks).toString('utf8'));await confirmOwner(accounts,request,owner);
        send(202,await queue.create(owner,input));return true;
      }
      const match=path.match(/^\/api\/tutor\/executions\/([^/]+)$/);
      if(!match||!idPattern.test(match[1])){send(404,{error:'Execution not found'});return true;}
      const receipt=request.headers['x-execution-receipt'];
      if(request.method==='GET')send(200,await queue.read(owner,match[1],receipt));
      else if(request.method==='DELETE')send(200,await queue.cancel(owner,match[1],receipt));
      else send(405,{error:'Method not allowed'});
    }catch(error){
      if(error?.code==='EXECUTION_QUEUE_FULL')send(429,{error:'Execution queue is full'});
      else if(error?.code==='EXECUTION_SERVICE_UNAVAILABLE')send(503,{error:'Execution service unavailable'});
      else send(error.code==='SESSION_INVALID'?401:error.code==='SESSION_SERVICE_UNAVAILABLE'?503:error.message==='Execution not found'?404:400,{error:error.message==='Execution not found'?'Execution not found':'Execution request rejected'});
    }
    return true;
  };
}
export function debuggerRoutes({worker,session,allowedOrigin,accounts=null}){
  return async(request,send)=>{
    if(!request.url?.startsWith('/api/tutor/debuggers'))return false;
    if((request.method!=='GET'&&!allowedOrigin(request.headers.origin))||(request.headers.origin&&!allowedOrigin(request.headers.origin))||request.headers['x-codepath-session']!==session()){send(403,{error:'Debugger request not authorized'});return true;}
    if(!worker){send(503,{error:'Live debugger is not configured'});return true;}
    let owner;try{owner=await requestOwner(accounts,request);}catch(error){send(error?.code==='SESSION_INVALID'?401:503,{error:'Account session could not be verified'});return true;}
    try{
      let input=null;
      if(request.method==='POST'){
        if(request.headers['content-type']!=='application/json'){send(415,{error:'JSON required'});return true;}
        const chunks=[];let bytes=0;for await(const chunk of request){bytes+=chunk.length;if(bytes>2100000){send(413,{error:'Source limit exceeded'});return true;}chunks.push(chunk);}
        input=JSON.parse(Buffer.concat(chunks).toString('utf8'));
        await confirmOwner(accounts,request,owner);
      }
      if(request.url==='/api/tutor/debuggers'&&request.method==='POST'){send(202,await worker.debugCreate(owner,input));return true;}
      const match=request.url.match(/^\/api\/tutor\/debuggers\/([a-f0-9-]{36})$/);
      if(!match){send(404,{error:'Debugger not found'});return true;}
      const receipt=request.headers['x-execution-receipt'];
      if(request.method==='GET')send(200,await worker.debugRead(owner,match[1],receipt));
      else if(request.method==='DELETE')send(200,await worker.debugCancel(owner,match[1],receipt));
      else if(request.method==='POST')send(200,await worker.debugCommand(owner,match[1],receipt,input));
      else send(405,{error:'Method not allowed'});
    }catch(error){send(error.code==='SESSION_INVALID'?401:error.code==='SESSION_SERVICE_UNAVAILABLE'?503:400,{error:'Debugger request rejected'});}
    return true;
  };
}

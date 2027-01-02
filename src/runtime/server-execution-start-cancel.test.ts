import { afterEach, expect, it, vi } from 'vitest';
import { executionLanguages } from '../content/execution-contract.mjs';
import { executeOnServer } from './server-execution';

const root='/api/tutor/executions';
const id='00000000-0000-4000-8000-000000000001',receipt='0'.repeat(72);
const catalog={session:'test',languages:executionLanguages.map(item=>({...item,available:true}))};
const input={language:'python',entry:'main.py',files:{'main.py':'print(2)'},stdin:''};
function gate(){let open!:()=>void;const promise=new Promise<void>(resolve=>{open=resolve;});return {open,promise};}
afterEach(()=>vi.unstubAllGlobals());

it('stops immediately and cancels the accepted execution once its delayed receipt arrives',async()=>{
  const postAccepted=gate(),releaseReceipt=gate();
  const methods:string[]=[];
  const headers:Headers[]=[];
  vi.stubGlobal('fetch',async(url:string,options:RequestInit={})=>{
    const method=options.method??'GET';
    methods.push(method);
    if(url===root&&method==='GET')return Response.json(catalog);
    if(url===root&&method==='POST'){
      postAccepted.open();
      await new Promise<void>((resolve,reject)=>{
        const signal=options.signal;
        const abort=()=>reject(signal?.reason);
        signal?.addEventListener('abort',abort,{once:true});
        if(signal?.aborted)abort();
        void releaseReceipt.promise.then(()=>{signal?.removeEventListener('abort',abort);resolve();});
      });
      return Response.json({id,receipt},{status:202});
    }
    if(url===root+'/'+id&&method==='DELETE'){headers.push(new Headers(options.headers));return Response.json({id,state:'canceled'});}
    throw new Error('Unexpected request');
  });
  const controller=new AbortController();
  const run=executeOnServer(input,controller.signal);
  await postAccepted.promise;
  controller.abort();
  await expect(run).rejects.toMatchObject({name:'AbortError'});
  expect(methods).toEqual(['GET','POST']);
  releaseReceipt.open();
  await vi.waitFor(()=>expect(methods).toEqual(['GET','POST','DELETE']),{timeout:500});
  expect(headers[0].get('X-Execution-Receipt')).toBe(receipt);
  expect(headers[0].get('X-CodePath-Session')).toBe(catalog.session);
});

it('does not submit if Stop arrived just as the catalog was resolving',async()=>{
  const controller=new AbortController();
  const methods:string[]=[];
  vi.stubGlobal('fetch',async(_url:string,options:RequestInit={})=>{
    const method=options.method??'GET';methods.push(method);
    if(method==='GET'){controller.abort();return Response.json(catalog);}
    options.signal?.throwIfAborted();throw new Error('Unexpected POST');
  });
  await expect(executeOnServer(input,controller.signal)).rejects.toMatchObject({name:'AbortError'});
  expect(methods).toEqual(['GET']);
});

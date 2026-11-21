import { t } from '../i18n/locale';
import { executionLanguages, validateExecution } from '../content/execution-contract.mjs';
export interface ServerExecutionResult { status:'success'|'error'|'canceled'|'timeout'|'output-limit'|'unavailable';stdout:string;stderr:string;exitCode:number|null }
export interface ExecutionInput {language:string;files:Record<string,string>;entry:string;stdin:string;folders?:string[]}
export interface RuntimeCatalog {session:string;languages:{id:string;title:string;entry:string;extension:string;available:boolean;debugger?:boolean}[]}
const root='/api/tutor/executions';
async function json(response:Response){if(!response.ok)throw new Error(t('Сервер выполнения недоступен'));const text=await response.text();if(text.length>524288)throw new Error('Некорректный ответ исполнителя');return JSON.parse(text);}
export async function executionCatalog(signal?:AbortSignal):Promise<RuntimeCatalog>{
  const body=await json(await fetch(root,{signal,cache:'no-store'}));
  if(typeof body.session!=='string'||!Array.isArray(body.languages)||body.languages.length!==20||body.languages.some((x:{id:string;available:boolean})=>!executionLanguages.some(item=>item.id===x.id)||typeof x.available!=='boolean')||new Set(body.languages.map((x:{id:string})=>x.id)).size!==20)throw new Error('Некорректный каталог исполнителей');
  return body;
}
const wait=(signal:AbortSignal)=>new Promise<void>((resolve,reject)=>{
  const cancel=()=>{clearTimeout(timer);reject(signal.reason);};
  const timer=setTimeout(()=>{signal.removeEventListener('abort',cancel);resolve();},350);
  signal.addEventListener('abort',cancel,{once:true});if(signal.aborted)cancel();
});
export async function executeOnServer(input:ExecutionInput,signal:AbortSignal,onState?:(state:string)=>void):Promise<ServerExecutionResult>{
  const payload=validateExecution(input),catalog=await executionCatalog(signal);
  if(!catalog.languages.find(item=>item.id===payload.language)?.available)throw new Error(t('Изолированный исполнитель этого языка ещё не установлен'));
  const headers={'Content-Type':'application/json','X-CodePath-Session':catalog.session};
  const created=await json(await fetch(root,{method:'POST',headers,signal,body:JSON.stringify(payload)}));
  if(!/^[a-f0-9-]{36}$/.test(created.id)||!/^[-a-f0-9]{72}$/.test(created.receipt))throw new Error('Некорректная задача исполнителя');
  const jobHeaders={...headers,'X-Execution-Receipt':created.receipt};
  let complete=false;
  try{while(true){
    signal.throwIfAborted();
    const job=await json(await fetch(root+'/'+created.id,{headers:jobHeaders,signal,cache:'no-store'}));onState?.(job.state);
    if(['completed','failed','canceled'].includes(job.state)){
      complete=true;if(job.state==='canceled')return {status:'canceled',stdout:'',stderr:'',exitCode:null};
      const result=job.result;
      if(!result||!['success','error','timeout','output-limit','unavailable'].includes(result.status)||typeof result.stdout!=='string'||typeof result.stderr!=='string'||!(result.exitCode===null||Number.isInteger(result.exitCode)))throw new Error('Некорректный результат исполнителя');
      return result;
    }
    if(!['queued','running'].includes(job.state))throw new Error('Неизвестное состояние запуска');await wait(signal);
  }}finally{if(!complete)await fetch(root+'/'+created.id,{method:'DELETE',headers:jobHeaders,signal:AbortSignal.timeout(5000)}).catch(()=>{});}
}

import { executeOnServer, type ExecutionInput, type ServerExecutionResult } from '../runtime/server-execution';
import { executionLanguages } from '../content/execution-contract.mjs';
import { eventHandlerMissing, runtimePracticeFiles, variableOutputMissing } from '../content/runtime-practice.mjs';
import { t } from '../i18n/locale';
import type { DynamicMaterial, FormulaCheck, RuntimeVerification, GeneratedMaterial } from '../domain/dynamic';
type Executor=(input:ExecutionInput,signal:AbortSignal)=>Promise<ServerExecutionResult>;
// Use the same isolated Python runtime as the sandbox, including its server
// preference and browser fallback when no standalone executor is configured.
const executePractice:Executor=async(input,signal)=>{
  if(input.language!=='python')return executeOnServer(input,signal);
  const {PythonSession}=await import('../runtime/python/session');
  signal.throwIfAborted();
  const session=new PythonSession();
  const abort=()=>session.dispose();
  signal.addEventListener('abort',abort,{once:true});
  try {
    const {[input.entry]:code,...files}=input.files;
    const result=await session.run(code,()=>{},{files,filename:input.entry,stdin:input.stdin});
    signal.throwIfAborted();
    const stderr=result.error?.includes(variableOutputMissing)?variableOutputMissing:result.stderr||result.error||'';
    return {status:result.status==='stopped'?'canceled':result.status,stdout:result.stdout,stderr,exitCode:result.status==='success'?0:1};
  } finally {signal.removeEventListener('abort',abort);session.dispose();}
};
// Called only for the authenticated generation-job envelope, never a model
// content field or imported profile. Old servers keep the browser preflight.
export async function serverMaterialValidation(raw:unknown,content:DynamicMaterial,proof:unknown):Promise<GeneratedMaterial['validation']>{
 if(content.practice.kind!=='model-review-v1'||!content.practice.verification||!proof||typeof proof!=='object')return;
 const value=proof as Record<string,unknown>;
 if(Object.keys(value).sort().join(',')!=='at,contentSha256,language,version'||value.version!==1||value.language!==content.practice.verification.language||typeof value.at!=='string'||!Number.isFinite(Date.parse(value.at))||typeof value.contentSha256!=='string'||!/^[a-f0-9]{64}$/.test(value.contentSha256))return;
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(raw))))).map(byte=>byte.toString(16).padStart(2,'0')).join('');
 if(hash!==value.contentSha256)return;
 return {version:1,at:value.at,referencePassed:true,negativeRejected:true,activitySetVersion:1};
}
export async function checkServerPractice(verification:RuntimeVerification,activityId:string,source:string,signal:AbortSignal,execute:Executor=executePractice):Promise<FormulaCheck>{
  const format=executionLanguages.find(item=>item.id===verification.language),task=verification.checks.find(item=>item.activityId===activityId);
  if(!format||!task)throw new Error('Для этого задания нет проверяемого контракта');
  const rows:FormulaCheck['rows']=[];let error:string|null=null;
  for(const [index,test]of task.tests.entries()){
    signal.throwIfAborted();
    const result=await execute({language:format.id,entry:format.entry,files:runtimePracticeFiles(format.entry,source,task.requirement),stdin:test.stdin},signal);
    if(result.status!=='success'){
      error=task.requirement&&result.stderr.trim()===variableOutputMissing
        ? t('Сначала присвой значение переменной, затем передай её в print.')
        : task.requirement&&result.stderr.trim()===eventHandlerMissing
          ? t('Проверь, какую функцию выбирает код и что он возвращает.')
          : result.stderr||result.status;
      break;
    }
    rows.push({input:[index],expected:test.stdout,actual:result.stdout,passed:result.stdout===test.stdout});
  }
  return {assessment:'execution',activityId,passed:error===null&&rows.length===task.tests.length&&rows.every(row=>row.passed),rows,error};
}
export async function preflightServerMaterial(content:DynamicMaterial,signal:AbortSignal,execute:Executor=executePractice):Promise<GeneratedMaterial['validation']>{
  if(content.practice.kind!=='model-review-v1'||!content.practice.verification)return undefined;
  // Reuse identical isolated runs only within this publication check. Never
  // reuse a model verdict or a previous student's/program's execution result.
  const runs=new Map<string,Promise<ServerExecutionResult>>();
  const runOnce:Executor=(input,activeSignal)=>{
    activeSignal.throwIfAborted();
    const key=JSON.stringify(input);
    if(!runs.has(key))runs.set(key,execute(input,activeSignal));
    return runs.get(key)!;
  };
  const verification=content.practice.verification,format=executionLanguages.find(item=>item.id===verification.language)!;
  for(const section of content.sections)if(section.example!==null){const run=await runOnce({language:format.id,entry:format.entry,files:{[format.entry]:section.example},stdin:section.stdin??''},signal);if(run.status!=='success')throw new Error('Пример ИИ не выполнился. Урок не опубликован');}
  for(const task of verification.checks){
    if(!(await checkServerPractice(verification,task.activityId,task.reference,signal,runOnce)).passed)throw new Error('Эталон ИИ не прошёл тесты. Урок не опубликован');
    if((await checkServerPractice(verification,task.activityId,task.incorrect,signal,runOnce)).passed)throw new Error('Тесты приняли неправильный код. Урок не опубликован');
    const activity=content.activitySet?.items.find(item=>item.id===task.activityId);
    if(activity?.kind==='repair-code'&&activity.starter!==null&&(await checkServerPractice(verification,task.activityId,activity.starter,signal,runOnce)).passed)throw new Error('Код для исправления уже правильный. Урок не опубликован');
  }
  return {version:1,at:new Date().toISOString(),referencePassed:true,negativeRejected:true,activitySetVersion:1};
}

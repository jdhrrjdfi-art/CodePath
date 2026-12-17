import { useCallback, useEffect, useRef, useState } from 'react';
import { executeOnServer, type ExecutionInput, type ServerExecutionResult } from './server-execution';
import { t } from '../i18n/locale';
export function useServerExecution(signature:string){
  const [result,setResult]=useState<ServerExecutionResult|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[state,setState]=useState('');
  const active=useRef<AbortController|null>(null),generation=useRef(0);
  const invalidate=useCallback(()=>{generation.current++;active.current?.abort();active.current=null;setResult(null);setError('');setBusy(false);setState('');},[]);
  useEffect(()=>{invalidate();return()=>{generation.current++;active.current?.abort();};},[signature,invalidate]);
  const run=async(input:ExecutionInput)=>{
    invalidate();const current=++generation.current,controller=new AbortController();active.current=controller;setBusy(true);
    const timeout=setTimeout(()=>{
      if(current!==generation.current||controller.signal.aborted)return;
      setError(t('Время ожидания ответа истекло. Попробуй ещё раз.'));
      controller.abort();
    },120000);
    try{const output=await executeOnServer(input,controller.signal,state=>{if(current===generation.current)setState(state);});if(current===generation.current)setResult(output);}
    catch(error){if(current===generation.current&&!controller.signal.aborted)setError((error as Error).message);}
    finally{clearTimeout(timeout);if(current===generation.current){setBusy(false);active.current=null;}}
  };
  return {result,busy,error,state,run,invalidate,stop:()=>active.current?.abort()};
}

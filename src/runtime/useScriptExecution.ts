import {useState,useEffect,useRef} from 'react';
import {executionCatalog,type RuntimeCatalog} from './server-execution';
import {runBrowserScript} from './browser-script';
import {t} from '../i18n/locale';
import {isWasiLanguage,runWasiProgram} from './wasi-runner';

export function useScriptExecution(languageId:string,sourceText:string,stdin:string,identity='',browserOnly=false) {
  const [catalog,setCatalog]=useState<RuntimeCatalog|null>(null);
  const [checked,setChecked]=useState(false);
  const [catalogAttempt,setCatalogAttempt]=useState(0);
  const [local,setLocal]=useState<{busy:boolean;result?:Awaited<ReturnType<typeof runBrowserScript>>;error?:string}>({busy:false});
  const running=useRef<AbortController|null>(null);
  useEffect(()=>{
    if(browserOnly)return;
    const controller=new AbortController();
    void executionCatalog(AbortSignal.any([controller.signal,AbortSignal.timeout(6000)]))
      .then(value=>{if(!controller.signal.aborted)setCatalog(value);})
      .catch(()=>{if(!controller.signal.aborted)setCatalog(null);})
      .finally(()=>{if(!controller.signal.aborted)setChecked(true);});
    return()=>controller.abort();
  },[browserOnly,catalogAttempt]);
  const refreshCatalog=()=>{
    if(browserOnly||!checked)return;
    setChecked(false);
    setCatalogAttempt(value=>value+1);
  };
  useEffect(()=>{
    setLocal({busy:false});
    return()=>{running.current?.abort();running.current=null;};
  },[languageId,sourceText,stdin,identity]);
  const remote=Boolean(catalog?.languages.some(item=>item.id===languageId&&item.available));
  const browser=(browserOnly||checked)&&!remote&&(languageId==='javascript'||languageId==='typescript'||isWasiLanguage(languageId));
  const ready=remote||browser;
  const stop=()=>{running.current?.abort();running.current=null;setLocal({busy:false});};
  const runLocal=async()=>{
    if(running.current)return;
    const controller=new AbortController();
    running.current=controller;
    setLocal({busy:true});
    try{
      const source=languageId==='typescript'?await (await import('../editor/CodeEditor')).compileScratchScript(sourceText):sourceText;
      const result=isWasiLanguage(languageId)
        ? await runWasiProgram(languageId,source,stdin,controller.signal)
        : await runBrowserScript(source,stdin,controller.signal);
      if(!controller.signal.aborted)setLocal({busy:false,result});
    }catch(error){
      if(!controller.signal.aborted)setLocal({busy:false,error:error instanceof Error?error.message:t('Ошибка программы')});
    }finally{if(running.current===controller)running.current=null;}
  };
  return {catalog,checked,remote,browser,ready,refreshCatalog,local:{...local,stop,run:runLocal}};
}

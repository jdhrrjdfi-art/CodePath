import {isAndroidPreview} from '../platform/environment';
import {useLearning} from '../state/learning-context';
import { t } from '../i18n/locale';
import { lazy, Suspense, useEffect, useState, useRef } from 'react';
import { Download } from 'lucide-react';
import { useSourceDraft } from '../editor/useSourceDraft';
import { sourceFormats } from '../editor/languages';
import { executionLanguages } from '../content/execution-contract.mjs';
import { executionExamples } from '../content/execution-examples.mjs';
import { executionCatalog, type RuntimeCatalog } from '../runtime/server-execution';
import { runBrowserScript } from '../runtime/browser-script';
import { useServerExecution } from '../runtime/useServerExecution';
import { downloadJson } from './Workspace';
import { EditorSettingsAccess } from './EditorSettings';
import { TutorPanel } from './TutorPanel';
import { Button, Loading } from './ui';

const SourceEditor=lazy(()=>import('../editor/CodeEditor').then(module=>({default:module.SourceEditor})));
export function SourceDraftWorkspace({languageId,title}:{languageId:string;title:string}){
  const {profile}=useLearning();
  const known=executionLanguages.find(item=>item.id===languageId);
  const extraSyntax: Record<string,{language:string;extension:string}> = {zig:{language:'plaintext',extension:'zig'},scala:{language:'scala',extension:'scala'},clojure:{language:'clojure',extension:'clj'},perl:{language:'perl',extension:'pl'},sql:{language:'sql',extension:'sql'},groovy:{language:'plaintext',extension:'groovy'},fsharp:{language:'fsharp',extension:'fs'}};
  const syntax=extraSyntax[languageId.replace(/^custom:/,'').toLowerCase()];
  const format=sourceFormats[languageId]??{language:known?.id??syntax?.language??'plaintext',fileName:known?.entry??`main.${syntax?.extension??'txt'}`,starter:known?executionExamples[known.id as keyof typeof executionExamples]:''};
  const draft=useSourceDraft(languageId,'playground',known?executionExamples[known.id as keyof typeof executionExamples]:format.starter);
  const [catalog,setCatalog]=useState<RuntimeCatalog|null>(null);
  const inputDraft=useSourceDraft(languageId,'playground-stdin','');
  const stdin=inputDraft.source;
  const server=useServerExecution(languageId+':'+draft.source+':'+stdin);
  const [checked,setChecked]=useState(false);
  const [local,setLocal]=useState<{busy:boolean;result?:Awaited<ReturnType<typeof runBrowserScript>>;error?:string}>({busy:false});
  const running=useRef<AbortController|null>(null);
  useEffect(()=>{
    const controller=new AbortController();
    void executionCatalog(AbortSignal.any([controller.signal,AbortSignal.timeout(6000)]))
      .then(setCatalog).catch(()=>{}).finally(()=>{if(!controller.signal.aborted)setChecked(true);});
    return()=>controller.abort();
  },[]);
  useEffect(()=>{
    setLocal({busy:false});
    return()=>{running.current?.abort();running.current=null;};
  },[languageId,draft.source,stdin]);
  const remote=Boolean(known&&catalog?.languages.some(item=>item.id===known.id&&item.available));
  const browser=checked&&!remote&&(languageId==='javascript'||languageId==='typescript');
  const ready=remote||browser;
  const execution=browser?{...local,stop:()=>{running.current?.abort();running.current=null;setLocal({busy:false});}}:server;
  const runLocal=async()=>{
    if(running.current)return;
    const controller=new AbortController();
    running.current=controller;
    setLocal({busy:true});
    try{
      const source=languageId==='typescript'?await (await import('../editor/CodeEditor')).compileScratchScript(draft.source):draft.source;
      const result=await runBrowserScript(source,stdin,controller.signal);
      if(!controller.signal.aborted)setLocal({busy:false,result});
    }catch(error){
      if(!controller.signal.aborted)setLocal({busy:false,error:error instanceof Error?error.message:t('Ошибка программы')});
    }finally{if(running.current===controller)running.current=null;}
  };
  if(!draft.loaded||!inputDraft.loaded)return <Loading/>;
  const run=()=>{if(browser)void runLocal();else if(remote&&!server.busy)void server.run({language:known!.id,files:{[format.fileName]:draft.source},entry:format.fileName,stdin});};
  return <div className="learning-page free-workspace source-workspace">
    <div className="workspace-heading"><h1>{title}</h1>{!isAndroidPreview()&&<button className="icon-button" aria-label={t('Скачать код')} onClick={()=>downloadJson('codepath-source.json',{language:languageId,source:draft.source})}><Download size={18}/></button>}</div>
    <section className="code-panel" aria-label={t('Редактор черновика')}><div className="editor-toolbar source-editor-toolbar"><span className="source-editor-filename" title={format.fileName}>{format.fileName}</span><EditorSettingsAccess/></div>
      <div className="monaco-container"><Suspense fallback={<Loading/>}><SourceEditor language={format.language} path={encodeURIComponent(languageId)+'/playground/'+format.fileName} value={draft.source} onChange={draft.update} onRun={run}/></Suspense></div>
      {draft.status !== t('Все изменения сохранены') && <div className="editor-status" role="status">{draft.status}</div>}
      <div className="action-group"><Button disabled={!ready||execution.busy} onClick={run}>{t('Запустить')}</Button>{execution.busy&&<Button variant="secondary" onClick={execution.stop}>{t('Остановить')}</Button>}{browser&&<span>{t('В браузере без Node.js. Ввод доступен в строке stdin.')}</span>}{checked&&!ready&&<span>{t('Для этого языка среда выполнения пока недоступна. Проверка ИИ не является запуском программы.')}</span>}</div>
      <details><summary>{t('Ввод программы')}</summary><textarea aria-label={t('Ввод программы')} maxLength={16000} value={stdin} onChange={event=>inputDraft.update(event.target.value)}/>{inputDraft.status !== t('Все изменения сохранены') && <span role="status">{inputDraft.status}</span>}</details>
      {execution.error&&<p role="alert">{execution.error}</p>}
      {execution.result&&<div role="log" aria-label={t('Вывод программы')}><pre>{execution.result.stdout}</pre>{execution.result.stderr&&<pre>{execution.result.stderr}</pre>}<p>{t(({success:'Программа выполнена',error:'Ошибка программы',canceled:'Выполнение остановлено',timeout:'Превышено время выполнения','output-limit':'Превышен лимит вывода',unavailable:'Исполнитель не подключён'})[execution.result.status])}</p></div>}
    </section>
    {profile.aiSetup?.mode!=='none'&&<TutorPanel languageId="dynamic" dynamicStudy={{subject:{kind:'language',key:languageId.slice(0,100),title},nodeId:'sandbox',title}} exercise={{lessonId:'playground',exerciseId:'sandbox',task:title,code:draft.source,stdout:execution.result?.stdout??'',error:execution.result?.stderr??'',helpLevel:0,solutionViewed:false}} compact/>}
  </div>;
}

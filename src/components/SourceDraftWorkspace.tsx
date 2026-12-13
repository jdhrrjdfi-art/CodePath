import {isWasiLanguage} from '../runtime/wasi-runner';
import notices from '../runtime/wasi-notices.txt?url';
import {LastRun} from './LastRun';
import {useState} from 'react';
import {isAndroidPreview} from '../platform/environment';
import {useLearning} from '../state/learning-context';
import { t } from '../i18n/locale';
import { lazy, Suspense } from 'react';
import { Download } from 'lucide-react';
import { useSourceDraft } from '../editor/useSourceDraft';
import { sourceFormats } from '../editor/languages';
import { executionLanguages } from '../content/execution-contract.mjs';
import { executionExamples } from '../content/execution-examples.mjs';
import { useScriptExecution } from '../runtime/useScriptExecution';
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
  const inputDraft=useSourceDraft(languageId,'playground-stdin','');
  const stdin=inputDraft.source;
  const server=useServerExecution(languageId+':'+draft.source+':'+stdin);
  const {checked,remote,browser,ready,local}=useScriptExecution(languageId,draft.source,stdin);
  const execution=browser?local:server;
  const [unavailable,setUnavailable]=useState(false);
  if(!draft.loaded||!inputDraft.loaded)return <Loading/>;
  const run=()=>{if(!ready){setUnavailable(checked);return;}setUnavailable(false);if(browser)void local.run();else if(remote&&!server.busy)void server.run({language:known!.id,files:{[format.fileName]:draft.source},entry:format.fileName,stdin});};
  return <div className="learning-page free-workspace source-workspace">
    <div className="workspace-heading"><h1>{title}</h1>{!isAndroidPreview()&&<button className="icon-button" aria-label={t('Скачать код')} onClick={()=>downloadJson('codepath-source.json',{language:languageId,source:draft.source})}><Download size={18}/></button>}</div>
    <section className="code-panel" aria-label={t('Редактор черновика')}><div className="editor-toolbar source-editor-toolbar"><span className="source-editor-filename" title={format.fileName}>{format.fileName}</span><EditorSettingsAccess/></div>
      <div className="monaco-container"><Suspense fallback={<Loading/>}><SourceEditor language={format.language} path={encodeURIComponent(languageId)+'/playground/'+format.fileName} value={draft.source} onChange={draft.update} onRun={run}/></Suspense></div>
      {draft.status !== t('Все изменения сохранены') && <div className="editor-status" role="status">{draft.status}</div>}
      <div className="action-group"><Button disabled={!checked||execution.busy} onClick={run}>{t('Запустить')}</Button>{execution.busy&&<Button variant="secondary" onClick={execution.stop}>{t('Остановить')}</Button>}{unavailable&&!ready&&<span role="status">{t('Запуск этого языка пока недоступен')}</span>}</div>
      <details><summary>{t('Ввод программы')}</summary>{browser&&!isWasiLanguage(languageId)&&<span>{t('Ввод доступен в строке stdin')}</span>}<textarea aria-label={t('Ввод программы')} maxLength={16000} value={stdin} onChange={event=>inputDraft.update(event.target.value)}/>{inputDraft.status !== t('Все изменения сохранены') && <span role="status">{inputDraft.status}</span>}</details>
      {browser&&isWasiLanguage(languageId)&&<a className="subtle-link" target="_blank" rel="noopener noreferrer" href={notices}>{t('Лицензии сред выполнения')}</a>}
      <LastRun language={languageId} busy={execution.busy} result={execution.result}/>
      {execution.error&&<p role="alert">{execution.error}</p>}
      {execution.result&&<div role="log" aria-label={t('Вывод программы')}><pre>{execution.result.stdout}</pre>{execution.result.stderr&&<pre>{execution.result.stderr}</pre>}<p>{t(({success:'Программа выполнена',error:'Ошибка программы',canceled:'Выполнение остановлено',timeout:'Превышено время выполнения','output-limit':'Превышен лимит вывода',unavailable:'Исполнитель не подключён'})[execution.result.status])}</p></div>}
    </section>
    {profile.aiSetup?.mode!=='none'&&<TutorPanel languageId="dynamic" dynamicStudy={{subject:{kind:'language',key:languageId.slice(0,100),title},nodeId:'sandbox',title}} exercise={{lessonId:'playground',exerciseId:'sandbox',task:title,code:draft.source,stdout:execution.result?.stdout??'',error:execution.result?.stderr??'',helpLevel:0,solutionViewed:false}} compact/>}
  </div>;
}

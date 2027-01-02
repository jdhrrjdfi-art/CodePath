import { fetchTutor } from '../ai/tutor-fetch';
import {lazy,Suspense,useEffect,useRef,useState} from 'react';
import type {DynamicActivity,DynamicProgram,GeneratedMaterial,FormulaCheck} from '../domain/dynamic';
import type {Profile} from '../domain/types';
import {useLearning} from '../state/learning-context';
import {useSourceDraft} from '../editor/useSourceDraft';
import {loadProfile} from '../storage/database';
import {sameTutorPermission} from '../domain/ai-consent';
import {tutorApi} from '../ai/client';
import {tutorClientTimeoutMs} from '../ai/request-timeout';
import {currentInterfaceLanguage,t} from '../i18n/locale';
import {reviewSpecification,validateModelReview} from '../content/model-review.mjs';
import {activityProgress} from '../learning/dynamic';
import {Button,Loading} from './ui';
import {normalizedLanguage} from '../content/execution-contract.mjs';
import {isWasiLanguage} from '../runtime/wasi-runner';
import {useScriptExecution} from '../runtime/useScriptExecution';
import {usePython} from '../runtime/python/usePython';
import { checkServerPractice } from '../learning/server-practice';
import { TutorPanel } from './TutorPanel';
import { useSurfaceMotion } from '../appearance/motion';
import type { TutorFailure } from '../ai/error-help';
import type { TutorExercise } from '../ai/contracts';
const SourceEditor=lazy(()=>import('../editor/CodeEditor').then(m=>({default:m.SourceEditor})));
type PendingVerdict={code:string;check:FormulaCheck;account?:string;permission?:Profile['aiConsent']};
export function ReviewedCodeActivity({activity,material,program,nodeId,onAdvance,hasNext}:{activity:DynamicActivity;material:GeneratedMaterial;program:DynamicProgram;nodeId:string;onAdvance:()=>void;hasNext:boolean}) {
  const {profile,dispatchDynamic,saveState,storageSessionIssue}=useLearning();
  const language=program.request.subject.title;
  const known=normalizedLanguage(language);
  const editorLanguage=program.request.subject.kind==='language'&&known.known ? known.id : ({csharp:'csharp','c++':'cpp','c#':'csharp',js:'javascript',ts:'typescript'} as Record<string,string>)[program.request.subject.key]??program.request.subject.key;
  const draft=useSourceDraft('dynamic',`review:${program.id}:${nodeId}:${material.id}:${activity.id}`,activity.starter??'');
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const [pendingVerdict,setPendingVerdict]=useState<PendingVerdict|null>(null);
  const [failure,setFailure]=useState<TutorFailure|null>(null);
  const verification=material.content.practice.kind==='model-review-v1'?material.content.practice.verification:undefined;
  const feedback=useRef<HTMLDivElement>(null);
  const active=useRef<AbortController|null>(null),latest=useRef(profile);latest.current=profile;
  const latestSource=useRef(draft.source);latestSource.current=draft.source;
  const progress=activityProgress(program,nodeId,activity.id),last=progress.attempts.at(-1);
  const passedCurrent=hasNext&&progress.attempts.some(attempt=>attempt.passed&&attempt.code===draft.source);
  useSurfaceMotion(feedback,progress.attempts.length,'result',Boolean(last));
  // Reading the same permissions back from IndexedDB can clone the objects.
  // An unrelated autosave must not cancel a running Python check.
  const permission = profile.aiConsent;
  const setupKey = JSON.stringify(profile.aiSetup);
  useEffect(()=>{active.current?.abort();setError('');setFailure(null);},[
    draft.source, program.id, nodeId, activity.id, profile.settings.cloudSyncAccountId, setupKey,
    permission?.enabled, permission?.at, permission?.automaticErrors?.enabled, permission?.automaticErrors?.at,
  ]);
  useEffect(()=>()=>active.current?.abort(),[]);
  async function saveVerdict(verdict:PendingVerdict) {
    // Keep the completed check in memory until the local transaction succeeds.
    // A retry here never asks a model or executes the code again.
    setPendingVerdict(verdict);
    const {code,check}=verdict;
    await dispatchDynamic({kind:'activity-attempt',programId:program.id,nodeId,activityId:activity.id,code,check},'durable');
    setPendingVerdict(null);
    if(!check.passed&&latestSource.current===code){
      const execution=check.assessment==='execution';
      setFailure({id:crypto.randomUUID(),exercise:{lessonId:nodeId,exerciseId:activity.id,task:activity.prompt,code,
        stdout:execution?check.rows.map(row=>String(row.actual??'')).join('\n').slice(0,12000):'',
        error:execution?(check.error??t('Вывод не совпал с условием')).slice(0,3000):check.feedback??'',helpLevel:progress.hintLevel}});
    }
  }
  async function retrySaving() {
    if(!pendingVerdict||busy||storageSessionIssue||saveState==='saving')return;
    setBusy(true);setError('');
    try{
      const stored=await loadProfile();
      if(!stored||stored.settings.cloudSyncAccountId!==pendingVerdict.account||latest.current.settings.cloudSyncAccountId!==pendingVerdict.account)throw new Error(t('Аккаунт изменился во время проверки'));
      if(pendingVerdict.check.assessment==='model'&&(!stored.aiConsent?.enabled||!latest.current.aiConsent?.enabled||
        stored.aiSetup?.mode==='none'||latest.current.aiSetup?.mode==='none'||!sameTutorPermission(stored.aiConsent,pendingVerdict.permission,false)||
        !sameTutorPermission(latest.current.aiConsent,pendingVerdict.permission,false)))throw new Error(t('Разрешение на ИИ изменилось или не сохранено. Проверь его перед новым запросом.'));
      await saveVerdict(pendingVerdict);
    }catch(problem){setError(t((problem as Error).message));}
    finally{setBusy(false);}
  }
  async function review() {
    if(busy||profile.aiSetup?.mode==='none'||!profile.aiConsent?.enabled||saveState!=='saved'||storageSessionIssue||!draft.loaded||!draft.source.trim()||draft.source.length>12000||progress.attempts.length>=200)return;
    const controller=new AbortController();active.current=controller;setBusy(true);setError('');
    const permission=profile.aiConsent,account=profile.settings.cloudSyncAccountId,code=draft.source;
    let timer:ReturnType<typeof setTimeout>|undefined;
    try {
      const confirm=async()=>{const stored=await loadProfile();controller.signal.throwIfAborted();if(stored?.version!==1||stored.settings.cloudSyncAccountId!==account||!sameTutorPermission(stored.aiConsent,permission,false)||!latest.current.aiConsent?.enabled)throw new Error(t('Разрешение на ИИ изменилось или не сохранено. Проверь его перед новым запросом.'));};
      await confirm();
      const status=await tutorApi.status(controller.signal);
      if(!status.available||!status.session)throw new Error(t('Наставник сейчас недоступен'));
      timer=setTimeout(()=>controller.abort(),tutorClientTimeoutMs(status.engine));
      let reviewResult: unknown;
      if(status.session==='browser-local'){
        const instructions=reviewSpecification(currentInterfaceLanguage()).instructions;
        const answer=await tutorApi.ask({question:instructions+' Верни только JSON с полями passed и feedback.',review:{language,prompt:activity.prompt,code}},status.session,controller.signal);
        reviewResult=JSON.parse(answer.text.trim().replace(/^```(?:json)?\s*/iu,'').replace(/\s*```$/u,''));
      }else{
        const response=await fetchTutor('/api/tutor',{method:'POST',signal:controller.signal,headers:{'Content-Type':'application/json','X-CodePath-Session':status.session},body:JSON.stringify({intent:'activity-review',consent:true,question:'Review the submitted solution for this exact task',languageId:'dynamic',completedLessonIds:[],interfaceLanguage:currentInterfaceLanguage(),review:{language,prompt:activity.prompt,code}})});
        const body=await response.json();if(!response.ok)throw new Error(body.error??t('Не удалось получить ответ'));
        if(body.source!=='external-model'||!['local','cloud'].includes(body.providerKind))throw new Error('Источник ответа не подтверждён');
        reviewResult=body.review;
      }
      const result=validateModelReview(reviewResult);
      await confirm();controller.signal.throwIfAborted();
      const check:FormulaCheck={passed:result.passed,rows:[],error:null,assessment:'model',feedback:result.feedback};
      await saveVerdict({code,check,account,permission});
    }catch(problem){if(!controller.signal.aborted)setError((problem as Error).message);}
    finally{clearTimeout(timer);if(active.current===controller)active.current=null;setBusy(false);}
  }
  async function checkExecution(){
    if(!verification||busy||!draft.loaded||!draft.source.trim()||saveState!=='saved'||storageSessionIssue||progress.attempts.length>=200)return;
    const controller=new AbortController(),code=draft.source,account=profile.settings.cloudSyncAccountId;
    active.current=controller;setBusy(true);setError('');
    const timeout=setTimeout(()=>controller.abort(),240000);
    try{
      const stored=await loadProfile();controller.signal.throwIfAborted();
      if(stored?.settings.cloudSyncAccountId!==account)throw new Error(t('Аккаунт изменился во время проверки'));
      const check=await checkServerPractice(verification,activity.id,code,controller.signal);
      controller.signal.throwIfAborted();const after=await loadProfile();
      if(after?.settings.cloudSyncAccountId!==account||latest.current.settings.cloudSyncAccountId!==account)throw new Error(t('Аккаунт изменился во время проверки'));
      await saveVerdict({code,check,account});
    }catch(problem){if(!controller.signal.aborted)setError((problem as Error).message);}
    finally{clearTimeout(timeout);if(active.current===controller){active.current=null;setBusy(false);}}
  }
  const help:TutorExercise={lessonId:nodeId,exerciseId:activity.id,task:activity.prompt,code:draft.source,stdout:'',error:error||last?.check?.error||'',helpLevel:progress.hintLevel,solutionViewed:Boolean(progress.solutionViewedAt)};
  return <section className="dynamic-code panel reviewed-code-activity">
    <div className="dynamic-editor monaco-container" style={{height:Math.min(420,Math.max(126,(draft.source.split('\n').length+1)*24+28))}}><Suspense fallback={<Loading/>}>{draft.loaded&&<SourceEditor compact path={`review/${program.id}/${nodeId}/${activity.id}`} language={editorLanguage} value={draft.source} onChange={draft.update}/>}</Suspense></div>
    {draft.status!==t('Все изменения сохранены')&&<p role="status" className="lesson-save-status">{draft.status}</p>}
    {!verification && program.request.subject.kind==='language' && (['javascript','typescript','python'].includes(editorLanguage)||isWasiLanguage(editorLanguage)) &&
      <LessonConsole key={material.id+':'+activity.id} language={editorLanguage} source={draft.source} disabled={!draft.loaded||busy}/>}
    <div className="action-group">
      {pendingVerdict?<Button disabled={busy||saveState==='saving'||Boolean(storageSessionIssue)} onClick={()=>void retrySaving()}>{t(busy?'Сохраняем результат…':'Повторить сохранение')}</Button>:
        <Button disabled={busy||(!passedCurrent&&((!verification&&(profile.aiSetup?.mode==='none'||!profile.aiConsent?.enabled))||!draft.loaded||!draft.source.trim()||draft.source.length>12000||saveState!=='saved'||Boolean(storageSessionIssue)||progress.attempts.length>=200))} onClick={()=>{if(passedCurrent)onAdvance();else void(verification?checkExecution():review());}}>{busy?t(verification?'Выполняем реальные тесты…':'ИИ разбирает решение…'):t(passedCurrent?'Следующее задание':'Проверить')}</Button>}
      {busy&&!pendingVerdict&&<Button variant="secondary" onClick={()=>active.current?.abort()}>{t('Остановить')}</Button>}
    </div>
    {pendingVerdict&&!busy&&<p role="alert">{t('Результат проверки не сохранён. Можно повторить сохранение без новой проверки.')}</p>}
    {error&&<p role="alert">{error}</p>}
    {last?.code===draft.source&&last.check?.assessment==='model'&&<p role="status">{last.check.feedback} <span className="lesson-check-note">{t('Оценка ИИ без запуска кода.')}</span></p>}
    {last?.code===draft.source&&last.check?.assessment==='execution'&&<div role="status" ref={feedback}>{last.check.error&&<pre>{last.check.error}</pre>}{last.check.rows.map((row,index)=><p key={index}>{t(row.passed?'Тест пройден':'Вывод не совпал с условием')} {index+1}</p>)}</div>}
    {program.providerKind!=='prepared'&&<TutorPanel languageId="dynamic" compact exercise={help} failure={failure} dynamicStudy={{subject:program.request.subject,nodeId,title:activity.title}} onHelp={solution=>dispatchDynamic({kind:solution?'activity-solution':'activity-hint',programId:program.id,nodeId,activityId:activity.id})}/>}
  </section>;
}


// A manual run shows actual output. Only a verified test or a separate review
// can award progress, and the learner's input never goes into the review.
function LessonConsole({language,source,disabled}:{language:string;source:string;disabled:boolean}){
  const [stdin,setStdin]=useState('');
  const python=usePython(()=>{});
  const {local}=useScriptExecution(language,source,stdin,'lesson',true);
  const isPython=language==='python';
  const busy=isPython?python.busy:local.busy;
  const result=isPython?python.execution:local.result;
  const error=isPython?python.execution?.error:local.error;
  useEffect(()=>python.invalidate(),[python.invalidate,source,stdin]);
  return <section className="lesson-console">
    <details><summary>{t('Ввод программы')}</summary>
      <textarea aria-label={t('Ввод программы')} value={stdin} maxLength={16000} onChange={event=>setStdin(event.target.value)}/>
    </details>
    <div className="action-group">
      <Button variant="secondary" disabled={disabled||busy||!source.trim()} onClick={()=>{
        if(isPython)void python.run(source,[],{stdin});else void local.run();
      }}>{t('Запустить')}</Button>
      {busy&&<Button variant="secondary" onClick={isPython?python.stop:local.stop}>{t('Остановить')}</Button>}
      {!isPython&&!isWasiLanguage(language)&&<span>{t('В браузере без Node.js. Ввод доступен в строке stdin.')}</span>}
    </div>
    {result&&<div role="log" aria-label={t('Вывод программы')}>
      <pre>{result.stdout}{result.stderr}</pre>
      {t(result.status==='timeout'?'Превышено время выполнения':result.status==='output-limit'?'Превышен лимит вывода':
        result.status==='stopped'?'Выполнение остановлено':result.status==='success'?'Программа выполнена':'Ошибка программы')}
    </div>}
    {error&&<pre role="alert">{error}</pre>}
  </section>;
}

import {dailyLimit} from '../content/provider-limit.mjs';
import {useEffect,useRef,useState} from 'react';
import {useLearning} from '../state/learning-context';
import {useGeneration} from '../state/generation-context';
import {generationPending,generationTargetsMatch} from '../ai/generation-jobs';
import {tutorApi} from '../ai/client';
import {learningSubject,planContext} from '../learning/learning-request';
import {normalizedLanguage} from '../content/execution-contract.mjs';
import type { DynamicProgram } from '../domain/dynamic';
import {nextPersonalNodeId} from '../learning/navigation';
import {Button} from './ui';
import {GenerationProgress} from './GenerationProgress';
import {t,currentInterfaceLanguage} from '../i18n/locale';
import { usesDeviceTutor } from '../ai/tutor-fetch';

export function ContinueLearning({language,title,subjectKind='language',subjectKey,variant,cardAction=false,restoreFailure=false,resumeProgram}:{language:string;title:string;subjectKind?:'language'|'topic';subjectKey?:string;courseId?:string;variant?:'primary'|'secondary';cardAction?:boolean;restoreFailure?:boolean;resumeProgram?:DynamicProgram}){
 const {profile,saveState}=useLearning(),generation=useGeneration();
 const [error,setError]=useState(''),[requested,setRequested]=useState(false),[initiated,setInitiated]=useState(false);
 const starting=useRef(false),jobId=useRef<string|null>(null);
 const subject=learningSubject({kind:subjectKind,key:subjectKey??(language==='custom-language'?'custom-language:'+normalizedLanguage(title).id:language),title});
 const target={kind:'plan' as const,requestKey:subject.kind+':'+subject.key,guided:true};
 const programs=Object.values(profile.dynamicLearning?.programs??{}).filter(program=>program.providerKind!=='prepared'&&program.request.subject.kind===subjectKind&&(learningSubject(program.request.subject).key===subject.key||program.request.subject.title===subject.title)&&program.accepted).sort((a,b)=>b.accepted!.at.localeCompare(a.accepted!.at)||b.createdAt.localeCompare(a.createdAt));
 const locale=currentInterfaceLanguage();
 // A progress card must resume its displayed program. The language-choice screen can still request a new plan.
 const program=resumeProgram??programs.find(program=>program.request.locale===locale);
 const disabledAI=!profile.aiConsent?.enabled || profile.aiSetup?.mode==='none';
 const offlineAndroid=usesDeviceTutor(profile.aiSetup?.mode);
 const active=generation.jobs.find(job=>generationTargetsMatch(job,target)&&generationPending(job));
 const latestJob=generation.jobs.filter(job=>generationTargetsMatch(job,target)).sort((a,b)=>b.createdAt-a.createdAt)[0];
 const failed=latestJob?.input.request.locale===locale&&latestJob?.phase==='failed'&&!active&&(!program||Date.parse(program.accepted!.at)<latestJob.createdAt);
 async function start(){
   if(starting.current||active||!generation.ready)return;
   starting.current=true;setInitiated(true);setRequested(true);setError('');
   try{
     const status=await tutorApi.status(AbortSignal.timeout(12000));
     if(!status.available||!status.session){setError(t('Помощник не подключён'));return;}
     const {revisionNote,...context}=planContext(profile,subject);
     await generation.start({intent:'curriculum-plan',planFormat:'ten-lessons-v1',request:{subject,...context,locale:currentInterfaceLanguage()},curriculum:null,nodeId:null,revisionNote,lessonFormat:'activities-v2'},target,status.session);
   }catch{setError(t('Не удалось проверить подключение.'));}
   finally{starting.current=false;setRequested(false);}
 }
 useEffect(()=>{if(active)jobId.current=active.id;const generated=jobId.current?profile.dynamicLearning?.programs[jobId.current]:undefined;if(generated?.guide&&generated.request.locale===locale)window.location.hash='/studio/'+generated.id+'/'+generated.guide.currentNodeId;},[active,profile.dynamicLearning,locale]);
 return <div className={'interest-course-progress'+(cardAction?' card-progress':'')}><Button variant={variant} aria-label={cardAction?t('Продолжить обучение'):undefined} disabled={(!disabledAI&&Boolean(active))||requested||!generation.ready||saveState!=='saved'} onClick={()=>{
  if (disabledAI) { window.location.hash = '/settings?section=ai'; return; }
  if (offlineAndroid) {
    window.location.hash = '/learn/device-lesson?' + new URLSearchParams({ topic: title, subject: subject.key });
    return;
  }
  if(program){const node=nextPersonalNodeId(program);window.location.hash='/studio/'+program.id+(node?'/'+node:'');return;}
  void start();
 }}>{t('Продолжить обучение')}</Button>
 {!disabledAI&&active&&<GenerationProgress target={active.target}/>}
 {initiated&&!active&&!failed&&generation.error&&<p role="alert">{generation.error}</p>}
 {error&&<p role="status">{error} <a href="#/settings?section=ai">{t('Настройки ИИ')}</a></p>}
 {!offlineAndroid&&!disabledAI&&failed&&(initiated||restoreFailure)&&<p role="alert">{t(latestJob?.error===dailyLimit?dailyLimit:latestJob?.error?.startsWith('Остатка ')?latestJob.error:'Не удалось подготовить занятие')} · <button type="button" className="subtle-link" disabled={requested||Boolean(active)} onClick={()=>void start()}>{t('Повторить')}</button></p>}
 </div>;
}

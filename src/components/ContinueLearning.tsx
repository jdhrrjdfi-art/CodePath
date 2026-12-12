import {useEffect,useRef,useState} from 'react';
import {useLearning} from '../state/learning-context';
import {useGeneration} from '../state/generation-context';
import {generationPending,generationTargetsMatch} from '../ai/generation-jobs';
import {watchTutorStatus} from '../ai/client';
import type {TutorStatus} from '../ai/contracts';
import {normalizedLanguage} from '../content/execution-contract.mjs';
import {courses,lessonCatalog} from '../content/catalog';
import {topicFacts} from '../learning/dynamic';
import {nextPersonalNodeId} from '../learning/navigation';
import {Button} from './ui';
import {t,currentInterfaceLanguage} from '../i18n/locale';
import {isAndroidPreview,isAndroidSharedServer} from '../platform/environment';

export function ContinueLearning({language,title,subjectKind='language',subjectKey,cardAction=false}:{language:string;title:string;subjectKind?:'language'|'topic';subjectKey?:string;courseId?:string;cardAction?:boolean}){
 const {profile,saveState}=useLearning(),generation=useGeneration();
 const [status,setStatus]=useState<TutorStatus>({available:false,session:null}),[error,setError]=useState(''),[requested,setRequested]=useState(false);
 const starting=useRef(false),jobId=useRef<string|null>(null);
 const subject={kind:subjectKind,key:subjectKey??(language==='custom-language'?'custom-language:'+normalizedLanguage(title).id:language),title};
 const programs=Object.values(profile.dynamicLearning?.programs??{}).filter(program=>program.providerKind!=='prepared'&&program.request.subject.kind===subjectKind&&(program.request.subject.key===subject.key||program.request.subject.title===title)&&program.accepted).sort((a,b)=>b.accepted!.at.localeCompare(a.accepted!.at)||b.createdAt.localeCompare(a.createdAt));
 const program=programs[0];
 const disabledAI=!profile.aiConsent?.enabled || profile.aiSetup?.mode==='none';
 const offlineAndroid=isAndroidPreview()&&!isAndroidSharedServer();
 const active=generation.jobs.find(job=>job.input.request.subject.key===subject.key&&generationPending(job));
 const latestJob=generation.jobs.filter(job=>job.input.request.subject.key===subject.key).sort((a,b)=>b.createdAt-a.createdAt)[0];
 const failed=latestJob?.phase==='failed'&&!active&&(!program||Date.parse(program.accepted!.at)<latestJob.createdAt);
 useEffect(()=>{if(disabledAI||offlineAndroid)return;const controller=new AbortController();void watchTutorStatus(setStatus,controller.signal).catch(()=>{});return()=>controller.abort();},[disabledAI,offlineAndroid]);
 useEffect(()=>{
  if(!requested||starting.current||!profile.aiConsent?.enabled||saveState!=='saved'||!status.session||!generation.ready)return;
  starting.current=true;
  const goal=profile.languageLearning?.[language]?.goal;
  const savedGoal=profile.settings.forecastGoals?.[language];
  const history=profile.attempts.filter(item=>courses.find(course=>course.id===(item.courseId??lessonCatalog.find(lesson=>lesson.id===item.lessonId)?.courseId))?.languageIds.includes(language)).sort((a,b)=>Date.parse(a.at)-Date.parse(b.at)).slice(-6).map(item=>({lesson:item.lessonId,passed:item.passed,assisted:Boolean(item.assistance?.hintLevel||item.assistance?.solutionViewedAt||item.assistance?.relatedSolutionViewedAt)}));
  const preparedTopics=Object.values(profile.dynamicLearning?.programs??{}).filter(item=>item.providerKind==='prepared'&&item.request.subject.key===language).flatMap(item=>Object.entries(item.progress).filter(([,progress])=>progress.activities?.completedAt).map(([nodeId,progress])=>{const facts=topicFacts(progress);return {title:item.accepted?.curriculum.nodes.find(node=>node.id===nodeId)?.title.slice(0,60),passed: facts.practice.filter(attempt=>attempt.passed).length,independent:facts.practice.filter(attempt=>attempt.passed&&!attempt.assisted).length};})).slice(-3);
  const independent = history.filter(item => item.passed && !item.assisted).length;
  const struggling = history.slice(-3).filter(item => !item.passed || item.assisted).length >= 2;
  const experience = profile.learningPreferences?.experience ?? 'beginner';
  const level = experience === 'beginner' && independent >= 4 ? 'familiar' : experience;
  const evidence = { recentResults: history, preparedTopics, goalKind: goal?.kind, daysPerWeek: savedGoal?.daysPerWeek, dailyGoal: profile.learningPreferences?.dailyGoal };
  while (JSON.stringify(evidence).length > 1000 && preparedTopics.length) preparedTopics.shift();
  while (JSON.stringify(evidence).length > 1000 && history.length) history.shift();
  void generation.start({intent:'curriculum-plan',planFormat:'ten-lessons-v1',request:{subject,goal:(savedGoal?.goal.trim()||goal?.description.trim()||title).slice(0,600),level,style:struggling?'step-by-step':'examples',locale:currentInterfaceLanguage()},curriculum:null,nodeId:null,revisionNote:JSON.stringify(evidence),lessonFormat:'activities-v2'}, {kind:'plan',requestKey:subjectKind+':'+subject.key,guided:true},status.session).catch(problem=>setError(problem.message)).finally(()=>{starting.current=false;setRequested(false);});
 },[requested,language,title,subjectKind,subjectKey,profile.aiConsent?.enabled,saveState,status.session,generation.ready]);
 useEffect(()=>{if(active)jobId.current=active.id;const generated=jobId.current?profile.dynamicLearning?.programs[jobId.current]:undefined;if(generated?.guide)window.location.hash='/studio/'+generated.id+'/'+generated.guide.currentNodeId;},[active,profile.dynamicLearning]);
 return <div className={'interest-course-progress'+(cardAction?' card-progress':'')}><Button aria-label={cardAction?t('Продолжить обучение'):undefined} disabled={(!disabledAI&&Boolean(active))||requested||saveState!=='saved'} onClick={()=>{
  if (disabledAI) { window.location.hash = '/settings?section=ai'; return; }
  if (offlineAndroid) {
    window.location.hash = '/learn/device-lesson?' + new URLSearchParams({ topic: title, subject: subject.key });
    return;
  }
  setError('');if(!status.available||!status.session){window.location.hash='/settings?section=ai';return;}
  if(program){const node=nextPersonalNodeId(program);window.location.hash='/studio/'+program.id+(node?'/'+node:'');return;}
  const requestKey=subjectKind+':'+subject.key;
  if(generation.jobs.some(job=>job.target.kind==='plan'&&generationPending(job)&&generationTargetsMatch(job,{kind:'plan',requestKey}))){setError(t('Программа для этого курса уже готовится'));return;}
  setRequested(true);
 }}>{t('Продолжить обучение')}</Button>
 {!disabledAI&&active&&<p role="status">{t('Готовим следующее занятие')}</p>}
 {error&&<p role="status">{error}</p>}
 {!offlineAndroid&&!disabledAI&&failed&&<p role="alert">{t('Не удалось подготовить занятие')} · <button type="button" className="subtle-link" disabled={requested||Boolean(active)} onClick={()=>{if(!profile.aiConsent?.enabled||!status.available||!status.session){window.location.hash='/settings?section=ai';return;}setError('');setRequested(true);}}>{t('Повторить')}</button></p>}
 </div>;
}

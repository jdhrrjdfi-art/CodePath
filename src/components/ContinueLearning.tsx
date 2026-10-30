import {useEffect,useRef,useState} from 'react';
import {useLearning} from '../state/learning-context';
import {useGeneration} from '../state/generation-context';
import {generationPending} from '../ai/generation-jobs';
import {watchTutorStatus} from '../ai/client';
import type {TutorStatus} from '../ai/contracts';
import {normalizedLanguage} from '../content/execution-contract.mjs';
import {courses,lessonCatalog} from '../content/catalog';
import {topicFacts} from '../learning/dynamic';
import {recommendLesson} from '../adaptive/recommendation';
import {openLesson,nextPersonalNodeId} from '../learning/navigation';
import {Button} from './ui';
import {t,currentInterfaceLanguage} from '../i18n/locale';
import {hasPreparedCourse,preparedCourseId,preparedProgramId} from '../content/prepared/catalog';

export function ContinueLearning({language,title,subjectKind='language',subjectKey}:{language:string;title:string;subjectKind?:'language'|'topic';subjectKey?:string}){
 const {profile,setAiConsent,saveState,dispatchDynamic}=useLearning(),generation=useGeneration();
 const [status,setStatus]=useState<TutorStatus>({available:false,session:null}),[error,setError]=useState(''),[requested,setRequested]=useState(false);
 const starting=useRef(false),jobId=useRef<string|null>(null);
 const subject={kind:subjectKind,key:subjectKey??(language==='custom-language'?'custom-language:'+normalizedLanguage(title).id:language),title};
 const programs=Object.values(profile.dynamicLearning?.programs??{}).filter(program=>program.providerKind!=='prepared'&&program.request.subject.kind===subjectKind&&(program.request.subject.key===subject.key||program.request.subject.title===title)&&program.accepted).reverse();
 const program=programs[0];
 const preparedMode=profile.aiSetup?.mode==='none';
 const preparedCourse=courses.filter(course=>course.status==='available'&&course.languageIds.includes(language)).sort((a,b)=>a.languageIds.length-b.languageIds.length)[0];
 const preparedLesson=preparedCourse?recommendLesson(profile,preparedCourse.id):undefined;
 const active=generation.jobs.find(job=>job.input.request.subject.key===subject.key&&generationPending(job));
 useEffect(()=>{if(preparedMode)return;const controller=new AbortController();void watchTutorStatus(setStatus,controller.signal).catch(()=>{});return()=>controller.abort();},[preparedMode]);
 useEffect(()=>{
  if(!requested||starting.current||!profile.aiConsent?.enabled||saveState!=='saved'||!status.session||!generation.ready)return;
  starting.current=true;
  const goal=profile.languageLearning?.[language]?.goal;
  const savedGoal=profile.settings.forecastGoals?.[language];
  const history=profile.attempts.filter(item=>courses.find(course=>course.id===(item.courseId??lessonCatalog.find(lesson=>lesson.id===item.lessonId)?.courseId))?.languageIds.includes(language)).slice(-6).map(item=>({lesson:item.lessonId,passed:item.passed,assisted:Boolean(item.assistance?.hintLevel||item.assistance?.solutionViewedAt||item.assistance?.relatedSolutionViewedAt)}));
  const preparedTopics=Object.values(profile.dynamicLearning?.programs??{}).filter(item=>item.providerKind==='prepared'&&item.request.subject.key===language).flatMap(item=>Object.entries(item.progress).filter(([,progress])=>progress.activities?.completedAt).map(([nodeId,progress])=>{const facts=topicFacts(progress);return {title:item.accepted?.curriculum.nodes.find(node=>node.id===nodeId)?.title.slice(0,60),passed: facts.practice.filter(attempt=>attempt.passed).length,independent:facts.practice.filter(attempt=>attempt.passed&&!attempt.assisted).length};})).slice(-3);
  void generation.start({intent:'curriculum-plan',planFormat:'ten-lessons-v1',request:{subject,goal:(savedGoal?.goal.trim()||goal?.description.trim()||title).slice(0,600),level:'beginner',style:'examples',locale:currentInterfaceLanguage()},curriculum:null,nodeId:null,revisionNote:JSON.stringify({recentResults:history.slice(-4),preparedTopics,goalKind:goal?.kind,daysPerWeek:savedGoal?.daysPerWeek,dailyGoal:profile.learningPreferences?.dailyGoal}).slice(0,1000),lessonFormat:'activities-v2'}, {kind:'plan',guided:true},status.session).catch(problem=>setError(problem.message)).finally(()=>{starting.current=false;setRequested(false);});
 },[requested,profile.aiConsent?.enabled,saveState,status.session,generation.ready]);
 useEffect(()=>{if(active)jobId.current=active.id;const generated=jobId.current?profile.dynamicLearning?.programs[jobId.current]:undefined;if(generated?.guide)window.location.hash='/studio/'+generated.id+'/'+generated.guide.currentNodeId;},[active,profile.dynamicLearning]);
 return <div className="interest-course-progress">{preparedMode&&preparedCourse&&<p>{t('Готовый курс')}: {preparedCourse.title}</p>}{preparedMode&&hasPreparedCourse(language)&&<p>{currentInterfaceLanguage()==='en'?'Lessons':'Занятия'} {Object.values(profile.dynamicLearning?.programs[preparedProgramId]?.progress??{}).filter(progress=>progress.activities?.completedAt).length}/10</p>}<Button disabled={(!preparedMode&&Boolean(active))||requested||saveState!=='saved'||(!preparedMode&&!program&&!generation.ready)} onClick={()=>{
  if(preparedMode){if(hasPreparedCourse(language)){dispatchDynamic({kind:'prepared-start',courseId:preparedCourseId,locale:currentInterfaceLanguage()});const ready=profile.dynamicLearning?.programs[preparedProgramId];const node=ready?ready.accepted?.curriculum.nodes.find(item=>!ready.progress[item.id]?.activities?.completedAt)?.id:'greetings';window.location.hash='/prepared/'+preparedCourseId+(node?'/'+node:'');return;}if(preparedLesson){openLesson(preparedLesson);return;}setError(t('Готовый курс для этого языка ещё не подготовлен'));return;}
  setError('');if(program){const node=nextPersonalNodeId(program);window.location.hash='/studio/'+program.id+(node?'/'+node:'');return;}
  if(!status.available||!status.session){setError(t('Подключи помощника в настройках'));return;}
  if(!profile.aiConsent?.enabled)setAiConsent(true);setRequested(true);
 }}>{t('Продолжить обучение')}</Button>
 {!preparedMode&&active&&<p role="status">{t('Готовим следующее занятие')}</p>}
 {(error||!preparedMode&&!status.available)&&<p role="status">{error||t('Помощник не подключён')} <a href="#/settings?section=ai">{t('Настройки ИИ')}</a></p>}
 {!preparedMode&&generation.jobs.filter(job=>job.input.request.subject.key===subject.key&&job.phase==='failed').slice(-1).map(job=><p role="alert" key={job.id}>{t(job.error??'Не удалось подготовить занятие')}</p>)}
 </div>;
}

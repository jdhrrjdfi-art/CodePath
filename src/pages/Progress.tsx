import {t} from '../i18n/locale';
import {languages,getSelectedCourse} from '../content/catalog';
import {useLearning} from '../state/learning-context';
import {activeLearningProgram,languageProgress} from '../learning/ai-forecast';
import {languageSkills,skillReport} from '../learning/skills';
import {topicFacts} from '../learning/dynamic';
import {describeInterest} from '../content/interests';
import {courseProgress} from '../learning/course-progress';
import {InterestIcon} from '../components/InterestIcon';
import type {LearningInterest} from '../domain/preferences';
import {LanguageIcon} from '../components/LanguageIcon';
import {ContinueLearning} from '../components/ContinueLearning';
import {ProgressBar} from '../components/ui';

export function Progress({knowledge=false}:{knowledge?:boolean}){
 const {profile}=useLearning();
 const interests=profile.learningPreferences?.interests??[];
 const chosen:{key:string;language:string;title:string;kind:'language'|'topic';interest?:LearningInterest;courseIds?:string[]}[]=interests.map(interest=>{
  const item=describeInterest(interest);
  return {key:interest.kind==='language'?interest.languageId:item.key,
    language:interest.kind==='language'?interest.languageId:'custom-language',
    title:item.title,kind:interest.kind==='language'?'language':interest.kind==='custom'?interest.subjectKind:'topic',
    interest,courseIds:['course','direction'].includes(interest.kind)?item.courses.map(course=>course.id):undefined};
 });
 if(!chosen.length)for(const id of getSelectedCourse(profile.selectedCourseId)?.languageIds??[])chosen.push({key:id,language:id,title:languages.find(item=>item.id===id)?.title??id,kind:'language'});
 const subjects=chosen.map(subject=>{
  const program=activeLearningProgram(profile,subject.key,subject.title,subject.kind);
  const courses=subject.courseIds?.map(id=>courseProgress(profile,id));
  const stored=courses?.flatMap(course=>course.lessons)??[];
  const completed=courses?.flatMap(course=>course.completed)??[];
  const progress=program||!stored.length?languageProgress(profile,subject.key,subject.title,subject.kind)
    :{total:stored.length,completed:completed.length,percent:Math.round(completed.length*100/stored.length)};
  const started=Boolean(progress.completed||program&&Object.keys(program.progress).length||
    profile.attempts.some(attempt=>stored.some(lesson=>lesson.id===attempt.lessonId))||
    (subject.kind==='language'&&languageSkills(subject.language).some(skill=>{
      const facts=skillReport(profile,skill);
      return facts.evidence.length>0||facts.theory;
    })));
  return {subject,program,progress,started};
 });
 return <div className="progress-page learning-overview">
  <header className="page-intro"><h1>{t(knowledge?'Мои знания':'Твой прогресс')}</h1></header>
  {!subjects.some(item=>item.started)?<p className="progress-empty-copy">{t('Обучение ещё не начато')}</p>:<div className={'learning-overview-grid'+(chosen.length===1?' single-language':'')}>
   {subjects.map(({subject,program,progress})=>{
    const topics=program?program.accepted!.curriculum.nodes.map(node=>{const facts=program.progress[node.id]?topicFacts(program.progress[node.id]):undefined;return {id:node.id,title:node.title,done:Boolean(facts?.completed),active:Boolean(facts?.understood||facts?.practice.length)};}):profile.aiSetup?[]:languageSkills(subject.language).filter(skill=>skill.availability==='verified').map(skill=>{const report=skillReport(profile,skill);return {id:skill.id,title:skill.title,done:report.completed,active:Boolean(report.passed||report.theory||report.review)};});
    return <section className="panel learning-overview-card" data-motion-item key={subject.key} aria-label={t('Прогресс: ')+' '+subject.title}>
     <div className="learning-overview-title"><span className="learning-overview-icon">{subject.interest?<InterestIcon interest={subject.interest}/>:<LanguageIcon languageId={subject.language}/>}</span><h2>{subject.title}</h2></div>
     <p>{progress.total?`${progress.completed} / ${progress.total} ${t('занятий завершено')}`:t('Обучение ещё не начато')}</p>
     {progress.total>0&&<ProgressBar value={progress.percent} label={t('Прогресс программы')}/>}
     <ContinueLearning language={subject.language} title={subject.title} subjectKind={subject.kind} subjectKey={subject.key} courseId={subject.interest?.kind==="course"?subject.interest.courseId:undefined}/>
     {topics.length>0&&<details className="learning-overview-topics"><summary>{t('Темы')}</summary><ul>{topics.map(topic=><li key={topic.id}><span>{topic.title}</span><span>{t(topic.done?'Пройдено':topic.active?'В работе':'Не начато')}</span></li>)}</ul></details>}
    </section>;
   })}
  </div>}
 </div>;
}

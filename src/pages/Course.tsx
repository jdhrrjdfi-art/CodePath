import { ContinueLearning } from '../components/ContinueLearning';
import { dynamicReady, topicFacts } from '../learning/dynamic';
import { useMemo } from 'react';
import { BookOpen, Check, ChevronDown, Clock3, Play } from 'lucide-react';
import { t } from '../i18n/locale';
import { getCourseModules } from '../content/catalog';
import { describeInterest } from '../content/interests';
import { courseProgress } from '../learning/course-progress';
import { lastActiveCourseLesson, myPathModel } from '../learning/my-path';
import { activeLearningProgram } from '../learning/ai-forecast';
import { nextPersonalNodeId } from '../learning/navigation';
import { preparedCourseId } from '../content/prepared/catalog';
import { useLearning } from '../state/learning-context';
import type { Course } from '../domain/learning';

function PathCourseCard({ course, profile, active, onActivate }: { course: Course; profile: ReturnType<typeof useLearning>['profile']; active: boolean; onActivate: (course: Course) => void }) {
  const modules = getCourseModules(course.id);
  const progress = courseProgress(profile, course.id);
  const current = lastActiveCourseLesson(profile, course);
  const continueHref = current ? '#/learn/' + current.id : '#/learn/courses/' + course.id;
  return <article className={'path-course-card' + (active ? ' is-active' : '')} onClick={event => {
    if (!(event.target as Element).closest('button,a,summary,details')) onActivate(course);
  }}>
    <button type="button" className="path-course-select" aria-pressed={active} aria-label={course.title + (active ? ' · ' + t('Изучаю') : ' · ' + t('Можно выбрать'))} onClick={() => onActivate(course)}>
      <header className="path-course-heading"><div><h3>{course.title}</h3></div><span className="path-course-status" aria-hidden="true">{active ? <Check size={17}/> : <BookOpen size={17}/>}</span></header>
      <div className="path-course-counts"><span>{t('Уроки')} {progress.completed.length}/{progress.lessons.length}</span><strong>{Math.round(progress.percent)}%</strong></div>
      <div className="path-course-progress" aria-hidden="true"><span style={{width: progress.percent + '%'}}/></div>
    </button>
    <div className="path-course-actions">
      <button type="button" className="button button-primary" onClick={() => active ? window.location.hash = continueHref : onActivate(course)}>
        {active ? <><Play size={15}/>{progress.completed.length === progress.lessons.length && progress.lessons.length ? t('Повторить курс') : t('Продолжить')}</> : t('Изучать')}
      </button>
      <a className="button button-secondary" href={'#/learn/courses/' + course.id} onClick={event => event.stopPropagation()}>{t('Все уроки')}</a>
    </div>
    <div className="path-course-modules">
      {modules.map((module, moduleIndex) => {
        const lessons = progress.lessons.filter(lesson => lesson.moduleId === module.id);
        const doneCount = lessons.filter(lesson => profile.completed[lesson.id]).length;
        const moduleDone = lessons.length > 0 && doneCount === lessons.length;
        const isCurrent = active && lessons.some(lesson => lesson.id === current?.id);
        return <details className="path-module" key={module.id} data-current={isCurrent} data-complete={moduleDone} open={isCurrent}>
          <summary><span className="path-module-title"><span className="module-index" aria-hidden="true">{moduleDone?<Check size={16}/>:String(moduleIndex+1).padStart(2,'0')}</span><strong>{module.title}</strong></span>
            <span className="module-total" aria-label={moduleDone?t('Пройдено'):undefined}>{doneCount}/{lessons.length}<ChevronDown size={15}/></span>
            <span className="module-track" aria-hidden="true"><span style={{width:(lessons.length?100*doneCount/lessons.length:0)+'%'}}/></span></summary>
          <ol className="path-module-lessons">
            {lessons.map(lesson => {
              const done = Boolean(profile.completed[lesson.id]);
              const state = done ? t('Пройдено') : lesson.id === current?.id ? t('Текущий урок') : t('Предстоит');
              return <li className={'path-lesson' + (done ? ' is-complete' : lesson.id === current?.id ? ' is-current' : '')} key={lesson.id}>
                <a href={'#/learn/' + lesson.id} aria-label={lesson.title + ' · ' + state} onClick={event => { event.stopPropagation(); if (!active) onActivate(course); }}>
                  <span className="path-lesson-marker" aria-hidden="true">{done ? <Check size={14}/> : lesson.id === current?.id ? <Play size={12}/> : String(progress.lessons.indexOf(lesson) + 1)}</span>
                  <span className="path-lesson-copy"><strong>{lesson.title}</strong><small>{state}</small></span>
                  <span className="path-lesson-time"><Clock3 size={13}/>{lesson.duration}{t(' мин')}</span>
                </a>
              </li>;
            })}
          </ol>
        </details>;
      })}
    </div>
  </article>;
}

export function useCourseSelection() {
  const { profile, savePreferences, selectCourse, updateSettings } = useLearning();
  const path = useMemo(() => myPathModel(profile), [profile]);
  const interests = path.interests;
  const chosenLanguageIds = new Set(interests.flatMap(interest => interest.kind === 'language' ? [interest.languageId] : []));
  function activate(course: Course) {
    const preferred = course.languageIds.find(id => chosenLanguageIds.has(id));
    if (preferred) updateSettings({forecastLanguage: preferred});
    else if (!interests.some(item => item.kind === 'course' && item.courseId === course.id ||
      item.kind === 'direction' && item.directionId === course.directionId)) {
      savePreferences([...interests, {kind: 'course', courseId: course.id}], profile.learningPreferences?.dailyGoal ?? null);
    }
    selectCourse(course.id);
  }

  return {profile,path,activate};
}

export function Course() {
  const {profile,path,activate}=useCourseSelection();
  const interests=path.interests;
  const paths=interests.map(interest=>{
    const item=describeInterest(interest);
    const language=interest.kind==='language'?interest.languageId:item.key;
    const kind:'language'|'topic'=interest.kind==='language'?'language':interest.kind==='custom'?interest.subjectKind:'topic';
    const program=activeLearningProgram(profile,language,item.title,kind);
    return {item,language,kind,program};
  });

  return <div className="course-page my-path-page">
    <header className="my-path-heading">
      <div className="page-intro"><h1>{t('Мой путь')}</h1></div>
    </header>
    {paths.length>0&&<section className="path-course-grid" aria-label={t('Изучаю')}>
      {paths.map(({item,language,kind,program})=>{
        const nodes=program?.accepted?.curriculum.nodes??[];
        const next=program&&nextPersonalNodeId(program);
        const done=(id:string)=>{const progress=program?.progress[id];return Boolean(progress&&topicFacts(progress).completed);};
        const count=nodes.filter(node=>done(node.id)).length;
        const current=nodes.find(node=>node.id===next);
        const href=program?.providerKind==='prepared'?'#/prepared/'+preparedCourseId:'#/studio/'+program?.id;
        return <article key={item.key} className="path-personal-program panel">
          <header className="path-course-heading"><h2>{item.title}</h2>{nodes.length>0&&<span>{count}/{nodes.length}</span>}</header>
          {current&&<><div className="path-course-progress"><span style={{width:100*count/nodes.length+'%'}}/></div>
            <p className="eyebrow">{t(count===nodes.length?'Пройдено':'Текущий урок')}</p><h3>{current.title}</h3></>}
          {program?.providerKind==='prepared'?<a className="button button-primary" href={href+(next?'/'+next:'')}>{t('Продолжить')}</a>:
            <ContinueLearning restoreFailure language={language} subjectKey={item.key} title={item.title} subjectKind={kind}/>}
          {program&&nodes.length>0&&<details className="path-module"><summary>{t('Все уроки')}<ChevronDown size={16}/></summary>
            <ol className="path-module-lessons">{nodes.map((node,index)=>{
              const available=dynamicReady(program,node.id)&&(program.providerKind==='prepared'||!program.guide?.enabled||node.id===next||Boolean(program.materials[node.id]));
              return <li key={node.id} className={'path-lesson'+(node.id===next?' is-current':'')}>
                {available?<a href={href+'/'+node.id} aria-current={node.id===next?'step':undefined}>
                  <span className="path-lesson-marker">{done(node.id)?<Check size={14}/>:index+1}</span><strong>{node.title}</strong>
                </a>:<span className="path-waiting">{index+1}. {node.title}</span>}
              </li>;
            })}</ol>
          </details>}
        </article>;
      })}
    </section>}
    {path.activeCourse&&<section className="path-branch" aria-label={t('Активное направление')}>
      <div className="path-course-grid"><PathCourseCard course={path.activeCourse} profile={profile} active onActivate={activate}/></div>
    </section>}

    {path.alternatives.length > 0 && <section className="path-branch" aria-labelledby="path-alternatives-heading">
      <div className="path-branch-heading"><div><p className="eyebrow">{t('Доступные курсы')}</p><h2 id="path-alternatives-heading">{t('Можно выбрать')}</h2></div></div>
      <div className="path-course-grid">{path.alternatives.map(course => <PathCourseCard key={course.id} course={course} profile={profile} active={false} onActivate={activate}/>)}</div>
    </section>}
    {path.catalog.length > 0 && <section className="path-branch" aria-labelledby="path-catalog-heading">
      <div className="path-branch-heading"><h2 id="path-catalog-heading">{t('Другие курсы')}</h2></div>
      <div className="path-course-grid">{path.catalog.map(course => <PathCourseCard key={course.id} course={course} profile={profile} active={false} onActivate={activate}/>)}</div>
    </section>}

  </div>;
}

import { isAndroidPreview } from '../platform/environment';
import { ContinueLearning } from '../components/ContinueLearning';
import { dynamicReady, dynamicMaterial } from '../learning/dynamic';
import { InterestIcon } from '../components/InterestIcon';
import { isSupplementaryCourse } from '../content/supplementary-courses';
import './personal-path.css';
import { useMemo } from 'react';
import { BookOpen, Check, ChevronDown, Play } from 'lucide-react';
import { currentInterfaceLanguage, t } from '../i18n/locale';
import { getCourse, getCourseModules } from '../content/catalog';
import { describeInterest } from '../content/interests';
import { courseProgress } from '../learning/course-progress';
import { lastActiveCourseLesson, myPathModel } from '../learning/my-path';
import { activeLearningProgram } from '../learning/ai-forecast';
import { nextPersonalNodeId } from '../learning/navigation';
import { preparedCourseId } from '../content/prepared/catalog';
import { useLearning } from '../state/learning-context';
import type { Course } from '../domain/learning';

function PathCourseCard({ course, profile, active, onActivate, fromCatalog = false }: { course: Course; profile: ReturnType<typeof useLearning>['profile']; active: boolean; onActivate: (course: Course) => void; fromCatalog?: boolean }) {
  const modules = getCourseModules(course.id);
  const progress = courseProgress(profile, course.id);
  const current = lastActiveCourseLesson(profile, course);
  const detailsHref = '#/learn/courses/' + course.id + (fromCatalog ? '?from=catalog' : '');
  const continueHref = current ? '#/learn/' + current.id : detailsHref;
  return <article className={'path-course-card' + (active ? ' is-active' : '')} onClick={event => {
    if (!(event.target as Element).closest('button,a,summary,details')) onActivate(course);
  }}>
    <button type="button" className="path-course-select" aria-pressed={active} aria-label={course.title + (active ? ' · ' + t('Изучаю') : ' · ' + t('Можно выбрать'))} onClick={() => onActivate(course)}>
      <header className="path-course-heading"><div><h3>{course.title}</h3></div><span className="path-course-status" aria-hidden="true"><BookOpen size={17}/></span></header>
      <div className="path-course-counts"><span>{t('Уроки')} {progress.completed.length}/{progress.lessons.length}</span><strong>{Math.round(progress.percent)}%</strong></div>
      <div className="path-course-progress" aria-hidden="true"><span style={{width: progress.percent + '%'}}/></div>
    </button>
    <div className="path-course-actions">
      <button type="button" className="button button-primary" onClick={() => active ? window.location.hash = continueHref : onActivate(course)}>
        {active ? <><Play size={15}/>{progress.completed.length === progress.lessons.length && progress.lessons.length ? t('Повторить курс') : t('Продолжить')}</> : t('Изучать')}
      </button>
      <a className="button button-secondary" href={detailsHref} onClick={event => event.stopPropagation()}>{t('Все уроки')}</a>
    </div>
    {active && <div className="path-course-modules">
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
                </a>
              </li>;
            })}
          </ol>
        </details>;
      })}
    </div>}
  </article>;
}

export function useCourseSelection() {
  const { profile, savePreferences, selectCourse, updateSettings } = useLearning();
  const path = useMemo(() => {
    const model = myPathModel(profile);
    // A language is not enrolment in every course that happens to use it.
    // Keep the catalogue accessible, including any past work on those courses.
    const chosen = (course: Course) => !isSupplementaryCourse(course.id) || model.interests.some(item =>
      item.kind === 'course' && item.courseId === course.id);
    const linked = [...(model.activeCourse ? [model.activeCourse] : []), ...model.alternatives];
    const [activeCourse, ...alternatives] = linked.filter(chosen);
    return {...model, activeCourse, alternatives, activeCourseIsSelected: Boolean(activeCourse),
      catalog: [...linked.filter(course => !chosen(course)), ...model.catalog]};
  }, [profile]);
  const interests = path.interests;
  const chosenLanguageIds = new Set(interests.flatMap(interest => interest.kind === 'language' ? [interest.languageId] : []));
  function activate(course: Course) {
    const preferred = course.languageIds.find(id => chosenLanguageIds.has(id));
    if (preferred) updateSettings({forecastLanguage: preferred});
    if ((!preferred || isSupplementaryCourse(course.id)) && !interests.some(item => item.kind === 'course' && item.courseId === course.id ||
      !isSupplementaryCourse(course.id) && item.kind === 'direction' && item.directionId === course.directionId)) {
      savePreferences([...interests, {kind: 'course', courseId: course.id}], profile.learningPreferences?.dailyGoal ?? null);
    }
    selectCourse(course.id);
  }

  return {profile,path,activate};
}

export function Course() {
  const {profile,path,activate}=useCourseSelection();
  const interests=path.interests;
  const selectedPaths=interests.flatMap(interest=>{
    const item=describeInterest(interest);
    const language=interest.kind==='language'?interest.languageId:item.key;
    const kind:'language'|'topic'=interest.kind==='language'?'language':interest.kind==='custom'?interest.subjectKind:'topic';
    const program=activeLearningProgram(profile,language,item.title,kind);
    if (!program && interest.kind === 'direction' && interests.some(selected=>{
      const course=selected.kind==='course'?getCourse(selected.courseId):undefined;
      return course?.status==='available'&&course.directionId===interest.directionId&&course.title===item.title;
    })) return [];
    if (!program && interest.kind === 'course' && getCourse(interest.courseId)?.status === 'available') return [];
    return [{item,language,kind,program,interest}];
  });

  const paths=selectedPaths.filter(entry=>{
    if(!entry.program)return true;
    const matches=selectedPaths.filter(candidate=>candidate.program?.id===entry.program!.id);
    return entry===(matches.find(candidate=>candidate.interest.kind==='course')??matches[0]);
  });
  const android = isAndroidPreview();
  const visibleCourses=[...(path.activeCourse?[path.activeCourse]:[]),...path.alternatives].filter(course=>
    !paths.some(({interest,program})=>interest.kind==='course'&&interest.courseId===course.id||
      interest.kind==='language'&&(!android || program)&&!isSupplementaryCourse(course.id)&&course.languageIds.includes(interest.languageId)));
  const personalPaths = paths.filter(({interest,program}) => !android || program ||
    interest.kind !== 'language' || (profile.aiConsent?.enabled && profile.aiSetup?.mode !== 'none') ||
    !visibleCourses.some(course => course.languageIds.includes(interest.languageId)));
  const catalogView = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('catalog') === '1';
  const catalog = [...new Map([...(path.activeCourse ? [path.activeCourse] : []), ...path.alternatives, ...path.catalog].map(course => [course.id, course])).values()];
  if (catalogView) return <div className="course-page my-path-page">
    <header className="my-path-heading"><h1>{t('Каталог курсов')}</h1><a className="button button-secondary" href="#/learn">{t('Мой путь')}</a></header>
    <section className="path-course-grid">{catalog.map(course => <PathCourseCard key={course.id} fromCatalog course={course} profile={profile} active={path.activeCourse?.id === course.id}
      onActivate={course => { activate(course); window.location.hash = '/learn'; }}/>)}</section>
  </div>;
  return <div className="course-page my-path-page">
    <header className="my-path-heading">
      <div className="page-intro"><h1>{t('Мой путь')}</h1></div>
      {android && <a className="path-catalog-link" href="#/learn?catalog=1">{t('Каталог курсов')}</a>}
    </header>
    {android && !paths.length && !visibleCourses.length && <section aria-label={t('Выбрать курс')}>
      <h2>{t('Выбрать курс')}</h2>
      <div className="path-course-grid">{catalog.slice().sort((a,b) =>
        Number(b.id === profile.selectedCourseId) - Number(a.id === profile.selectedCourseId)
      ).slice(0,3).map(course => <PathCourseCard key={course.id} course={course} profile={profile}
        active={false} onActivate={activate} />)}</div>
    </section>}
    {personalPaths.length>0&&<section className="path-course-grid" aria-label={t('Изучаю')}>
      {personalPaths.map(({item,language,kind,program,interest})=>{
        const nodes=program?.accepted?.curriculum.nodes??[];
        const next=program&&nextPersonalNodeId(program);
        const done=(id:string)=>{
          const progress=program?.progress[id];
          // Same completion condition as dynamicReady, including quiz-only history.
          return Boolean(progress?.activities ? progress.activities.completedAt : progress?.quizPassedAt);
        };
        const count=nodes.filter(node=>done(node.id)).length;
        const sameLocale=program?.request.locale===currentInterfaceLanguage();
        const current=nodes.find(node=>node.id===next);
        const material=program && next && profile.dynamicLearning ? dynamicMaterial(profile.dynamicLearning,program,next) : undefined;
        const tasks=material?.content.activitySet?.items ?? [];
        const entries=program && next ? program.progress[next]?.activities?.entries : undefined;
        const solved=tasks.filter(task=>entries?.[task.id]?.attempts.some(attempt=>attempt.passed)).length;
        const complete=Boolean(nodes.length && count===nodes.length);
        const href=program?.providerKind==='prepared'?'#/prepared/'+preparedCourseId:'#/studio/'+program?.id;
        return <article key={item.key} className="path-personal-program panel" data-motion-item data-complete={complete}>
          <header className="path-course-heading">
            <span className="path-subject-icon" aria-hidden="true"><InterestIcon interest={interest}/></span>
            <div><h2>{item.title}</h2></div>
            {nodes.length>0&&<span className="path-fraction">{complete&&<Check size={16} aria-hidden="true"/>}{count}/{nodes.length}</span>}
          </header>
          {nodes.length>0&&<div className="path-course-progress" role="progressbar" aria-label={t('Уроки')} aria-valuenow={count} aria-valuemin={0} aria-valuemax={nodes.length}>
            <span style={{width:100*count/nodes.length+'%'}}/>
          </div>}
          {current&&<div className="path-now">
            <p className="eyebrow">{t(done(current.id)?'Пройдено':'Текущий урок')}</p>
            <h3>{sameLocale ? current.title : `${t('Уроки')} ${nodes.indexOf(current)+1}`}</h3>
            {tasks.length>0&&<div className="path-task-count">{t('Задания')} · {solved}/{tasks.length}</div>}
          </div>}
          {program?.providerKind==='prepared'?<a className="button button-primary" href={href+(next?'/'+next:'')}>{t('Продолжить')}</a>:
            !program && (!profile.aiConsent?.enabled || profile.aiSetup?.mode==='none') ?
            <a className="button button-secondary" href="#/settings?section=ai">{t('Настройки ИИ')}</a> :
            <ContinueLearning restoreFailure resumeProgram={program} language={language} subjectKey={item.key} title={item.title} subjectKind={kind}/>}
          {program&&nodes.length>0&&<details className="path-module"><summary><span className="path-module-title">{t('Все уроки')}<ChevronDown size={16}/></span></summary>
            <ol className="path-module-lessons">{nodes.map((node,index)=>{
              const available=dynamicReady(program,node.id)&&(program.providerKind==='prepared'||!program.guide?.enabled||node.id===next||Boolean(program.materials[node.id]));
              return <li key={node.id} className={'path-lesson'+(done(node.id)?' is-complete':node.id===next?' is-current':'')}>
                {available?<a href={href+'/'+node.id} aria-current={node.id===next?'step':undefined}>
                  <span className="path-lesson-marker">{done(node.id)?<Check size={14}/>:index+1}</span><strong>{sameLocale ? node.title : `${t('Уроки')} ${index+1}`}</strong>
                </a>:<span className="path-waiting">{index+1}. {sameLocale ? node.title : `${t('Уроки')} ${index+1}`}</span>}
              </li>;
            })}</ol>
          </details>}
        </article>;
      })}
    </section>}
    {visibleCourses.length>0&&<section className="path-branch" aria-label={t('Активное направление')}>
      <div className="path-course-grid">{visibleCourses.map(course=><PathCourseCard key={course.id} course={course} profile={profile}
        active={course.id===path.activeCourse?.id} onActivate={activate}/>)}</div>
    </section>}


  </div>;
}

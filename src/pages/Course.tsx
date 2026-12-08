import { useMemo } from 'react';
import { BookOpen, Check, ChevronDown, Clock3, Play } from 'lucide-react';
import { t } from '../i18n/locale';
import { getCourseModules, languages } from '../content/catalog';
import { describeInterest } from '../content/interests';
import { courseProgress } from '../learning/course-progress';
import { lastActiveCourseLesson, myPathModel } from '../learning/my-path';
import { interestKey } from '../learning/preferences';
import { activeLearningProgram } from '../learning/ai-forecast';
import { nextPersonalNodeId } from '../learning/navigation';
import { preparedCourseId } from '../content/prepared/catalog';
import { LearningPreferencesSettings } from '../components/LearningPreferencesSettings';
import { useLearning } from '../state/learning-context';
import type { Course } from '../domain/learning';
import type { LearningInterest } from '../domain/preferences';

function PathCourseCard({ course, profile, active, onActivate }: { course: Course; profile: ReturnType<typeof useLearning>['profile']; active: boolean; onActivate: (course: Course) => void }) {
  const modules = getCourseModules(course.id);
  const progress = courseProgress(profile, course.id);
  const current = lastActiveCourseLesson(profile, course);
  const continueHref = current ? '#/learn/' + current.id : '#/learn/courses/' + course.id;
  return <article className={'path-course-card' + (active ? ' is-active' : '')} onClick={event => {
    if (!(event.target as Element).closest('button,a,summary,details')) onActivate(course);
  }}>
    <button type="button" className="path-course-select" aria-pressed={active} aria-label={course.title + (active ? ' · ' + t('Изучаю') : ' · ' + t('Можно выбрать'))} onClick={() => onActivate(course)}>
      <header className="path-course-heading"><div><p className="eyebrow">{active ? t('Изучаю') : t('Можно выбрать')}</p><h3>{course.title}</h3><p>{course.description}</p></div><span className="path-course-status" aria-hidden="true">{active ? <Check size={17}/> : <BookOpen size={17}/>}</span></header>
      <div className="path-course-counts"><span>{modules.length} · {t('Модули')}</span><span>{progress.lessons.length} · {t('Уроки')}</span><span>{progress.completed.length} · {t('Пройдено')}</span></div>
      <div className="path-course-progress" aria-hidden="true"><span style={{width: progress.percent + '%'}}/></div>
    </button>
    <div className="path-course-actions">
      <button type="button" className="button button-primary" onClick={() => active ? window.location.hash = continueHref : onActivate(course)}>
        {active ? <><Play size={15}/>{progress.completed.length === progress.lessons.length && progress.lessons.length ? t('Повторить курс') : t('Продолжить')}</> : t('Изучать')}
      </button>
      <a className="button button-secondary" href={'#/learn/courses/' + course.id} onClick={event => { event.stopPropagation(); if (!active) onActivate(course); }}>{t('Все уроки')}</a>
    </div>
    <div className="path-course-modules">
      {modules.map((module, moduleIndex) => {
        const lessons = progress.lessons.filter(lesson => lesson.moduleId === module.id);
        const moduleDone = lessons.length > 0 && lessons.every(lesson => Boolean(profile.completed[lesson.id]));
        return <details className="path-module" key={module.id} open={moduleIndex === 0 && lessons.some(lesson => lesson.id === current?.id)}>
          <summary><span className="path-module-title"><ChevronDown size={16}/><strong>{module.title}</strong></span><span>{lessons.filter(lesson => profile.completed[lesson.id]).length}/{lessons.length} · {moduleDone ? t('Пройдено') : t('Уроки')}</span></summary>
          <ol className="path-module-lessons">
            {lessons.map(lesson => {
              const done = Boolean(profile.completed[lesson.id]);
              const state = done ? t('Пройдено') : lesson.id === current?.id ? t('Текущий урок') : t('Предстоит');
              return <li className={'path-lesson' + (done ? ' is-complete' : lesson.id === current?.id ? ' is-current' : '')} key={lesson.id}>
                <a href={'#/learn/' + lesson.id} aria-label={lesson.title + ' · ' + state} onClick={event => event.stopPropagation()}>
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

export function Course() {
  const { profile, savePreferences, selectCourse, updateSettings } = useLearning();
  const path = useMemo(() => myPathModel(profile), [profile]);
  const interests = path.interests;
  const titles = interests.map(interest => describeInterest(interest));
  const chosenLanguageIds = new Set(interests.flatMap(interest => interest.kind === 'language' ? [interest.languageId] : []));
  const acceptedPrograms = profile.aiSetup ? interests.flatMap((interest: LearningInterest) => {
    const item = describeInterest(interest);
    const language = interest.kind === 'language' ? interest.languageId : interest.kind === 'custom' ? 'custom-language' : item.key;
    const kind = interest.kind === 'language' ? 'language' : interest.kind === 'custom' ? interest.subjectKind : 'topic';
    const program = activeLearningProgram(profile, language, item.title, kind);
    return program?.accepted ? [{item, language, kind, program}] : [];
  }) : [];

  function activate(course: Course) {
    const preferred = course.languageIds.find(id => chosenLanguageIds.has(id));
    const languageId = preferred ?? course.languageIds.find(id => languages.some(language => language.id === id && language.kind === 'programming')) ?? course.languageIds[0];
    if (languageId && !chosenLanguageIds.has(languageId)) {
      const current = profile.learningPreferences?.interests ?? [];
      const next = [...current, {kind: 'language' as const, languageId}];
      savePreferences(next, profile.learningPreferences?.dailyGoal ?? null);
    }
    if (languageId) updateSettings({forecastLanguage: languageId});
    selectCourse(course.id);
  }

  const currentTitle = path.activeCourse?.title ?? (titles.find(item => item.interest.kind === 'language' && item.interest.languageId === profile.settings.forecastLanguage)?.title ?? '');
  return <div className="course-page my-path-page">
    <header className="my-path-heading">
      <div className="page-intro"><p className="eyebrow">{t('ВАШ ПУТЬ В КОД')}</p><h1>{t('Мой путь')}</h1><p>{t('Курсы и прогресс из твоих предпочтений')}</p></div>
      <LearningPreferencesSettings label="Изменить предпочтения"/>
    </header>
    {!!interests.length && <section className="path-selected-interests" aria-label={t('Выбранные направления')}>
      <h2>{t('Твои направления и языки')}</h2>
      <div className="path-interest-list">{titles.map(item => <span key={item.key} className="path-interest-chip">{item.title}{item.interest.kind === 'language' && item.interest.languageId === profile.settings.forecastLanguage && <small>{t('Изучаю')}</small>}</span>)}</div>
    </section>}

    <section className="path-branch" aria-labelledby="path-active-heading">
      <div className="path-branch-heading"><div><p className="eyebrow">{t('Активное направление')}</p><h2 id="path-active-heading">{t('Изучаю')}</h2></div>{path.activeCourse && <span className="path-branch-current">{currentTitle}</span>}</div>
      {path.activeCourse ? <div className="path-course-grid"><PathCourseCard course={path.activeCourse} profile={profile} active onActivate={activate}/></div> : <p className="path-empty-state">{t('Активный курс пока не выбран.')}</p>}
    </section>

    {path.preparation.length > 0 && <section className="path-branch" aria-labelledby="path-preparation-heading">
      <div className="path-branch-heading"><div><p className="eyebrow">{t('Сохранённые интересы')}</p><h2 id="path-preparation-heading">{t('Нужна подготовка')}</h2></div></div>
      <div className="path-interest-grid">{path.preparation.map(interest => {const item=describeInterest(interest);return <article className="path-interest-card" key={interestKey(interest)}><h3>{item.title}</h3><p>{item.description}</p><span>{t('Практический курс пока не доступен')}</span></article>;})}</div>
    </section>}

    <section className="path-branch" aria-labelledby="path-alternatives-heading">
      <div className="path-branch-heading"><div><p className="eyebrow">{t('Доступные курсы')}</p><h2 id="path-alternatives-heading">{t('Можно выбрать')}</h2></div></div>
      {path.alternatives.length ? <div className="path-course-grid">{path.alternatives.map(course => <PathCourseCard key={course.id} course={course} profile={profile} active={false} onActivate={activate}/>)}</div> : <p className="path-empty-state">{t('Других готовых курсов пока нет.')}</p>}
    </section>

    {path.planned.length > 0 && <section className="path-branch" aria-labelledby="path-planned-heading">
      <div className="path-branch-heading"><div><p className="eyebrow">{t('Каталог курсов')}</p><h2 id="path-planned-heading">{t('В разработке')}</h2></div></div>
      <div className="path-interest-grid">{path.planned.map(course => <article className="path-interest-card" key={course.id}><h3>{course.title}</h3><p>{course.description}</p><span>{t('Уроки пока недоступны. Прогресс и рекомендации появятся, когда курс будет готов.')}</span></article>)}</div>
    </section>}

    {acceptedPrograms.length > 0 && <section className="path-branch" aria-labelledby="path-programs-heading">
      <div className="path-branch-heading"><div><p className="eyebrow">{t('Сохранённые программы')}</p><h2 id="path-programs-heading">{t('Учебная программа')}</h2></div></div>
      <div className="path-course-grid">{acceptedPrograms.map(({item,language,kind,program}) => {const next=nextPersonalNodeId(program);return <article className="path-interest-card path-personal-program" key={program.id}><p className="eyebrow">{item.title}</p><h3>{program.accepted!.curriculum.title}</h3><ol>{program.accepted!.curriculum.nodes.map((node,index)=><li key={node.id}><a href={program.providerKind==='prepared'?'#/prepared/'+preparedCourseId+'/'+node.id:'#/studio/'+program.id+'/'+node.id}>{index+1}. {node.title}</a></li>)}</ol><a className="button button-primary" href={program.providerKind==='prepared'?'#/prepared/'+preparedCourseId+(next?'/'+next:''):'#/studio/'+program.id+(next?'/'+next:'')}>{t('Продолжить')}</a><span className="visually-hidden">{language} · {kind}</span></article>;})}</div>
    </section>}
  </div>;
}

import {ContinueLearning} from '../components/ContinueLearning';
import { t } from "../i18n/locale";
import { ArrowLeft, Check, Clock3, CodeXml } from 'lucide-react';
import type { Course } from '../domain/learning';
import { taskTypes } from '../domain/learning';
import { courseProgress } from '../learning/course-progress';
import { openLesson } from '../learning/navigation';
import { getCourseModules, getLanguageTitles } from '../content/catalog';
import { lastActiveCourseLesson } from '../learning/my-path';
import { useCourseSelection } from './Course';
import { Button, ProgressBar, TopicIcon } from '../components/ui';

export function CourseDetails({ course }: { course: Course }) {
  const { profile,path,activate } = useCourseSelection();
  const active = path.activeCourse?.id === course.id;
  const progress = courseProgress(profile, course.id);
  const next = lastActiveCourseLesson(profile, course);
  const modules = getCourseModules(course.id);
  const duration = progress.lessons.reduce((total, lesson) => total + lesson.duration, 0);
  const fromCatalog = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('from') === 'catalog';
  return <div className="course-page course-details">
    <a href={fromCatalog ? "#/learn?catalog=1" : "#/learn"} className="course-back"><ArrowLeft size={15} />{t(fromCatalog ? "Каталог курсов" : "Все направления")}</a>
    <div className="page-intro"><p className="eyebrow">{active ? t('Изучаю') : t('Обзор курса')}</p><h1>{course.title}</h1><p>{course.description}</p></div>
    {course.status === 'planned' ? <section className="planned-course-note"><ContinueLearning courseId={course.id} language={course.languageIds.length===1?course.languageIds[0]:"custom-language"} title={course.title} subjectKind={course.languageIds.length===1?"language":"topic"} subjectKey={course.languageIds.length===1?course.languageIds[0]:"course:"+course.id}/></section> : <>
      {course.id === 'python-basics' && <a className="button button-secondary" href="#/skills/python">{t("Выбрать самому · дерево навыков")}</a>}
      <section className="course-header-card">
        <span className="course-large-icon"><CodeXml size={34} /></span>
        <div><div className="lesson-tags"><span>{t("ДОСТУПЕН")}</span><span>{t("Для начинающих")}</span></div><h2>{t("Практика в вашем ритме")}</h2><p>{getLanguageTitles(course).join(', ')} · {progress.lessons.length}{t(" занятий · ")}{duration}{t(" минуты практики")}</p><ProgressBar label={t("Завершение курса")} value={progress.percent} /><small>{progress.completed.length}{t(" из ")}{progress.lessons.length}{t(" занятий завершено")}</small></div>
        {!active ? <Button onClick={() => activate(course)}>{t('Изучать')}</Button> : next && <Button onClick={() => openLesson(next)}>{progress.completed.length ? t("Продолжить") : t("Сделать первый шаг")}</Button>}
      </section>
      <div className="course-modules">{modules.map((module, moduleIndex) => <section key={module.id} aria-labelledby={'module-' + module.id}>
        <div className="module-heading"><p className="eyebrow">{t("МОДУЛЬ ")}{moduleIndex + 1}</p><h2 id={'module-' + module.id}>{module.title}</h2><p>{module.description}</p></div>
        {progress.lessons.filter((lesson) => lesson.moduleId === module.id).map((lesson) => <button className={'chapter-row ' + (profile.completed[lesson.id] ? 'chapter-complete' : '')} onClick={() => openLesson(lesson)} key={lesson.id}>
          <span className="chapter-number">{profile.completed[lesson.id] ? <Check size={20} /> : String(progress.lessons.indexOf(lesson) + 1).padStart(2, '0')}</span>
          <TopicIcon topic={lesson.topic} size="large" />
          <div><span className="chapter-type">{lesson.topic} <i>·</i> {t(taskTypes[lesson.taskType].title)}</span><h3>{lesson.title}</h3><p>{lesson.subtitle}</p></div>
          <span className="chapter-time"><Clock3 size={14} />{lesson.duration}{t(" мин")}</span><span className="chapter-open-label">{t("Открыть")}</span>
        </button>)}
      </section>)}</div>
    </>}
  </div>;
}

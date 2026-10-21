import { ArrowLeft, ArrowUpRight, Check, Clock3, CodeXml } from 'lucide-react';
import type { Course } from '../domain/learning';
import { taskTypes } from '../domain/learning';
import { courseProgress } from '../learning/course-progress';
import { openLesson } from '../learning/navigation';
import { getCourseModules, getLanguageTitles } from '../content/catalog';
import { recommendLesson } from '../adaptive/recommendation';
import { useLearning } from '../state/learning-context';
import { Button, ProgressBar, TopicIcon } from '../components/ui';

export function CourseDetails({ course }: { course: Course }) {
  const { profile } = useLearning();
  const progress = courseProgress(profile, course.id);
  const next = recommendLesson(profile, course.id);
  const modules = getCourseModules(course.id);
  const duration = progress.lessons.reduce((total, lesson) => total + lesson.duration, 0);
  return <div className="course-page course-details">
    <a href="#/learn" className="course-back"><ArrowLeft size={15} />Все направления</a>
    <div className="page-intro"><p className="eyebrow">{course.status === 'available' ? 'ВАШ КУРС' : 'НА СЛЕДУЮЩЕМ ЭТАПЕ'}</p><h1>{course.title}<span className="accent">.</span></h1><p>{course.description}</p></div>
    {course.status === 'planned' ? <section className="planned-course-note"><h2>Курс запланирован</h2><p>Уроки пока недоступны. Прогресс и рекомендации появятся, когда курс будет готов.</p></section> : <>
      {course.id === 'python-basics' && <a className="button button-secondary" href="#/skills/python">Выбрать самому · дерево навыков</a>}
      <section className="course-header-card">
        <span className="course-large-icon"><CodeXml size={34} /></span>
        <div><div className="lesson-tags"><span>ДОСТУПЕН</span><span>Для начинающих</span></div><h2>Практика в вашем ритме</h2><p>{getLanguageTitles(course).join(', ')} · {progress.lessons.length} занятий · {duration} минуты практики</p><ProgressBar label="Завершение курса" value={progress.percent} /><small>{progress.completed.length} из {progress.lessons.length} занятий завершено</small></div>
        {next && <Button onClick={() => openLesson(next)}>{progress.completed.length ? 'Продолжить' : 'Сделать первый шаг'}<ArrowUpRight size={16} /></Button>}
      </section>
      <div className="course-modules">{modules.map((module, moduleIndex) => <section key={module.id} aria-labelledby={'module-' + module.id}>
        <div className="module-heading"><p className="eyebrow">МОДУЛЬ {moduleIndex + 1}</p><h2 id={'module-' + module.id}>{module.title}</h2><p>{module.description}</p></div>
        {progress.lessons.filter((lesson) => lesson.moduleId === module.id).map((lesson) => <button className={'chapter-row ' + (profile.completed[lesson.id] ? 'chapter-complete' : '')} onClick={() => openLesson(lesson)} key={lesson.id}>
          <span className="chapter-number">{profile.completed[lesson.id] ? <Check size={20} /> : String(progress.lessons.indexOf(lesson) + 1).padStart(2, '0')}</span>
          <TopicIcon topic={lesson.topic} size="large" />
          <div><span className="chapter-type">{lesson.topic} <i>·</i> {taskTypes[lesson.taskType].title}</span><h3>{lesson.title}</h3><p>{lesson.subtitle}</p></div>
          <span className="chapter-time"><Clock3 size={14} />{lesson.duration} мин</span><ArrowUpRight size={20} />
        </button>)}
      </section>)}</div>
      <p className="quiet-note">Занятия открыты с первого дня. Выбирайте свой темп и возвращайтесь к пройденному.</p>
    </>}
  </div>;
}

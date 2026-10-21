import { ArrowRight, BookOpen, CodeXml } from 'lucide-react';
import { courseHref, courses, directions, getCourseLessons, getLanguageTitles } from '../content/catalog';
import { WEB_COURSE_ID } from '../content/course-ids';
import { courseProgress } from '../learning/course-progress';
import { useLearning } from '../state/learning-context';
import { ProgressBar, SectionTitle } from '../components/ui';
import { getInterestOptions } from '../content/interests';
import { LanguageIcon } from '../components/LanguageIcon';

export function Course() {
  const { profile } = useLearning();
  const webCourse = courses.find((course) => course.id === WEB_COURSE_ID)!;
  const progress = courseProgress(profile, webCourse.id);
  const duration = getCourseLessons(webCourse.id).reduce((total, lesson) => total + lesson.duration, 0);
  const languageOptions = getInterestOptions().filter((option) => option.interest.kind === 'language').sort((first, second) => Number(second.hasAvailableCourse) - Number(first.hasAvailableCourse) || first.title.localeCompare(second.title, 'en'));
  return <div className="course-page">
    <section className="dynamic-entry"><div><p className="eyebrow">ПОД ТВОЮ ЦЕЛЬ</p><h2>Персональная программа с ИИ</h2><p>Любая тема и вложенные специализации. Генерация требует настоящей модели; проверяемая практика доступна не для всех тем.</p></div><a className="button button-secondary" href="#/studio">Собрать программу<ArrowRight size={16} /></a></section>
    <div className="page-intro">
      <p className="eyebrow">ВАШ ПУТЬ В КОД</p>
      <h1>С чего начнём<span className="accent">?</span></h1>
      <p>Понимать общие принципы или изучать конкретный язык — выбирайте свой путь.<br />Веб-практикум — отдельный доступный курс, а не обязательное начало.</p>
    </div>
    <SectionTitle title="Два подхода к обучению" />
    <div className="direction-grid">
      {directions.filter((direction) => direction.kind !== 'practice').map((direction) => <section className="direction-card" key={direction.id} aria-labelledby={'direction-' + direction.id}>
        <div className="direction-heading">
          {direction.kind === 'foundation' ? <BookOpen size={22} /> : <CodeXml size={22} />}
          <span className="eyebrow">{direction.kind === 'foundation' ? 'ОБЩИЕ ПРИНЦИПЫ' : 'КОНКРЕТНЫЙ ЯЗЫК'}</span>
        </div>
        <h2 id={'direction-' + direction.id}>{direction.title}</h2>
        <p>{direction.description}</p>
        {direction.kind === 'foundation' ? <div className="direction-plan">
          {courses.filter((course) => course.directionId === direction.id).map((course) => <div key={course.id}>
            {course.status === 'available' ? <a className="subtle-link" href={courseHref(course.id)}>Открыть курс<ArrowRight size={15} /></a> : <span className="soft-badge">Программа готовится</span>}
            <p>{course.description}</p>
          </div>)}
        </div> : <>
          {languageOptions.map((option) => {
            const available = option.courses.find((course) => course.status === 'available');
            return <div className="language-course" role="group" key={option.key} aria-label={'Курс ' + option.title}>
              <LanguageIcon languageId={option.interest.kind === 'language' ? option.interest.languageId : ''} /><div><h3>{option.title}</h3><p>{option.description}</p></div>
              {available ? <a className="subtle-link" href={courseHref(available.id)}>{available.id === 'web-workshop' ? 'Открыть веб-практикум' : 'Открыть курс'}<ArrowRight size={15} /></a> : <span className="soft-badge">{option.displayStatus}</span>}
            </div>;
          })}
          <p className="future-languages">Ни один язык не назначается за вас. Доступность занятий зависит от готовности курса.</p>
        </>}
      </section>)}
    </div>
    <section className="catalog-practice" aria-labelledby="web-workshop-title">
      <div className="section-heading"><div><p className="eyebrow">ПРАКТИКА УЖЕ ДОСТУПНА</p><h2 id="web-workshop-title">{webCourse.title}</h2></div><span className="soft-badge">Можно начать сейчас</span></div>
      <p>{directions.find((direction) => direction.id === webCourse.directionId)?.description}</p>
      <div className="practice-meta"><span>{getLanguageTitles(webCourse).join(' / ')}</span><span>{progress.lessons.length} занятий · {duration} минуты</span></div>
      <div className="practice-progress"><ProgressBar value={progress.percent} label="Прогресс веб-практикума" /><span>{progress.completed.length} из {progress.lessons.length} завершено</span></div>
      <a className="button button-primary" href={courseHref(webCourse.id)}>Открыть практикум<ArrowRight size={16} /></a>
      <p className="catalog-preservation">Все шесть прежних уроков на месте. Ваш код, прогресс и ссылки на занятия сохранены.</p>
    </section>
    <p className="quiet-note">У каждого курса — отдельный путь. Запланированные направления откроются, когда будут готовы уроки и среда выполнения.</p>
  </div>;
}

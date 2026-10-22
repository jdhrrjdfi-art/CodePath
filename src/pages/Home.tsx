import { ArrowDown, ArrowRight, ArrowUpRight, Check, Clock3, CodeXml, Flame, Leaf, Monitor, Sparkles } from 'lucide-react';
import { activeDays, localDate, recommendLesson, reviewLessons } from '../adaptive/recommendation';
import { courseHref, getSelectedCourse } from '../content/catalog';
import { courseProgress } from '../learning/course-progress';
import { openLesson } from '../learning/navigation';
import { taskTypes } from '../domain/learning';
import { useLearning } from '../state/learning-context';
import { Button, ProgressBar, SectionTitle, TextLink, TopicIcon } from '../components/ui';
import type { Course } from '../domain/learning';
import { InterestOverview } from '../components/InterestOverview';
import { CourseContextEmpty } from '../components/CourseContextEmpty';
import { homeUsesInterests } from '../learning/preferences';
import { InterestHome } from './InterestHome';
import { LanguageGroups } from '../components/LanguageGroups';
import { chosenInterests, isSupplementaryCourse } from '../content/supplementary-courses';
import { GuidedProgramList } from '../components/GuidedLearning';


function CodeIllustration() {
  return <div className="hero-art" aria-hidden="true">
    <div className="orbit orbit-one" /><div className="orbit orbit-two" />
    <span className="art-star star-one">✳</span><span className="art-star star-two">+</span>
    <div className="art-editor"><div className="art-window-bar"><span className="window-dots"><i /><i /><i /></span><span>index.html</span><CodeXml size={13} /></div><div className="art-code"><div><em>1</em><span className="syntax-dim">&lt;</span><span className="syntax-pink">main</span><span className="syntax-dim">&gt;</span></div><div><em>2</em>&nbsp;&nbsp;<span className="syntax-pink">&lt;h1&gt;</span>Привет, мир.<span className="syntax-pink">&lt;/h1&gt;</span></div><div><em>3</em>&nbsp;&nbsp;<span className="syntax-pink">&lt;p&gt;</span>Моя первая идея<span className="syntax-pink">&lt;/p&gt;</span></div><div><em>4</em><span className="syntax-pink">&lt;/main&gt;</span><span className="code-cursor" /></div></div><div className="art-editor-footer"><i />Идея обретает форму</div></div>
    <div className="art-preview"><span className="preview-flower">✳</span><strong>Привет, мир.</strong><span>А дальше — всё, что придумаете.</span><div className="tiny-preview-line" /></div>
    <span className="art-caption"><span />ВАШ ПЕРВЫЙ РЕЗУЛЬТАТ</span>
  </div>;
}

export function Home() {
  const { profile } = useLearning();
  const interests = chosenInterests(profile.learningPreferences?.interests ?? []);
  const course = isSupplementaryCourse(profile.selectedCourseId) ? undefined : getSelectedCourse(profile.selectedCourseId);
  if (Object.values(profile.dynamicLearning?.programs ?? {}).some(program => program.guide)) return <div className="home-page"><header className="page-intro"><p className="eyebrow">ТВОЁ ОБУЧЕНИЕ</p><h1>Продолжим с твоей целью.</h1><p>ИИ готовит следующие уроки по результатам. Твои программы, код и история сохраняются.</p></header><GuidedProgramList /><InterestOverview /><LanguageGroups /></div>;
  if (interests.length && homeUsesInterests(profile)) return <InterestHome />;
  if (!course || course.status === 'planned') return <div className="home-page"><CourseContextEmpty course={course} missingCourseId={!course && !isSupplementaryCourse(profile.selectedCourseId) ? profile.selectedCourseId : null} hasInterests={Boolean(interests.length)} /><InterestOverview /><LanguageGroups /></div>;
  return <AvailableCourseHome course={course} />;
}

function AvailableCourseHome({ course }: { course: Course }) {
  const { profile } = useLearning();
  const { lessons, completed: completedLessons, percent } = courseProgress(profile, course.id);
  const completed = completedLessons.length;
  const next = recommendLesson(profile, course.id);
  const review = reviewLessons(profile, course.id);
  const days = activeDays(profile, course.id);
  const week = Array.from({ length: 7 }, (_, index) => { const day = new Date(); day.setDate(day.getDate() - 6 + index); return day; });
  const allDone = completed === lessons.length;
  if (!next) return <div className="page-intro"><h1>Выберите курс для начала.</h1><a className="button button-primary" href="#/learn">Все направления</a></div>;
  return <div className="home-page animate-in">
    <div className="welcome-top"><span className="eyebrow"><span className="tiny-star">✳</span> ВАШЕ ВРЕМЯ ДЛЯ НОВОГО</span><span className="date-label">{new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'long', weekday: 'long' }).format(new Date())}</span></div>
    <div className="welcome-heading"><div><h1>Привет, разработчик<span className="accent">.</span></h1><p>Немного практики сегодня. Больше возможностей завтра.</p></div><span className="welcome-mark" aria-hidden="true">✳</span></div>
    <InterestOverview />
    <section className="daily-card" aria-labelledby="daily-title"><div className="daily-copy"><div className="daily-eyebrow"><span className="live-dot" />{allDone ? 'ПУТЬ ПРОЙДЕН · ПРОДОЛЖАЙТЕ СОЗДАВАТЬ' : 'ВАШЕ ЗАНЯТИЕ НА СЕГОДНЯ'}</div><div className="lesson-tags"><span>{next.topic}</span><span>{course.title}</span></div><h2 id="daily-title">{allDone ? 'От первых строк —\nк своим идеям.' : next.title}</h2><p>{allDone ? 'Все занятия этого курса позади. Закрепите знания в песочнице и создайте что-нибудь своё.' : next.subtitle + ' Только вы, код и немного любопытства.'}</p><div className="daily-meta"><span><Clock3 size={15} />{next.duration} минут</span><span className="meta-dot">·</span><span>Практика, а не теория</span></div><Button onClick={() => allDone ? window.location.hash = '/playground' : openLesson(next)}>{allDone ? 'Создать свой проект' : completed ? 'Продолжить обучение' : 'Начать занятие'}<ArrowRight size={17} /></Button><span className="daily-footnote">Без спешки. В вашем ритме.</span></div>{next.executorId === 'browser-web' && <CodeIllustration />}</section>
    <div className="home-columns"><div className="path-column"><SectionTitle eyebrow="ШАГ ЗА ШАГОМ" title="Ваш текущий курс"><a className="subtle-link" href={courseHref(course.id)}>Все занятия<ArrowUpRight size={15} /></a></SectionTitle>
      <div className="course-overview"><span className="course-symbol"><Monitor size={22} /></span><div><h3>{course.title}</h3><p>{course.description}</p></div><span className="course-progress-label">{percent}%</span></div>
      <div className="course-progress"><ProgressBar value={percent} label="Прогресс курса" /><span>{completed} из {lessons.length} занятий</span></div>
      <div className="lesson-list">{lessons.slice(0, 3).map((lesson, index) => {
        const done = !!profile.completed[lesson.id];
        const current = lesson.id === next.id;
        return <button key={lesson.id} className={`lesson-row ${current ? 'current' : ''}`} onClick={() => openLesson(lesson)}><span className={`lesson-step ${done ? 'finished' : ''}`}>{done ? <Check size={17} /> : String(index + 1).padStart(2, '0')}</span><TopicIcon topic={lesson.topic} /><span className="lesson-row-copy"><strong>{lesson.title}</strong><span>{lesson.topic} <i>·</i> {lesson.duration} мин <i>·</i> {taskTypes[lesson.taskType].title}</span></span>{current && <span className="current-pill">Вы здесь</span>}<ArrowUpRight className="lesson-row-arrow" size={17} /></button>;
      })}</div><a href={courseHref(course.id)} className="more-lessons">Все занятия курса <ArrowDown size={14} /></a>
    </div><aside className="rhythm-column"><SectionTitle eyebrow="МАЛЕНЬКИЕ ПРИВЫЧКИ" title="В вашем ритме"><Leaf size={21} className="muted" /></SectionTitle>
      <div className="week-intro"><span className="week-count">{days.size}<small> {days.size === 1 ? 'день' : days.size >= 2 && days.size <= 4 ? 'дня' : 'дней'} практики</small></span><Flame size={20} className={days.size ? 'accent' : 'muted'} /></div><div className="week-strip">{week.map((day, index) => <div key={localDate(day)} className={`week-day ${days.has(localDate(day)) ? 'practiced' : ''} ${index === 6 ? 'today' : ''}`}><span>{new Intl.DateTimeFormat('ru', { weekday: 'short' }).format(day)}</span><span>{days.has(localDate(day)) ? <Check size={15} /> : day.getDate()}</span></div>)}</div><p className="rhythm-note">{days.size ? 'Вы уже сделали первый шаг. Возвращайтесь, когда будете готовы к следующему.' : 'Не нужно заниматься часами. Даже 12 минут — уже хороший шаг.'}</p>
      <div className="recommendation"><div className="recommendation-label"><Sparkles size={16} />{review.length ? 'ВРЕМЯ ЗАКРЕПИТЬ' : 'ПОДСКАЗКА ДЛЯ СТАРТА'}</div><h3>{review.length ? review[0].title : 'Понимание приходит в практике.'}</h3><p>{review.length ? 'Вернитесь к теме: повторение поможет чувствовать себя увереннее.' : 'Меняйте код и наблюдайте за результатом. Самые полезные вопросы начинаются с «а что, если…».'}</p><TextLink onClick={() => openLesson(review[0] ?? next)}>{review.length ? 'Повторить тему' : 'Попробовать сейчас'}</TextLink></div>
    </aside></div>
    <section className="playground-banner"><span className="banner-icon"><CodeXml size={22} /></span><div><h3>А если просто попробовать?</h3><p>Песочница — ваше место для идей. Без заданий и правильных ответов.</p></div><a href="#/playground" className="banner-link">Открыть песочницу<ArrowUpRight size={17} /></a></section>
    <LanguageGroups />
    <footer className="page-footer"><span><span className="footer-dot" />Прогресс хранится на этом устройстве</span><span>Создавайте. Ошибайтесь. Растите.</span></footer>
  </div>;
}

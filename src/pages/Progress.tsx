import { LearningForecast } from '../components/LearningForecast';
import { dateLocale, t } from "../i18n/locale";
import { ArrowUpRight, Check, ChartNoAxesCombined, Leaf, RotateCcw } from 'lucide-react';
import { getLessonFeedback, getSelectedCourse } from '../content/catalog';
import { courseProgress } from '../learning/course-progress';
import { activeDays, recommendLesson, reviewLessons } from '../adaptive/recommendation';
import { useLearning } from '../state/learning-context';
import { Button, ProgressBar, SectionTitle, TopicIcon } from '../components/ui';
import { openLesson } from '../learning/navigation';
import type { Course } from '../domain/learning';
import { topicFacts } from '../learning/dynamic';


export function Progress() {
  const { profile } = useLearning();
  const course = getSelectedCourse(profile.selectedCourseId);
  if (!course || course.status === 'planned') {
    const hasHistory = Object.keys(profile.completed).length > 0 || profile.attempts.length > 0 || Object.values(profile.dynamicLearning?.programs ?? {}).some(program => Object.values(program.progress).some(progress => { const facts = topicFacts(progress); return facts.understood || facts.answered || facts.practice.length; }));
    return <div className="progress-page animate-in">
      <header className="page-intro"><p className="eyebrow">{t("ТВОИ РЕАЛЬНЫЕ РЕЗУЛЬТАТЫ")}</p><h1>{t("Твой прогресс.")}</h1><p>{hasHistory ? t("Твои занятия и написанный код сохранены. Результаты персональных программ и навыков собраны в «Моих знаниях».") : t("Здесь появится твой прогресс после первых занятий")}</p></header>
      <LearningForecast />
      <a className="button button-primary" href="#/knowledge">{t("Мои знания по языкам")}</a>
      {!hasHistory && <a className="button button-secondary" href="#/learn">{t("Начать обучение")}</a>}
      {course && <p className="preferences-note">{course.title}{t(": курс пока в разработке. Для него нет вымышленного процента прохождения.")}</p>}
      {profile.selectedCourseId && !course && <p className="preferences-note">{t("Данные курса «")}{profile.selectedCourseId}{t("» сохранены, но он отсутствует в текущем каталоге.")}</p>}
      <p className="preferences-note">{t("Без аккаунта и обязательной настройки. Этот раздел не переводит тебя на другую страницу.")}</p>
    </div>;
  }
  return <><LearningForecast /><AvailableCourseProgress course={course} /></>;
}

function AvailableCourseProgress({ course }: { course: Course }) {
  const { profile } = useLearning();
  const { lessons, completed, attempts, percent } = courseProgress(profile, course.id);
  const next = recommendLesson(profile, course.id);
  const review = reviewLessons(profile, course.id);
  const repeated = lessons.map((lesson) => {
    const counts = new Map<string, number>();
    attempts.filter((attempt) => attempt.lessonId === lesson.id).flatMap((attempt) => attempt.failedTests).forEach((id) => counts.set(id, (counts.get(id) ?? 0) + 1));
    return { lesson, tests: [...counts].filter(([, count]) => count >= 2).map(([id]) => ({ id, feedback: getLessonFeedback(lesson.id, id) })) };
  }).filter((entry) => entry.tests.length);
  return <div className="progress-page animate-in"><a className="button button-secondary" href="#/knowledge">{t("Мои знания по языкам")}</a><div className="page-intro"><p className="eyebrow">{t("КАЖДЫЙ ШАГ ИМЕЕТ ЗНАЧЕНИЕ")}</p><h1>{t("Вы уже на пути")}</h1><p>{t("Не сравнивайте себя с другими. Посмотрите, что получается у вас.")}</p></div><div className="progress-summary"><div className="progress-ring" style={{ background: `conic-gradient(var(--accent) ${percent / 100 * 360}deg, var(--border) 0deg)` }}><span><strong>{percent}<small>%</small></strong><span>{t("курса пройдено")}</span></span></div><div className="progress-summary-copy"><span className="eyebrow">{course.title}</span><h2>{completed.length ? ["", (completed.length), t(" из "), (lessons.length), t(" занятий позади.")].join('') : t("Первый шаг ещё впереди.")}</h2><p>{attempts.length}{t(" проверок решений · ")}{activeDays(profile, course.id).size}{t(" дней практики")}</p><Button disabled={!next} onClick={() => { if (next) openLesson(next); }}>{t("Продолжить путь")}<ArrowUpRight size={16} /></Button></div><Leaf size={72} className="progress-leaf" strokeWidth={1} /></div>
    <div className="progress-columns"><section><SectionTitle title={t("Что уже получается")} />{[...new Set(lessons.map((lesson) => lesson.topic))].map((topic) => { const total = lessons.filter((lesson) => lesson.topic === topic).length; const count = completed.filter((lesson) => lesson.topic === topic).length; return <div className="skill-row" key={topic}><TopicIcon topic={topic} /><div><div><strong>{topic}</strong><span>{count} / {total}</span></div><ProgressBar value={count / total * 100} label={[t("Прогресс "), (topic), ""].join('')} /></div></div>; })}<SectionTitle title={t("Полезно повторить")} />{review.length ? review.map((lesson) => <button key={lesson.id} className="review-row" onClick={() => openLesson(lesson)}><RotateCcw size={17} /><span>{lesson.title}</span><ArrowUpRight size={16} /></button>) : <div className="empty-inline"><Check size={20} /><p>{t("Пока всё спокойно. Темы появятся здесь после сложных попыток или через три дня после завершения.")}</p></div>}</section><section><SectionTitle title={t("История практики")} />{!attempts.length ? <div className="empty-state"><ChartNoAxesCombined size={32} strokeWidth={1.3} /><h3>{t("Здесь будет ваша история.")}</h3><p>{t("Проверьте первое решение — и мы начнём отмечать ваш прогресс.")}</p></div> : <div className="attempt-history">{attempts.slice(-20).reverse().map((attempt, index) => <div className="attempt-row" key={`${attempt.at}-${index}`}><span className={`attempt-marker ${attempt.passed ? 'passed' : ''}`}>{attempt.passed ? <Check size={15} /> : <RotateCcw size={14} />}</span><div><strong>{lessons.find((lesson) => lesson.id === attempt.lessonId)?.title ?? attempt.lessonId}</strong><span>{attempt.passed ? t("Все проверки пройдены") : t("Есть над чем поработать")}</span></div><time dateTime={attempt.at}>{new Intl.DateTimeFormat(dateLocale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(attempt.at))}</time></div>)}</div>}</section></div>
    {repeated.length > 0 && <section className="repeated-errors"><SectionTitle eyebrow={t("ТОЧКИ РОСТА")} title={t("Что стоит разобрать подробнее")} />{repeated.map(({ lesson, tests }) => <div key={lesson.id}><h3>{lesson.title}</h3><ul>{tests.map((test) => <li key={test.id}>{test.feedback}</li>)}</ul><button className="text-link" onClick={() => openLesson(lesson)}>{t("Вернуться к теме")}<ArrowUpRight size={15} /></button></div>)}</section>}</div>;
}

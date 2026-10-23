import { t } from "../i18n/locale";
import { InterestIcon } from '../components/InterestPicker';
import { LanguageGoal } from '../components/LanguageGoal';
import { LanguageGroups } from '../components/LanguageGroups';
import { chosenInterests, isSupplementaryCourse } from '../content/supplementary-courses';
import { ArrowUpRight, Sparkles } from 'lucide-react';
import { describeInterest } from '../content/interests';
import { courseHref, getPythonLesson } from '../content/catalog';
import { practiceProgress } from '../learning/practice-progress';
import { useLearning } from '../state/learning-context';
import { dailyGoalLabel } from '../learning/preferences';
import { courseProgress } from '../learning/course-progress';
import { recommendLesson } from '../adaptive/recommendation';
import { ProgressBar } from '../components/ui';
import { getLessonFlow } from '../content/lesson-flows';
import { canPractice } from '../learning/lesson-flow';

export function InterestHome() {
  const { profile } = useLearning();
  const interests = chosenInterests(profile.learningPreferences?.interests ?? []).map(interest => {
    const item = describeInterest(interest);
    const courses = item.courses.filter(course => !isSupplementaryCourse(course.id));
    const onlySupplement = item.courses.length > 0 && courses.length === 0;
    return { ...item, courses, hasAvailableCourse: courses.some(course => course.status === 'available'),
      ...(onlySupplement ? { displayStatus: t("Выбери сферу"), description: t("Выбери группу ниже: программа и дополнительные материалы зависят от того, что хочешь создавать.") } : {}) };
  });
  const single = interests.length === 1;
  return <div className="interest-home">
    <header className="interest-home-heading">
      <div className="interest-hero-title">
        <div className={'interest-hero-emblem' + (single ? '' : ' interest-hero-emblem-multiple')} aria-hidden="true">
          {single ? <InterestIcon interest={interests[0].interest} /> : interests.slice(0, 3).map(item => <span className="interest-hero-mini" key={item.key}><InterestIcon interest={item.interest} /></span>)}
        </div>
        <div className="interest-hero-copy"><p className="eyebrow">{t("ВЫБРАНО ВАМИ")}</p><h1>{single ? interests[0].title : t("Ваши направления.")}</h1></div>
      </div>
      <p>{single ? t("Это ваш выбранный путь. Доступность занятий указана ниже — начинайте, когда будете готовы.") : t("Все ваши интересы на одном месте. Ни один не назначен главным — решайте, с чего начать.")}</p>
      <a className="subtle-link" href="#/settings">{t("Изменить выбор")}<ArrowUpRight size={15} /></a>
    </header>
    <div className="interest-program-action"><a className="button button-secondary" href="#/studio"><Sparkles size={18} aria-hidden="true" />{t("Персональная программа с ИИ")}<ArrowUpRight size={16} aria-hidden="true" /></a><p>{t("Под твою цель, с подключённой моделью.")}</p></div>
    <section className={'interest-home-grid' + (single ? ' single-interest' : '')} aria-label={t("Выбранные направления")}>
      {interests.map((item) => <article className="interest-home-card" key={item.key} aria-label={t("Направление ") + item.title}>
        <div className="interest-home-card-top"><span className="interest-home-icon" aria-hidden="true"><InterestIcon interest={item.interest} /></span><span className="choice-status">{item.displayStatus}</span></div>
        <h2>{single ? !item.hasAvailableCourse ? t("Готовим учебный путь.") : t("Доступная практика") : item.title}</h2>
        <p>{item.description}</p>
        {item.courses.filter((course) => course.status === 'available').map((course) => {
          const progress = courseProgress(profile, course.id);
          const next = recommendLesson(profile, course.id);
          const flow = next ? getLessonFlow(next.id) : undefined;
          const python = next ? getPythonLesson(next.id) : undefined;
          const practice = python ? practiceProgress(profile, python) : undefined;
          return <div className="interest-course-progress" key={course.id}>
            {item.title !== course.title && <h3>{course.title}</h3>}<ProgressBar value={progress.percent} label={t("Прогресс курса ") + course.title} />
            <p>{progress.completed.length}{t(" из ")}{progress.lessons.length}{t(" занятий завершено · ")}{progress.percent}%</p>
            {practice && <p>{practice.legacyCompleted ? t("Завершение прошлой версии сохранено. Новая практика: ") : t("Упражнения урока: ")}{practice.completed.length}{t(" из ")}{practice.total}</p>}
            {next && <><p className="interest-next-lesson">{next.title}</p><a className="button button-primary" href={'#/learn/' + next.id + (flow && !canPractice(profile, flow) ? '/theory' : '')}>{profile.completed[next.id] ? t("Повторить урок") : flow && canPractice(profile, flow) ? t("Продолжить обучение") : t("Начать обучение")}<ArrowUpRight size={15} /></a></>}
          </div>;
        })}
        {item.interest.kind === 'language' && <><LanguageGoal key={item.key} languageId={item.interest.languageId} /><div className="action-group interest-home-actions"><a className="button button-secondary" href={'#/program/' + item.interest.languageId}>{t("Моя программа")}</a><a className="button button-secondary" href={'#/skills/' + item.interest.languageId}>{t("Выбрать следующий навык")}</a><a className="subtle-link" href="#/knowledge">{t("Мои знания")}</a></div></>}
        <div className="interest-home-links">{item.courses.map((course) => <a className="subtle-link" href={courseHref(course.id)} key={course.id}>{course.status === 'available' ? t("Открыть: ") : t("О плане: ")}{course.title}<ArrowUpRight size={15} /></a>)}</div>
      </article>)}
    </section>
    <LanguageGroups />
    <footer className="interest-home-footer"><span>{dailyGoalLabel(profile.learningPreferences?.dailyGoal)}{t(" · в вашем ритме")}</span><p>{t("Прежние занятия и результаты остаются доступны в ")}<a href="#/learn">{t("каталоге курсов")}</a>.</p></footer>
  </div>;
}

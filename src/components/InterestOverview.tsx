import { t } from "../i18n/locale";
import { ArrowUpRight } from 'lucide-react';
import { courseHref } from '../content/catalog';
import { describeInterest } from '../content/interests';
import { dailyGoalLabel } from '../learning/preferences';
import { useLearning } from '../state/learning-context';
import { chosenInterests, isSupplementaryCourse } from '../content/supplementary-courses';

export function InterestOverview() {
  const { profile } = useLearning();
  const interests = chosenInterests(profile.learningPreferences?.interests ?? []);
  return <section className="interest-overview" aria-labelledby="interests-title">
    <div className="interest-overview-heading"><h2 id="interests-title">{t("Ваши интересы")}</h2><a className="subtle-link" href="#/settings">{t("Изменить выбор")}<ArrowUpRight size={14} /></a></div>
    {!interests.length ? <p>{t("Направления ещё не выбраны. Вы можете решить позже — прогресс существующих занятий останется на месте.")}</p> : <ul>{interests.map((interest) => {
      const item = describeInterest(interest);
      return <li key={item.key}><div><strong>{item.title}</strong><span className="interest-status">{item.status}</span><p>{item.description}</p></div><div className="interest-course-links">{item.courses.filter(course => !isSupplementaryCourse(course.id)).map((course) => <a className="subtle-link" key={course.id} href={courseHref(course.id)}>{course.status === 'available' ? t("Открыть: ") : t("О плане: ")}{course.title}<ArrowUpRight size={14} /></a>)}</div></li>;
    })}</ul>}
    <p className="interest-goal">{dailyGoalLabel(profile.learningPreferences?.dailyGoal)}{t(" · предпочтение, не таймер")}</p>
  </section>;
}

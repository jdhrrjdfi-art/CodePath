import { t } from "../i18n/locale";
import { ArrowUpRight } from 'lucide-react';
import { courseHref } from '../content/catalog';
import { describeInterest } from '../content/interests';
import { useLearning } from '../state/learning-context';
import { chosenInterests, isSupplementaryCourse } from '../content/supplementary-courses';
import {LearningPreferencesSettings} from './LearningPreferencesSettings';

const tileText = (value: string) => value.replace(/\s*—\s*/gu, ', ').replace(/\.+$/u, '');

export function InterestOverview() {
  const { profile } = useLearning();
  const interests = chosenInterests(profile.learningPreferences?.interests ?? []);
  return <section className="interest-overview" data-motion-item aria-labelledby="interests-title">
    <div className="interest-overview-heading"><h2 id="interests-title">{t("Ваши интересы")}</h2><LearningPreferencesSettings/></div>
    {!interests.length ? <p>{t("Направления пока не выбраны")}</p> : <ul>{interests.map((interest) => {
      const item = describeInterest(interest);
      return <li key={item.key}><div><strong>{item.title}</strong><span className="interest-status">{item.status}</span><p>{tileText(item.description)}</p></div><div className="interest-course-links">{item.courses.filter(course => !isSupplementaryCourse(course.id)).map((course) => <a className="subtle-link" key={course.id} href={courseHref(course.id)}>{course.status === 'available' ? t("Открыть: ") : t("О плане: ")}{course.title}<ArrowUpRight size={14} /></a>)}</div></li>;
    })}</ul>}
  </section>;
}

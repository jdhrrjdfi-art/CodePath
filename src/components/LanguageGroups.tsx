import { useRef, useState } from 'react';
import { useSurfaceMotion } from '../appearance/motion';
import { ArrowLeft, ArrowUpRight } from 'lucide-react';
import { languageGroups, groupLanguages, groupProgramHref } from '../content/language-groups';
import { courseHref } from '../content/catalog';
import { useLearning } from '../state/learning-context';
import { LanguageIcon } from './LanguageIcon';
import { LanguageGroupChoices } from './LanguageGroupChoices';
import { Button } from './ui';
import { SupplementaryCourses } from './SupplementaryCourses';

export function LanguageGroups() {
  const { profile } = useLearning();
  const [groupId, setGroupId] = useState<string | null>(null);
  const [limit, setLimit] = useState(4);
  const group = languageGroups.find(item => item.id === groupId);
  const choices = group ? groupLanguages(group.id) : [];
  const surface = useRef<HTMLElement>(null);
  useSurfaceMotion(surface, (groupId ?? 'groups') + ':' + limit);
  return <section ref={surface} className="language-groups" aria-label="Языки по направлениям">
    <header className="language-groups-heading"><h2>Найти свой курс</h2><p>Выбери сферу и язык. Готовые уроки можно открыть сразу, персональную программу — составить с ИИ.</p></header>
    {!group ? <LanguageGroupChoices onChoose={id => { setGroupId(id); setLimit(4); }} /> : <>
      <div className="language-group-heading"><Button variant="ghost" onClick={() => setGroupId(null)}><ArrowLeft size={16} />Все группы</Button><h3>{group.title}</h3></div>
      <div className="language-group-grid">{choices.slice(0, limit).map(({ language, courses, hasPractice }) => {
        const selected = profile.learningPreferences?.interests.some(interest => interest.kind === 'language' && interest.languageId === language.id);
        return <article key={language.id} data-motion-item className="language-choice-card" role="group" aria-label={'Курс ' + language.title}>
          <div className="language-choice-title"><LanguageIcon languageId={language.id} /><h4>{language.title}</h4>{selected && <span className="soft-badge">Твой выбор</span>}</div>
          <p>{language.summary}</p>
          <span className="language-course-status">{courses.length ? 'Есть готовые уроки' : 'ИИ-программа по твоей цели'}</span>
          {courses.filter(course => course.directionId === 'programming-languages').map(course => <div key={course.id} className="language-course-match"><p>Для начала — основы языка. Это подготовка, не отдельный курс по выбранной сфере.</p><a className="button button-secondary" href={courseHref(course.id)}>Открыть: {course.title}<ArrowUpRight size={16} /></a></div>)}
          {!hasPractice && <p>Выполнение и проверка практики этого языка пока не готовы.</p>}
          <a className="subtle-link" href={groupProgramHref(language.id, group.id)}>Составить программу с ИИ<ArrowUpRight size={16} /></a>
        </article>;
      })}</div>
      {limit < choices.length && <Button variant="secondary" onClick={() => setLimit(previous => previous + 4)}>Ещё языки · {choices.length - limit}</Button>}
      <p className="language-group-note">Выбор группы не добавляет языки в твои интересы и не меняет прогресс. Для ИИ откроется форма с выбранным языком и целью, без автоматической отправки.</p>
    </>}
    <SupplementaryCourses groupId={group?.id} />
  </section>;
}

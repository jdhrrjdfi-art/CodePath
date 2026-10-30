import {revealNavigationTarget} from '../appearance/navigation-target';
import { t } from "../i18n/locale";
import { useId, useRef, useState } from 'react';
import { useSurfaceMotion } from '../appearance/motion';
import { ArrowLeft, ArrowUpRight, ChevronUp } from 'lucide-react';
import { languageGroups, groupLanguages } from '../content/language-groups';
import { courseHref, languages } from '../content/catalog';
import { normalizedLanguage } from '../content/execution-contract.mjs';
import { useLearning } from '../state/learning-context';
import { LanguageIcon } from './LanguageIcon';
import { LanguageGroupChoices } from './LanguageGroupChoices';
import { ContinueLearning } from './ContinueLearning';
import { Button } from './ui';
import { SupplementaryCourses } from './SupplementaryCourses';

export function LanguageGroups() {
  const { profile } = useLearning();
  const [groupId, setGroupId] = useState<string | null>(null);
  const [limit, setLimit] = useState(4);
  const [search,setSearch]=useState('');
  const own=normalizedLanguage(search);
  const matches=languages.filter(language=>language.kind==='programming'&&(language.title.toLowerCase().includes(search.trim().toLowerCase())||language.id===own.id));
  const listId = useId();
  const group = languageGroups.find(item => item.id === groupId);
  const choices = group ? groupLanguages(group.id) : [];
  const surface = useRef<HTMLElement>(null);
  useSurfaceMotion(surface, (groupId ?? 'groups') + ':' + limit);
  return <section ref={surface} className="language-groups" aria-label={t("Языки по направлениям")}>
    <header className="language-groups-heading"><h2>{t("Найти свой курс")}</h2><p>{t("Выбери сферу и язык; занятия будут подстроены под твою цель")}</p></header>
    <label className="language-search">{t('Поиск языка')}<input type="search" maxLength={150} value={search} placeholder={t('Название любого языка программирования')} onChange={event=>setSearch(event.target.value)}/></label>
    {search.trim()&&<div className="language-search-results" aria-label={t('Результаты поиска языков')}>{matches.map(language=><div key={language.id}><strong>{language.title}</strong><ContinueLearning language={language.id} title={language.title}/></div>)}{!own.known&&<div><strong>{own.title}</strong><ContinueLearning language="custom-language" title={own.title}/></div>}</div>}
    {!group ? <LanguageGroupChoices onChoose={id => { setGroupId(id); setLimit(4); }} /> : <>
      <div className="language-group-heading"><Button variant="ghost" onClick={() => setGroupId(null)}><ArrowLeft size={16} />{t("Все группы")}</Button><h3 tabIndex={-1}>{group.title}</h3></div>
      <div className="language-group-grid" id={listId}>{choices.slice(0, limit).map(({ language, courses, hasPractice }) => {
        const selected = profile.learningPreferences?.interests.some(interest => interest.kind === 'language' && interest.languageId === language.id);
        return <article key={language.id} data-motion-item className="language-choice-card" role="group" aria-label={t("Курс ") + language.title}>
          <div className="language-choice-title"><LanguageIcon languageId={language.id} /><h4>{language.title}</h4>{selected && <span className="soft-badge">{t("Твой выбор")}</span>}</div>
          <p>{t(language.summary??'')}</p>
          <span className="language-course-status">{courses.length ? t("Есть готовые уроки") : t("ИИ-программа по твоей цели")}</span>
          <details><summary>{t("История занятий")}</summary>{courses.filter(course => course.directionId === 'programming-languages').map(course => <div key={course.id} className="language-course-match"><p>{t("Для начала — основы языка. Это подготовка, не отдельный курс по выбранной сфере.")}</p><a className="button button-secondary" href={courseHref(course.id)}>{t("Открыть: ")}{course.title}<ArrowUpRight size={16} /></a></div>)}</details>
          {!hasPractice && <p>{t("Занятия создаёт ИИ. Проверка кода доступна при подключённом исполнителе.")}</p>}
          <ContinueLearning language={language.id} title={language.title}/>
        </article>;
      })}</div>
      {choices.length > 4 && <div className="language-list-actions">
        {limit < choices.length && <Button variant="secondary" aria-controls={listId} aria-expanded={limit > 4} onClick={() => setLimit(previous => previous + 4)}>{t("Ещё языки · ")}{choices.length - limit}</Button>}
        {limit > 4 && <Button variant="ghost" aria-controls={listId} aria-expanded="true" onClick={() => { setLimit(4); const title = surface.current?.querySelector<HTMLElement>('.language-group-heading h3'); title?.focus({ preventScroll: true }); revealNavigationTarget(title,{block:'center'}); }}><ChevronUp size={16} />{t("Свернуть список")}</Button>}
        <span className="language-list-count">{t("Показано ")}{Math.min(limit, choices.length)}{t(" из ")}{choices.length}</span>
      </div>}
      <p className="language-group-note">{t("Выбор группы сохраняет прежний прогресс; продолжить обучение можно у нужного языка")}</p>
    </>}
    <SupplementaryCourses groupId={group?.id} />
  </section>;
}

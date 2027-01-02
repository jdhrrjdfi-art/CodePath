import { t } from "../i18n/locale";
import { useDeferredValue, useId, useRef, useState } from 'react';
import { settleLanguageSearch, useSurfaceMotion } from '../appearance/motion';
import { ArrowLeft } from 'lucide-react';
import { languageGroups, groupLanguages } from '../content/language-groups';
import { languages } from '../content/catalog';
import { normalizedLanguage } from '../content/execution-contract.mjs';
import { LanguageIcon } from './LanguageIcon';
import { LanguageGroupChoices } from './LanguageGroupChoices';
import { ContinueLearning } from './ContinueLearning';
import { Button } from './ui';
import { SupplementaryCourses } from './SupplementaryCourses';

export function LanguageGroups() {
  const [groupId, setGroupId] = useState<string | null>(null);
  const [search,setSearch]=useState('');
  const query = useDeferredValue(search.trim());
  const own=normalizedLanguage(query);
  const matches=languages.filter(language=>language.kind==='programming'&&(language.title.toLowerCase().includes(query.toLowerCase())||language.id===own.id));
  const listId = useId();
  const group = languageGroups.find(item => item.id === groupId);
  const choices = group ? groupLanguages(group.id) : [];
  const surface = useRef<HTMLElement>(null);
  useSurfaceMotion(surface, (groupId ?? 'groups'));
  return <section ref={surface} className="language-groups" aria-label={t("Языки по направлениям")}>
    <header className="language-groups-heading"><h2>{t("Направления")}</h2></header>
    <label className="language-search">{t('Поиск языка')}<input type="search" data-language-search onFocus={event => settleLanguageSearch(event.currentTarget)} data-typing-motion="off" maxLength={150} value={search} placeholder={t('Название любого языка программирования')} onChange={event=>setSearch(event.target.value)}/></label>
    {query&&<div className="language-search-results" aria-label={t('Результаты поиска языков')}>{matches.map(language=><div key={language.id}><strong>{language.title}</strong><ContinueLearning language={language.id} title={language.title}/></div>)}{!own.known&&<div><strong>{own.title}</strong><ContinueLearning language="custom-language" title={own.title}/></div>}</div>}
    {!group ? <LanguageGroupChoices onChoose={id => { setGroupId(id); }} /> : <>
      <div className="language-group-heading"><Button variant="ghost" onClick={() => setGroupId(null)}><ArrowLeft size={16} />{t("Все группы")}</Button><h3 tabIndex={-1}>{group.title}</h3></div>
      <div className="language-group-grid" id={listId}>{choices.map(({ language }) => {
        return <article key={language.id} data-motion-item className="language-choice-card" role="group" tabIndex={0} aria-keyshortcuts="Enter Space" aria-label={t("Курс ") + language.title} onClick={event=>{
          if((event.target as Element).closest('button,a,input,[role="button"]'))return;
          event.currentTarget.querySelector<HTMLButtonElement>('.card-progress > button')?.click();
        }} onKeyDown={event=>{
          if((event.key==='Enter'||event.key===' ')&&event.target===event.currentTarget){event.preventDefault();event.currentTarget.querySelector<HTMLButtonElement>('.card-progress > button')?.click();}
        }}>
          <div className="language-choice-title"><LanguageIcon languageId={language.id} /><h4>{language.title}</h4></div>
          <p>{t(language.summary??'')}</p>
          <ContinueLearning language={language.id} title={language.title} cardAction/>
        </article>;
      })}</div>
    </>}
    <SupplementaryCourses groupId={group?.id} />
  </section>;
}

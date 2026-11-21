import {revealNavigationTarget} from '../appearance/navigation-target';
import { t } from "../i18n/locale";
import { useId, useRef, useState } from 'react';
import { useSurfaceMotion } from '../appearance/motion';
import { ArrowLeft, ChevronUp, Plus, X } from 'lucide-react';
import type { LearningInterest } from '../domain/preferences';
import { describeInterest, getInterestOptions } from '../content/interests';
import { languages } from '../content/catalog';
import { interestKey } from '../learning/preferences';
import { InterestIcon } from './InterestIcon';
import { LanguageIcon } from './LanguageIcon';
import { Select } from './Select';
import { Button } from './ui';
import { languageGroups } from '../content/language-groups';
import { LanguageGroupChoices } from './LanguageGroupChoices';
import { chosenInterests, supplementaryForGroup } from '../content/supplementary-courses';
import { SupplementaryCourses } from './SupplementaryCourses';

const industries = [
  { value: 'groups', get label() { return t("По направлениям"); } },
  { value: 'all', get label() { return t("Все языки"); } }, { value: 'available', get label() { return t("С практикой"); } },
  ...languageGroups.map(group => ({ value: group.id, label: group.title })),
];
function languageDetails(interest: LearningInterest) {
  if (interest.kind !== 'language') return undefined;
  const languageId = interest.languageId;
  return languages.find(language => language.id === languageId);
}
export function InterestPicker({ selected: storedSelection, onChange, variant = 'settings', groupId, concise = false }: { selected: LearningInterest[]; onChange: (interests: LearningInterest[]) => void; variant?: 'settings' | 'onboarding' | 'compact'; groupId?: string; concise?: boolean }) {
  const selected = chosenInterests(storedSelection);
  const [filter, setFilter] = useState(groupId ?? 'groups'), [customTitle, setCustomTitle] = useState(''), [customKind, setCustomKind] = useState('language');
  const [limit, setLimit] = useState(4);
  const listId = useId();
  const surface = useRef<HTMLDivElement>(null);
  useSurfaceMotion(surface, filter + ':' + limit);
  const selectedLanguages = selected.filter(interest => interest.kind === 'language');
  const activeGroup = languageGroups.find(group => group.id === filter);
  function showGroup(id: string) { setFilter(id); setLimit(4); }
  const [customError, setCustomError] = useState('');
  const options = getInterestOptions();
  const knownKeys = new Set(options.map(option => option.key));
  const supplementalIds = new Set(concise ? supplementaryForGroup(activeGroup?.id).map(item => item.course ? 'course:' + item.course.id : 'custom:supplement:' + item.id) : []);
  const unknown = selected.filter(interest => !knownKeys.has(interestKey(interest)) && !supplementalIds.has(interestKey(interest))).map(describeInterest);
  const languageOptions = options.filter(option => option.interest.kind === 'language').filter(option =>
    filter === 'all' || filter === 'available' ? filter === 'all' || option.hasAvailableCourse :
    languageDetails(option.interest)?.industries?.includes(filter)
  ).sort((first, second) => Number(second.hasAvailableCourse) - Number(first.hasAvailableCourse) || first.title.localeCompare(second.title, 'en'));
  const groups = [
    ...(['groups', 'custom'].includes(filter) ? [] : [{ title: activeGroup?.title ?? t("Языки программирования"), options: languageOptions.slice(0, limit) }]),
    ...(unknown.length ? [{ title: t("Твои направления"), options: unknown }] : []),
  ];
  function addCustom() {
    const title = customTitle.trim();
    if (!title || title.length > 150) { setCustomError(t("Укажи название до 150 символов.")); return; }
    const existing = selected.find(interest => interest.kind === 'custom' && interest.subjectKind === customKind && interest.title.toLocaleLowerCase() === title.toLocaleLowerCase());
    if (existing) { setCustomError(t("Это направление уже выбрано.")); return; }
    onChange([...selected, { kind: 'custom', id: crypto.randomUUID(), subjectKind: customKind === 'language' ? 'language' : 'topic', title }]);
    setCustomTitle(''); setCustomError('');
  }
  return <div ref={surface} className={'interest-picker choice-picker' + (variant === 'onboarding' ? ' interest-picker-tiles' : variant === 'compact' ? ' interest-picker-compact' : '')}>
    {groupId === undefined && <div className="interest-filter"><Select label={t("Показать языки")} value={filter} options={industries} onChange={showGroup} /></div>}
    {selectedLanguages.length > 0 && <div className="selected-language-chips" role="group" aria-label={t("Выбранные языки")}>{selectedLanguages.map(interest => <button type="button" key={interest.languageId} className="selected-language-chip" aria-label={t("Убрать ") + describeInterest(interest).title} onClick={() => onChange(selected.filter(item => interestKey(item) !== interestKey(interest)))}><LanguageIcon languageId={interest.languageId} />{describeInterest(interest).title}<X size={15} aria-hidden="true" /></button>)}</div>}
    {selected.some(interest=>interest.kind!=='language')&&<div className="selected-language-chips" role="group" aria-label={t('Выбранные курсы')}>{selected.filter(interest=>interest.kind!=='language').map(interest=><button type="button" key={interestKey(interest)} className="selected-language-chip" aria-label={t('Убрать ')+describeInterest(interest).title} onClick={()=>onChange(selected.filter(item=>interestKey(item)!==interestKey(interest)))}>{describeInterest(interest).title}<X size={15} aria-hidden="true"/></button>)}</div>}
    {groupId === undefined && (filter === 'groups' ? <LanguageGroupChoices onChoose={showGroup} selectedLanguageIds={selectedLanguages.map(interest => interest.languageId)} /> : <div className="interest-group-back"><Button type="button" variant="ghost" onClick={() => showGroup('groups')}><ArrowLeft size={16} />{t("Все группы")}</Button></div>)}
    {groups.map(group => <fieldset key={group.title} className="interest-group">
      <legend tabIndex={-1}>{group.title}</legend>
      {group.options.length ? <div className="interest-options" id={group.title === (activeGroup?.title ?? t("Языки программирования")) ? listId : undefined}>{group.options.map(option => {
        const checked = selected.some(interest => interestKey(interest) === option.key);
        return <label key={option.key} data-motion-item className={'interest-option choice-card' + (checked ? ' chosen' : '')} data-interest={option.key}>
          <input type="checkbox" aria-label={option.title} checked={checked} onChange={() => onChange(checked ? selected.filter(interest => interestKey(interest) !== option.key) : [...selected, option.interest])} />
          <span className="choice-card-icon" aria-hidden="true"><InterestIcon interest={option.interest} /></span>
          <span className="choice-card-copy"><span className="interest-option-heading"><strong>{option.title}</strong></span>
            {!concise && <><span className="interest-description">{languageDetails(option.interest)?.summary ?? option.summary}</span>
            <span className="interest-status">{option.interest.kind === 'language' && option.interest.languageId === 'python' ? t("Вводный модуль") : option.interest.kind === 'language' && !option.hasAvailableCourse ? t("ИИ-программа по запросу · практика ограничена") : option.displayStatus}</span></>}
          </span>
          {variant === 'onboarding' && <span className="choice-card-check" aria-hidden="true" />}
        </label>;
      })}</div> : <p role="status">{t("В этой группе пока нет языков.")}</p>}
      {filter !== 'groups' && group.title === (activeGroup?.title ?? t("Языки программирования")) && languageOptions.length > 4 && <div className="language-list-actions">
        {limit < languageOptions.length && <Button type="button" variant="secondary" aria-controls={listId} aria-expanded={limit > 4} onClick={() => setLimit(previous => previous + 4)}>{t("Ещё языки · ")}{languageOptions.length - limit}</Button>}
        {!concise && limit > 4 && <Button type="button" variant="ghost" aria-controls={listId} aria-expanded="true" onClick={() => { setLimit(4); const title = surface.current?.querySelector<HTMLElement>('.interest-group legend'); title?.focus({ preventScroll: true }); revealNavigationTarget(title,{block:'center'}); }}><ChevronUp size={16} />{t("Свернуть список")}</Button>}
        {!concise && <span className="language-list-count">{t("Показано ")}{Math.min(limit, languageOptions.length)}{t(" из ")}{languageOptions.length}</span>}
      </div>}
    </fieldset>)}
    <SupplementaryCourses groupId={activeGroup?.id} concise={concise} onboarding selected={selected} onChange={onChange} />
    <section className="custom-interest" aria-labelledby={'custom-interest-' + variant}>
      <h2 id={'custom-interest-' + variant}>{t("Свой язык или тема")}</h2>
      <div className="custom-interest-fields"><Select label={t("Тип интереса")} value={customKind} onChange={setCustomKind} options={[{ value: 'language', label: t("Язык") }, { value: 'topic', label: t("Тема") }]} />
        <label>{t("Название")}<input value={customTitle} maxLength={150} onChange={event => { setCustomTitle(event.target.value); setCustomError(''); }} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addCustom(); } }} placeholder={t("Например, Zig или базы данных")} /></label>
        <Button variant="secondary" type="button" onClick={addCustom} disabled={!customTitle.trim()}><Plus size={16} />{t("Добавить")}</Button>
      </div>
      {customError && <p role="alert">{customError}</p>}
      {!concise && <p>{t("Программу можно создать с подключённым ИИ. Практика доступна не для всех тем.")}</p>}
    </section>
  </div>;
}

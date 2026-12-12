import {revealNavigationTarget} from '../appearance/navigation-target';
import { t } from "../i18n/locale";
import { useId, useRef, useState } from 'react';
import { useSurfaceMotion } from '../appearance/motion';
import { ArrowLeft, ChevronUp, Plus } from 'lucide-react';
import type { LearningInterest } from '../domain/preferences';
import { describeInterest, getInterestOptions } from '../content/interests';
import { languages } from '../content/catalog';
import { interestKey } from '../learning/preferences';
import { InterestIcon } from './InterestIcon';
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
  const [filter, setFilter] = useState(groupId ?? 'groups'), [customTitle, setCustomTitle] = useState('');
  const [limit, setLimit] = useState(4);
  const listId = useId();
  const surface = useRef<HTMLDivElement>(null);
  useSurfaceMotion(surface, filter + ':' + limit);
  const selectedLanguages = selected.filter(interest => interest.kind === 'language');
  const activeGroup = languageGroups.find(group => group.id === filter);
  function showGroup(id: string) { setFilter(id); setLimit(4); }
  const [editingLanguage, setEditingLanguage] = useState(false);
  const [customError, setCustomError] = useState('');
  const options = getInterestOptions();
  const knownKeys = new Set(options.map(option => option.key));
  const supplementalIds = new Set(supplementaryForGroup(activeGroup?.id).map(item => item.course ? 'course:' + item.course.id : 'custom:supplement:' + item.id));
  const unknown = selected.filter(interest => !knownKeys.has(interestKey(interest)) && !supplementalIds.has(interestKey(interest))).map(describeInterest);
  const selectedLanguageOrder = new Map(selectedLanguages.map((interest, index) => [interest.languageId, index]));
  const languageOptions = options.filter(option => option.interest.kind === 'language').filter(option =>
    filter === 'all' || filter === 'available' ? filter === 'all' || option.hasAvailableCourse :
    languageDetails(option.interest)?.industries?.includes(filter)
  ).sort((first, second) => {
    const firstId = first.interest.kind === 'language' ? first.interest.languageId : '';
    const secondId = second.interest.kind === 'language' ? second.interest.languageId : '';
    const firstOrder = selectedLanguageOrder.get(firstId), secondOrder = selectedLanguageOrder.get(secondId);
    if (firstOrder !== undefined || secondOrder !== undefined) {
      if (firstOrder === undefined) return 1;
      if (secondOrder === undefined) return -1;
      return firstOrder - secondOrder;
    }
    return Number(second.hasAvailableCourse) - Number(first.hasAvailableCourse) || first.title.localeCompare(second.title, 'en');
  });
  const selectedOptions = languageOptions.filter(option => option.interest.kind === 'language' && selectedLanguageOrder.has(option.interest.languageId));
  const visibleLanguages = [...selectedOptions, ...languageOptions.filter(option => option.interest.kind !== 'language' || !selectedLanguageOrder.has(option.interest.languageId)).slice(0, Math.max(0, limit - selectedOptions.length))];
  const groups = [
    ...(['groups', 'custom'].includes(filter) ? [] : [{ title: activeGroup?.title ?? t("Языки программирования"), options: visibleLanguages }]),
    ...(unknown.length ? [{ title: t("Твои направления"), options: unknown }] : []),
  ];
  function addCustom() {
    const title = customTitle.trim();
    if (!title || title.length > 150) { setCustomError(t("Укажи название до 150 символов.")); return; }
    const catalogOption = options.find(option => option.interest.kind === 'language' && option.title.toLocaleLowerCase() === title.toLocaleLowerCase());
    if (catalogOption) {
      if (!selected.some(item => interestKey(item) === catalogOption.key)) onChange([...selected, catalogOption.interest]);
      setEditingLanguage(false);
      setCustomTitle('');
      setCustomError('');
      return;
    }
    const existing = selected.find(interest => interest.kind === 'custom' && interest.subjectKind === 'language' && interest.title.toLocaleLowerCase() === title.toLocaleLowerCase());
    if (existing) { setCustomError(t("Это направление уже выбрано.")); return; }
    onChange([...selected, { kind: 'custom', id: crypto.randomUUID(), subjectKind: 'language', title }]);
    setEditingLanguage(false); setCustomTitle(''); setCustomError('');
  }
  return <div ref={surface} className={'interest-picker choice-picker' + (variant === 'onboarding' ? ' interest-picker-tiles' : variant === 'compact' ? ' interest-picker-compact' : '')}>
    {groupId === undefined && <div className="interest-filter"><Select label={t("Показать языки")} value={filter} options={industries} onChange={showGroup} /></div>}
    {groupId === undefined && (filter === 'groups' ? <LanguageGroupChoices onChoose={showGroup} selectedLanguageIds={selectedLanguages.map(interest => interest.languageId)} /> : <div className="interest-group-back"><Button type="button" variant="ghost" onClick={() => showGroup('groups')}><ArrowLeft size={16} />{t("Все группы")}</Button></div>)}
    {groups.map(group => <fieldset key={group.title} className="interest-group">
      <legend tabIndex={-1}>{group.title}</legend>
      {group.options.length ? <div className="interest-options" id={group.title === (activeGroup?.title ?? t("Языки программирования")) ? listId : undefined}>{group.options.map(option => {
        const checked = selected.some(interest => interestKey(interest) === option.key);
        return <button type="button" key={option.key} data-motion-item className={'interest-option choice-card' + (checked ? ' chosen' : '')} data-interest={option.key}
          aria-pressed={checked} aria-label={option.title} onClick={() => onChange(checked ? selected.filter(item => interestKey(item) !== option.key) : [option.interest, ...selected])}>
          <span className="choice-card-icon" aria-hidden="true"><InterestIcon interest={option.interest} /></span>
          <span className="choice-card-copy"><span className="interest-option-heading"><strong>{option.title}</strong></span>
            {!concise && <><span className="interest-description">{languageDetails(option.interest)?.summary ?? option.summary}</span>
            <span className="interest-status">{option.interest.kind === 'language' && option.interest.languageId === 'python' ? t("Вводный модуль") : option.interest.kind === 'language' && !option.hasAvailableCourse ? t("Экспериментальная программа ИИ · выполнение кода не подтверждено") : option.displayStatus}</span></>}
          </span>
        </button>;
      })}
      {variant === 'onboarding' && group.options === visibleLanguages && <button type="button" className="interest-option choice-card" aria-expanded={editingLanguage} onClick={() => setEditingLanguage(open => !open)}><Plus aria-hidden="true" size={20}/>{t("Любой язык")}</button>}
      </div> : <p role="status">{t("В этой группе пока нет языков.")}</p>}
      {filter !== 'groups' && group.title === (activeGroup?.title ?? t("Языки программирования")) && visibleLanguages.length < languageOptions.length && <div className="language-list-actions">
        <Button type="button" variant="secondary" aria-controls={listId} aria-expanded={limit > 4} onClick={() => setLimit(previous => previous + 4)}>{t("Ещё языки · ")}{languageOptions.length - visibleLanguages.length}</Button>
        {!concise && limit > 4 && <Button type="button" variant="ghost" aria-controls={listId} aria-expanded="true" onClick={() => { setLimit(4); const title = surface.current?.querySelector<HTMLElement>('.interest-group legend'); title?.focus({ preventScroll: true }); revealNavigationTarget(title,{block:'center'}); }}><ChevronUp size={16} />{t("Свернуть список")}</Button>}
        {!concise && <span className="language-list-count">{t("Показано ")}{visibleLanguages.length}{t(" из ")}{languageOptions.length}</span>}
      </div>}
    </fieldset>)}
    {(variant !== 'onboarding' || editingLanguage || !visibleLanguages.length) && <section className="custom-interest" aria-labelledby={'custom-interest-' + variant}>
      <h2 id={'custom-interest-' + variant}>{t("Свой язык программирования")}</h2>
      <div className="custom-interest-fields">
        <label>{t("Название")}<input autoFocus={editingLanguage} value={customTitle} maxLength={150} onChange={event => { setCustomTitle(event.target.value); setCustomError(''); }} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addCustom(); } }} placeholder={t("Например, Zig")} /></label>
        <Button variant="secondary" type="button" onClick={addCustom} disabled={!customTitle.trim()}><Plus size={16} />{t("Добавить")}</Button>
      </div>
      {customError && <p role="alert">{customError}</p>}
    </section>}
    <SupplementaryCourses groupId={activeGroup?.id} concise={concise} onboarding selected={selected} onChange={onChange} />
  </div>;
}

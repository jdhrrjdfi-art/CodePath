import { t } from "../i18n/locale";
import { useId, useRef, useState } from 'react';
import { useSurfaceMotion } from '../appearance/motion';
import { ArrowLeft, Plus, ChevronDown } from 'lucide-react';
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
  const listId = useId();
  const [expanded,setExpanded]=useState(true);
  const surface = useRef<HTMLDivElement>(null);
  useSurfaceMotion(surface, filter);
  const selectedLanguages = selected.filter(interest => interest.kind === 'language');
  const activeGroup = languageGroups.find(group => group.id === filter);
  function showGroup(id: string) { setFilter(id); }
  const [editingLanguage, setEditingLanguage] = useState(false);
  const [customError, setCustomError] = useState('');
  const options = getInterestOptions();
  const knownKeys = new Set(options.map(option => option.key));
  const supplementalIds = new Set(supplementaryForGroup(activeGroup?.id).map(item => item.course ? 'course:' + item.course.id : 'custom:supplement:' + item.id));
  const unknown = selected.filter(interest => !knownKeys.has(interestKey(interest)) && !supplementalIds.has(interestKey(interest))).map(describeInterest);
  const selectedLanguageOrder = new Map(selectedLanguages.map((interest, index) => [interest.languageId, index]));
  const languageOptions = options.filter(option => option.interest.kind === 'language').filter(option =>
    variant==='onboarding' || (filter === 'all' || filter === 'available' ? filter === 'all' || option.hasAvailableCourse :
    languageDetails(option.interest)?.industries?.includes(filter))
  ).sort((first, second) => {
    if(variant==='onboarding'){
      const relevant=(item:typeof first)=>Number(languageDetails(item.interest)?.industries?.includes(filter)??false);
      return relevant(second)-relevant(first)||first.title.localeCompare(second.title,'en');
    }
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
  const visibleLanguages = languageOptions;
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
      setEditingLanguage(false); setExpanded(true);
      setCustomTitle('');
      setCustomError('');
      return;
    }
    const existing = selected.find(interest => interest.kind === 'custom' && interest.subjectKind === 'language' && interest.title.toLocaleLowerCase() === title.toLocaleLowerCase());
    if (existing) { setCustomError(t("Это направление уже выбрано.")); return; }
    onChange([...selected, { kind: 'custom', id: crypto.randomUUID(), subjectKind: 'language', title }]);
    setEditingLanguage(false); setExpanded(true); setCustomTitle(''); setCustomError('');
  }
  return <div ref={surface} className={'interest-picker choice-picker' + (variant === 'onboarding' ? ' interest-picker-tiles' : variant === 'compact' ? ' interest-picker-compact' : '')}>
    {groupId === undefined && <div className="interest-filter"><Select label={t("Показать языки")} value={filter} options={industries} onChange={showGroup} /></div>}
    {groupId === undefined && (filter === 'groups' ? <LanguageGroupChoices onChoose={showGroup} selectedLanguageIds={selectedLanguages.map(interest => interest.languageId)} /> : <div className="interest-group-back"><Button type="button" variant="ghost" onClick={() => showGroup('groups')}><ArrowLeft size={16} />{t("Все группы")}</Button></div>)}
    {groups.map(group => <fieldset key={group.title} className="interest-group">
      {variant==='onboarding'&&group.options===visibleLanguages
        ? <legend className="language-picker-legend"><button type="button" aria-expanded={expanded} aria-controls={listId}
            onClick={()=>{setExpanded(open=>!open);setEditingLanguage(false);}}><span>{t('Языки программирования')}</span>
            <strong>{selectedLanguages.length ? selectedLanguages.map(item=>describeInterest(item).title).join(', ') : group.title}</strong>
            <ChevronDown size={17} aria-hidden="true"/></button>
            <button className="language-picker-add" type="button" aria-label={t('Любой язык')} title={t('Любой язык')} aria-expanded={editingLanguage}
              onClick={()=>{setEditingLanguage(open=>!open);setExpanded(false);}}><Plus aria-hidden="true" size={20}/></button>
          </legend>
        : <legend tabIndex={-1}>{group.title}</legend>}
      {group.options.length ? <div className="interest-options" hidden={variant==='onboarding'&&group.options===visibleLanguages&&!expanded} id={group.title === (activeGroup?.title ?? t("Языки программирования")) ? listId : undefined}>{group.options.map(option => {
        const checked = selected.some(interest => interestKey(interest) === option.key);
        return <button type="button" key={option.key} data-motion-item className={'interest-option choice-card' + (checked ? ' chosen' : '')} data-interest={option.key}
          aria-pressed={checked} aria-label={option.title} onClick={() => onChange(checked ? selected.filter(item => interestKey(item) !== option.key) : [option.interest, ...selected])}>
          <span className="choice-card-icon" aria-hidden="true"><InterestIcon interest={option.interest} /></span>
          <span className="choice-card-copy"><span className="interest-option-heading"><strong>{option.title}</strong></span>
            {variant!=='onboarding'&&!concise && <><span className="interest-description">{languageDetails(option.interest)?.summary ?? option.summary}</span>
            <span className="interest-status">{option.interest.kind === 'language' && option.interest.languageId === 'python' ? t("Вводный модуль") : option.interest.kind === 'language' && !option.hasAvailableCourse ? t("Персональная программа") : option.displayStatus}</span></>}
          </span>
        </button>;
      })}

      </div> : <p role="status">{t("В этой группе пока нет языков.")}</p>}
    </fieldset>)}
    {variant!=='onboarding'&&<button type="button" className="button button-secondary add-language" aria-label={t('Любой язык')} aria-expanded={editingLanguage} onClick={()=>setEditingLanguage(open=>!open)}>+</button>}
    {(editingLanguage || !visibleLanguages.length) && <section className="custom-interest" aria-labelledby={'custom-interest-' + variant}>
      <h2 id={'custom-interest-' + variant}>{t("Свой язык программирования")}</h2>
      <div className="custom-interest-fields">
        <label>{t("Название")}<input autoFocus={editingLanguage} value={customTitle} maxLength={150} onChange={event => { setCustomTitle(event.target.value); setCustomError(''); }} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addCustom(); } }} placeholder={t("Например, Zig")} /></label>
        <Button variant="secondary" type="button" onClick={addCustom} disabled={!customTitle.trim()}><Plus size={16} />{t("Добавить")}</Button>
      </div>
      {customError && <p role="alert">{customError}</p>}
    </section>}
    {(editingLanguage||!visibleLanguages.length)&&<SupplementaryCourses groupId={activeGroup?.id} concise={concise} onboarding selected={selected} onChange={onChange} />}
  </div>;
}

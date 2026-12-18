import { t } from "../i18n/locale";
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { useSurfaceMotion, useTileReorder } from '../appearance/motion';
import { ArrowLeft, Plus, X } from 'lucide-react';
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
import './interest-picker.css';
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
type LeavingLanguage = { key: string; title: string };

function LeavingLanguageChip({ item, onFinish }: { item: LeavingLanguage; onFinish: (key: string) => void }) {
  const chip = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const target = chip.current;
    if (!target) return;
    const duration = Math.min(240, Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--enter-duration')) || 180);
    const animation = target.animate([{ opacity: 1, transform: 'translateY(0)' }, { opacity: 0, transform: 'translateY(-8px)' }], { duration, easing: 'ease-in' });
    let active = true;
    const finish = () => { if (active) onFinish(item.key); };
    void animation.finished.then(finish, finish);
    return () => { active = false; animation.cancel(); };
  }, [item.key, onFinish]);
  return <button ref={chip} type="button" aria-hidden="true" disabled tabIndex={-1} data-removing="true">
    <span dir="auto">{item.title}</span><X aria-hidden="true" size={16}/>
  </button>;
}
export function InterestPicker({ selected: storedSelection, onChange, variant = 'settings', groupId, concise = false }: { selected: LearningInterest[]; onChange: (interests: LearningInterest[]) => void; variant?: 'settings' | 'onboarding' | 'compact'; groupId?: string; concise?: boolean }) {
  const selected = chosenInterests(storedSelection);
  const [filter, setFilter] = useState(groupId ?? (variant === 'onboarding' ? 'all' : 'groups')), [customTitle, setCustomTitle] = useState('');
  const surface = useRef<HTMLDivElement>(null);
  const addLanguageButton = useRef<HTMLButtonElement>(null);
  const [leaving, setLeaving] = useState<LeavingLanguage[]>([]);
  const finishLeaving = useCallback((key: string) => setLeaving(items => items.filter(item => item.key !== key)), []);
  useSurfaceMotion(surface, filter);
  const captureOrder = useTileReorder(surface);
  const selectedLanguages = selected.filter(interest => interest.kind === 'language');
  const activeGroup = languageGroups.find(group => group.id === filter);
  function showGroup(id: string) { setFilter(id); }
  const [editingLanguage, setEditingLanguage] = useState(false);
  const [customError, setCustomError] = useState('');
  const options = getInterestOptions();
  const knownKeys = new Set(options.map(option => option.key));
  const supplementalIds = new Set(supplementaryForGroup(activeGroup?.id).map(item => item.course ? 'course:' + item.course.id : 'custom:supplement:' + item.id));
  const unknown = selected.filter(interest => !knownKeys.has(interestKey(interest)) && !supplementalIds.has(interestKey(interest))).map(describeInterest);
  const customLanguages = unknown.filter(({ interest }) => interest.kind === 'custom' && interest.subjectKind === 'language');
  const otherInterests = unknown.filter(option => !customLanguages.includes(option));
  const selectedLanguageOrder = new Map(selectedLanguages.map((interest, index) => [interest.languageId, index]));
  const languageOptions = options.filter(option => option.interest.kind === 'language').filter(option =>
    variant==='onboarding' || (filter === 'all' || filter === 'available' ? filter === 'all' || option.hasAvailableCourse :
    languageDetails(option.interest)?.industries?.includes(filter))
  ).sort((first, second) => {
    const firstId = first.interest.kind === 'language' ? first.interest.languageId : '';
    const secondId = second.interest.kind === 'language' ? second.interest.languageId : '';
    const firstOrder = selectedLanguageOrder.get(firstId), secondOrder = selectedLanguageOrder.get(secondId);
    if (firstOrder !== undefined || secondOrder !== undefined) {
      if (firstOrder === undefined) return 1;
      if (secondOrder === undefined) return -1;
      return firstOrder - secondOrder;
    }
    if(variant==='onboarding'){
      const relevant=(item:typeof first)=>Number(languageDetails(item.interest)?.industries?.includes(filter)??false);
      return relevant(second)-relevant(first)||first.title.localeCompare(second.title,'en');
    }
    return Number(second.hasAvailableCourse) - Number(first.hasAvailableCourse) || first.title.localeCompare(second.title, 'en');
  });
  const visibleLanguages = languageOptions;
  const groups = [
    ...(variant!=='onboarding' && ['groups', 'custom'].includes(filter) ? [] : [{ title: activeGroup?.title ?? t("Языки программирования"), options: visibleLanguages }]),
    ...(otherInterests.length ? [{ title: t("Твои направления"), options: otherInterests }] : []),
  ];
  function addCustom() {
    const title = customTitle.trim();
    if (!title || title.length > 150) { setCustomError(t("Укажи название до 150 символов.")); return; }
    const catalogOption = options.find(option => option.interest.kind === 'language' && option.title.toLocaleLowerCase() === title.toLocaleLowerCase());
    if (catalogOption) {
      if (!selected.some(item => interestKey(item) === catalogOption.key)) {
        captureOrder();
        onChange([catalogOption.interest, ...selected]);
      }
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
  const customChoices = (customLanguages.length > 0 || leaving.length > 0) && <div className="chosen-custom-languages">
    {customLanguages.map(({key, title}) => <button type="button" key={key} data-interest={key} aria-pressed="true"
      title={title} aria-label={title} onClick={event => {
        if (document.documentElement.dataset.motion === 'on' && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
          setLeaving(items => [...items, { key, title }]);
        }
        if (event.detail === 0) addLanguageButton.current?.focus({ preventScroll: true });
        // The selection is authoritative now; the outgoing chip never writes back to the draft.
        onChange(selected.filter(item => interestKey(item) !== key));
      }}>
      <span dir="auto">{title}</span><X aria-hidden="true" size={16}/>
    </button>)}
    {leaving.map(item => <LeavingLanguageChip key={item.key} item={item} onFinish={finishLeaving}/>)}
  </div>;
  const languageForm = editingLanguage && <section className="custom-interest" aria-label={t("Свой язык программирования")}>
      <div className="custom-interest-fields">
        <input aria-label={t("Название")} autoFocus value={customTitle} maxLength={150} onChange={event => { setCustomTitle(event.target.value); setCustomError(''); }} onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); addCustom(); } }} placeholder={t("Например, Zig")} />
        <Button variant="secondary" type="button" onClick={addCustom} disabled={!customTitle.trim()}>{t("Добавить")}</Button>
      </div>
      {customError && <p role="alert">{customError}</p>}
    </section>;
  const supplementary = <SupplementaryCourses groupId={activeGroup?.id} concise={variant==='onboarding'||concise} onboarding selected={selected} onChange={onChange} />;
  return <div ref={surface} className={'interest-picker choice-picker' + (variant === 'onboarding' ? ' interest-picker-tiles' : variant === 'compact' ? ' interest-picker-compact' : '')}>
    {variant !== 'onboarding' && groupId === undefined && <div className="interest-filter"><Select label={t("Показать языки")} value={filter} options={industries} onChange={showGroup} /></div>}
    {variant !== 'onboarding' && groupId === undefined && (filter === 'groups' ? <LanguageGroupChoices onChoose={showGroup} selectedLanguageIds={selectedLanguages.map(interest => interest.languageId)} /> : <div className="interest-group-back"><Button type="button" variant="ghost" onClick={() => showGroup('groups')}><ArrowLeft size={16} />{t("Все группы")}</Button></div>)}
    {variant!=='onboarding'&&<button ref={addLanguageButton} type="button" className="button button-secondary add-language" aria-label={t('Любой язык')} aria-expanded={editingLanguage} onClick={()=>setEditingLanguage(open=>!open)}>+</button>}
    {variant!=='onboarding' && <>{languageForm}{customChoices}</>}
    {groups.map(group => <fieldset key={group.title} className="interest-group">
      {variant==='onboarding'&&group.options===visibleLanguages
        ? <legend className="language-picker-legend language-picker-open">
            <span>{t('Языки программирования')}</span>
            <button ref={addLanguageButton} className="language-picker-add" type="button" aria-label={t('Любой язык')} title={t('Любой язык')} aria-expanded={editingLanguage}
              onClick={()=>setEditingLanguage(open=>!open)}><Plus aria-hidden="true" size={20}/></button>
          </legend>
        : <legend tabIndex={-1}>{group.title}</legend>}
      {variant==='onboarding' && group.options===visibleLanguages && <>{languageForm}{customChoices}</>}
      {group.options.length ? <div className="interest-options">{group.options.map(option => {
        const checked = selected.some(interest => interestKey(interest) === option.key);
        return <button type="button" key={option.key} data-motion-item className={'interest-option choice-card' + (checked ? ' chosen' : '')} data-interest={option.key}
          aria-pressed={checked} aria-label={option.title} onClick={() => {
            captureOrder();
            onChange(checked ? selected.filter(item => interestKey(item) !== option.key) : [option.interest, ...selected]);
          }}>
          <span className="choice-card-icon" aria-hidden="true"><InterestIcon interest={option.interest} /></span>
          <span className="choice-card-copy"><span className="interest-option-heading"><strong>{option.title}</strong></span>
            {variant!=='onboarding'&&!concise && <><span className="interest-description">{languageDetails(option.interest)?.summary ?? option.summary}</span>
            <span className="interest-status">{option.interest.kind === 'language' && option.interest.languageId === 'python' ? t("Вводный модуль") : option.interest.kind === 'language' && !option.hasAvailableCourse ? t("Персональная программа") : option.displayStatus}</span></>}
          </span>
        </button>;
      })}

      </div> : <p role="status">{t("В этой группе пока нет языков.")}</p>}
      {variant==='onboarding' && group.options===visibleLanguages && supplementary}
    </fieldset>)}
    {variant!=='onboarding' && supplementary}
  </div>;
}

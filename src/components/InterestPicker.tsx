import { useState } from 'react';
import { BookOpen, Check, PanelsTopLeft, Plus, Shapes } from 'lucide-react';
import type { LearningInterest } from '../domain/preferences';
import { describeInterest, getInterestOptions } from '../content/interests';
import { languages } from '../content/catalog';
import { interestKey } from '../learning/preferences';
import { LanguageIcon } from './LanguageIcon';
import { Select } from './Select';
import { Button } from './ui';

const industries = [
  { value: 'all', label: 'Все языки' }, { value: 'available', label: 'С практикой' },
  { value: 'web', label: 'Веб-разработка' }, { value: 'ai', label: 'ИИ и данные' },
  { value: 'apps', label: 'Приложения' }, { value: 'games', label: 'Игры' },
  { value: 'graphics', label: '3D и графика' }, { value: 'systems', label: 'Системы и DevOps' },
  { value: 'embedded', label: 'Электроника' },
];
function languageDetails(interest: LearningInterest) {
  if (interest.kind !== 'language') return undefined;
  const languageId = interest.languageId;
  return languages.find(language => language.id === languageId);
}
export function InterestIcon({ interest }: { interest: LearningInterest }) {
  return interest.kind === 'language' ? <LanguageIcon languageId={interest.languageId} />
    : interest.kind === 'direction' ? <BookOpen size={25} /> : interest.kind === 'course' ? <PanelsTopLeft size={25} /> : <Shapes size={25} />;
}
export function InterestPicker({ selected, onChange, variant = 'settings' }: { selected: LearningInterest[]; onChange: (interests: LearningInterest[]) => void; variant?: 'settings' | 'onboarding' | 'compact' }) {
  const [filter, setFilter] = useState('all'), [customTitle, setCustomTitle] = useState(''), [customKind, setCustomKind] = useState('language');
  const [customError, setCustomError] = useState('');
  const options = getInterestOptions();
  const knownKeys = new Set(options.map(option => option.key));
  const unknown = selected.filter(interest => !knownKeys.has(interestKey(interest))).map(describeInterest);
  const languageOptions = options.filter(option => option.interest.kind === 'language').filter(option =>
    filter === 'all' || filter === 'available' ? filter === 'all' || option.hasAvailableCourse :
    languageDetails(option.interest)?.industries?.includes(filter)
  ).sort((first, second) => Number(second.hasAvailableCourse) - Number(first.hasAvailableCourse) || first.title.localeCompare(second.title, 'en'));
  const groups = [
    { title: 'Языки программирования', options: languageOptions },
    { title: 'Другие направления', options: options.filter(option => option.interest.kind !== 'language') },
    ...(unknown.length ? [{ title: 'Твои направления', options: unknown }] : []),
  ];
  function addCustom() {
    const title = customTitle.trim();
    if (!title || title.length > 150) { setCustomError('Укажи название до 150 символов.'); return; }
    const existing = selected.find(interest => interest.kind === 'custom' && interest.subjectKind === customKind && interest.title.toLocaleLowerCase() === title.toLocaleLowerCase());
    if (existing) { setCustomError('Это направление уже выбрано.'); return; }
    onChange([...selected, { kind: 'custom', id: crypto.randomUUID(), subjectKind: customKind === 'language' ? 'language' : 'topic', title }]);
    setCustomTitle(''); setCustomError('');
  }
  return <div className={'interest-picker choice-picker' + (variant === 'onboarding' ? ' interest-picker-tiles' : variant === 'compact' ? ' interest-picker-compact' : '')}>
    <div className="interest-filter"><Select label="Показать языки" value={filter} options={industries} onChange={setFilter} /></div>
    {groups.map(group => <fieldset key={group.title} className="interest-group">
      <legend>{group.title}</legend>
      {group.options.length ? <div className="interest-options">{group.options.map(option => {
        const checked = selected.some(interest => interestKey(interest) === option.key);
        return <label key={option.key} className={'interest-option choice-card' + (checked ? ' chosen' : '')} data-interest={option.key}>
          <input type="checkbox" aria-label={option.title} checked={checked} onChange={() => onChange(checked ? selected.filter(interest => interestKey(interest) !== option.key) : [...selected, option.interest])} />
          <span className="choice-card-icon" aria-hidden="true"><InterestIcon interest={option.interest} /></span>
          <span className="choice-card-copy"><span className="interest-option-heading"><strong>{option.title}</strong></span>
            <span className="interest-description">{languageDetails(option.interest)?.summary ?? option.summary}</span>
            <span className="interest-status">{option.interest.kind === 'language' && option.interest.languageId === 'python' ? 'Вводный модуль' : option.displayStatus}</span>
          </span>
          <span className="choice-card-check" aria-hidden="true">{checked && <Check size={14} />}</span>
        </label>;
      })}</div> : <p role="status">В этой группе пока нет языков.</p>}
    </fieldset>)}
    <section className="custom-interest" aria-labelledby={'custom-interest-' + variant}>
      <h2 id={'custom-interest-' + variant}>Свой язык или тема</h2>
      <div className="custom-interest-fields"><Select label="Тип интереса" value={customKind} onChange={setCustomKind} options={[{ value: 'language', label: 'Язык' }, { value: 'topic', label: 'Тема' }]} />
        <label>Название<input value={customTitle} maxLength={150} onChange={event => { setCustomTitle(event.target.value); setCustomError(''); }} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addCustom(); } }} placeholder="Например, Zig или базы данных" /></label>
        <Button variant="secondary" type="button" onClick={addCustom} disabled={!customTitle.trim()}><Plus size={16} />Добавить</Button>
      </div>
      {customError && <p role="alert">{customError}</p>}
      <p>Программу можно создать с подключённым ИИ. Практика доступна не для всех тем.</p>
    </section>
  </div>;
}

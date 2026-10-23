import { Check } from 'lucide-react';
import { interfaceLanguage, t, type InterfaceLanguage } from '../i18n/locale';
import { useLearning } from '../state/learning-context';
import { SectionTitle } from './ui';

export function InterfaceLanguageSettings() {
  const { profile, updateSettings } = useLearning();
  const selected = interfaceLanguage(profile.settings.interfaceLanguage);
  const options: { id: InterfaceLanguage; title: string }[] = [{ id: 'ru', title: 'Русский' }, { id: 'en', title: 'English' }];
  return <section className="settings-section interface-language-section">
    <SectionTitle title={t('Язык интерфейса')} />
    <div className="interface-language-options" role="group" aria-label={t('Язык интерфейса')}>
      {options.map(option => <button type="button" key={option.id} className="interface-language-option" aria-pressed={selected === option.id} lang={option.id} onClick={() => updateSettings({ interfaceLanguage: option.id })}>
        <strong>{option.id.toUpperCase()}</strong><span>{option.title}</span>{selected === option.id && <Check size={19} aria-hidden="true" />}
      </button>)}
    </div>
  </section>;
}

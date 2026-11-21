import { interfaceLanguage, t } from '../i18n/locale';
import { useLearning } from '../state/learning-context';

export function LanguageSwitch() {
  const { profile, updateSettings } = useLearning();
  const selected = interfaceLanguage(profile.settings.interfaceLanguage);
  return <div className="language-switch" role="group" aria-label={t('Язык интерфейса')}>
    {(['ru', 'en'] as const).map(language => <button type="button" key={language} lang={language} title={language === 'ru' ? 'Русский' : 'English'} aria-label={language === 'ru' ? 'RU - Русский' : 'EN - English'} aria-pressed={selected === language} onClick={() => updateSettings({ interfaceLanguage: language })}>{language.toUpperCase()}</button>)}
  </div>;
}

import { SegmentedControl } from './SegmentedControl';
import { interfaceLanguage, t } from '../i18n/locale';
import { useLearning } from '../state/learning-context';

export function LanguageSwitch() {
  const { profile, updateSettings } = useLearning();
  const selected = interfaceLanguage(profile.settings.interfaceLanguage);
  return <SegmentedControl className="language-switch" value={selected} label={t('Язык интерфейса')}>
    {(['ru', 'en'] as const).map(language => <button type="button" key={language} lang={language} title={language === 'ru' ? t('Русский') : 'English'} aria-label={language === 'ru' ? 'RU - '+t('Русский') : 'EN - English'} aria-pressed={selected === language} onClick={() => updateSettings({ interfaceLanguage: language })}>{language.toUpperCase()}</button>)}
  </SegmentedControl>;
}

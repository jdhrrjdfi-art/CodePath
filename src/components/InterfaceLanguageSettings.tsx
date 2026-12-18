import { t } from '../i18n/locale';
import { SectionTitle } from './ui';
import { LanguageSwitch } from './LanguageSwitch';

export function InterfaceLanguageSettings() {
  return <section className="settings-section interface-language-section">
    <SectionTitle title={t('Язык интерфейса')} />
    <LanguageSwitch />
  </section>;
}

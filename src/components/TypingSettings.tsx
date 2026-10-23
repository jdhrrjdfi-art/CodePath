import { t } from "../i18n/locale";
import { Check } from 'lucide-react';
import { appearanceSettings } from '../appearance/settings';
import type { MotionSpeed } from '../appearance/motion-presets';
import { typingStyles, type TypingStyle } from '../appearance/typing-presets';
import { useLearning } from '../state/learning-context';
import { Button, SectionTitle } from './ui';
import { Select } from './Select';

export function TypingSettings() {
  const { profile, updateSettings } = useLearning(), value = appearanceSettings(profile.settings.appearance);
  const choose = (typingStyle: TypingStyle) => updateSettings({ appearance: { ...value, typingStyle } });
  return <section className="settings-section" aria-label={t("Появление букв")}>
    <SectionTitle title={t("Появление букв")} />
    <p>{t("Короткая анимация каждого нового символа — в полях и редакторах кода. Скорость появления букв настраивается отдельно.")}</p>
    <div className="typing-style-options" role="group" aria-label={t("Анимация ввода текста")}>
      {Object.entries(typingStyles).map(([id, style]) => <button type="button" className="typing-style-choice" key={id} aria-label={t("Буквы: ") + style.title} aria-pressed={value.typingStyle === id} onClick={() => choose(id as TypingStyle)}>
        <span className="typing-style-letter" aria-hidden="true">Aa</span><span className="typing-style-title"><strong>{style.title}</strong>{value.typingStyle === id && <Check size={16} aria-hidden="true" />}</span><small>{style.description}</small>
      </button>)}
    </div>
    <Button variant="secondary" aria-pressed={value.typingStyle === 'none'} onClick={() => choose('none')}>{t("Без анимации букв")}</Button>
    <label className="appearance-select">{t("Скорость появления букв")}<Select label={t("Скорость появления букв")} disabled={!value.motion || value.typingStyle === 'none'} value={value.typingSpeed} onChange={typingSpeed => updateSettings({ appearance: { ...value, typingSpeed: typingSpeed as MotionSpeed } })} options={[{ value: 'fast', label: t("Быстро") }, { value: 'normal', label: t("Обычно") }, { value: 'slow', label: t("Медленно") }]} /></label>
    <label className="appearance-select">{t("Попробуй прямо здесь")}<input type="text" className="typing-preview" aria-label={t("Попробовать анимацию букв")} placeholder={t("Напиши пару слов…")} autoComplete="off" /></label>
    <p className="settings-small-print">{t("Выбор сохраняется для всего приложения. Каретка и выделение остаются обычными; уже написанный текст не двигается. Общий выключатель и системное уменьшение движения отключают эффект. Во время набора составного слова клавиатурой анимация ждёт завершения ввода.")}</p>
  </section>;
}

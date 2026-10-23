import { appearanceSettings } from '../appearance/settings';
import { typingStyles, type TypingStyle } from '../appearance/typing-presets';
import { useLearning } from '../state/learning-context';
import { Button, SectionTitle } from './ui';

export function TypingSettings() {
  const { profile, updateSettings } = useLearning(), value = appearanceSettings(profile.settings.appearance);
  const choose = (typingStyle: TypingStyle) => updateSettings({ appearance: { ...value, typingStyle } });
  return <section className="settings-section" aria-label="Появление букв">
    <SectionTitle title="Появление букв" />
    <p>Короткая анимация каждого нового символа — в полях и редакторах кода. Скорость следует общей настройке анимаций.</p>
    <div className="typing-style-options" role="group" aria-label="Анимация ввода текста">
      {Object.entries(typingStyles).map(([id, style]) => <button type="button" className="typing-style-choice" key={id} aria-label={'Буквы: ' + style.title} aria-pressed={value.typingStyle === id} onClick={() => choose(id as TypingStyle)}>
        <span className="typing-style-letter" aria-hidden="true">Aa</span><strong>{style.title}</strong><small>{style.description}</small>
      </button>)}
    </div>
    <Button variant="secondary" aria-pressed={value.typingStyle === 'none'} onClick={() => choose('none')}>Без анимации букв</Button>
    <label className="appearance-select">Попробуй прямо здесь<input type="text" className="typing-preview" aria-label="Попробовать анимацию букв" placeholder="Напиши пару слов…" autoComplete="off" /></label>
    <p className="settings-small-print">Выбор сохраняется для всего приложения. Каретка и выделение остаются обычными; уже написанный текст не двигается. Общий выключатель и системное уменьшение движения отключают эффект. Во время набора составного слова клавиатурой анимация ждёт завершения ввода.</p>
  </section>;
}

import { Check, Moon, Sun, Volume2 } from 'lucide-react';
import { useState, type CSSProperties } from 'react';
import { accentPalettes, appearanceSettings, type AccentColor, type SoundPreset } from '../appearance/settings';
import { interfaceFonts, type InterfaceFont, type TypographyPreferences } from '../appearance/typography';
import { configureSound, playSound, prepareSound } from '../audio/interface-sounds';
import type { InterfaceSound } from '../audio/interface-sounds';
import { soundPresets } from '../audio/sound-presets';
import { TypingSettings } from './TypingSettings';
import { useLearning } from '../state/learning-context';
import { Button, SectionTitle } from './ui';
import { Select } from './Select';
import { BackgroundSettings } from './BackgroundSettings';
import { MotionSettings } from './MotionSettings';

export function AppearanceSettings() {
  const { profile, updateSettings } = useLearning(), value = appearanceSettings(profile.settings.appearance);
  const [audioStatus, setAudioStatus] = useState('');
  const [previewKind, setPreviewKind] = useState<InterfaceSound>('tap');
  const update = (patch: Partial<typeof value>) => updateSettings({ appearance: { ...value, ...patch } });
  const typography = (patch: Partial<TypographyPreferences>) => update({ typography: { ...value.typography, ...patch } });
  const sound = (patch: Partial<typeof value.sounds>) => {
    const sounds = { ...value.sounds, ...patch }; configureSound(sounds); update({ sounds });
  };
  async function previewSound() {
    const ready = await prepareSound(value.sounds);
    setAudioStatus(ready && playSound(previewKind, { preview: true }) ? 'Сигнал воспроизведён браузером. Если его не слышно, проверь громкость устройства и вкладки.' : 'Браузер не разрешил звук. Попробуй ещё раз и проверь разрешения вкладки.');
  }
  return <>
    <section className="settings-section"><SectionTitle title="Цвета и тема" />
      <div className="theme-options">{(['dark', 'light'] as const).map(theme => <button key={theme} className={'theme-option ' + (profile.settings.theme === theme ? 'selected' : '')} aria-pressed={profile.settings.theme === theme} onClick={() => updateSettings({ theme })}>
        <span className={'theme-preview preview-' + theme}><i /><span><b /><b /><b /></span></span>
        <span>{theme === 'dark' ? <Moon size={17} /> : <Sun size={17} />} {theme === 'dark' ? 'Тёмная' : 'Светлая'}{profile.settings.theme === theme && <Check size={17} />}</span>
      </button>)}</div>
      <h3>Акцентный цвет</h3><p>Фон, панели, кнопки и редактор следуют палитре в обеих темах. Цвета ошибок и подсветки кода сохраняют свой смысл.</p>
      <div className="accent-options" role="group" aria-label="Акцентный цвет">{(Object.entries(accentPalettes) as [AccentColor, typeof accentPalettes.sage][]).map(([id, palette]) => <button key={id} className="accent-option" aria-pressed={value.accent === id} onClick={() => update({ accent: id })}><span className="accent-swatch" style={{ '--swatch': palette[profile.settings.theme][0] } as CSSProperties} />{palette.title}{value.accent === id && <Check size={16} />}</button>)}</div>
      <Button variant="secondary" onClick={() => { configureSound(appearanceSettings().sounds); updateSettings({ theme: 'dark', appearance: appearanceSettings() }); }}>Стандартное оформление</Button>
      <p className="settings-small-print">Возвращает тему, фон, шрифты интерфейса, звуки и анимации к стандартным. Не меняет код, уроки и настройки редактора.</p>
    </section>
    <BackgroundSettings />
    <section className="settings-section"><SectionTitle title="Шрифты интерфейса" />
      <p>Выбери характер текста и заголовков. Встроенные шрифты работают и с русским, и с английским, без установки на устройство. Шрифт кода меняется отдельно, прямо в редакторе.</p>
      <div className="interface-fonts" role="group" aria-label="Шрифт интерфейса">{(Object.entries(interfaceFonts) as [InterfaceFont, typeof interfaceFonts.system][]).map(([id, font]) => <button className="interface-font-card" key={id} aria-label={'Шрифт: ' + font.title} aria-pressed={value.typography.font === id} onClick={() => typography({ font: id })} style={{ fontFamily: font.stack }}><span>Аа</span><strong>{font.title}</strong>{value.typography.font === id && <Check size={16} />}</button>)}</div>
      <div className="editor-settings-grid">
        <label>Шрифт заголовков<Select label="Шрифт заголовков" value={value.typography.headingFont} onChange={headingFont => typography({ headingFont: headingFont as TypographyPreferences['headingFont'] })} options={[{ value: 'inherit', label: 'Как основной текст' }, ...Object.entries(interfaceFonts).map(([id, font]) => ({ value: id, label: font.title }))]} /></label>
        <label>Насыщенность текста<Select label="Насыщенность текста" value={String(value.typography.bodyWeight)} onChange={bodyWeight => typography({ bodyWeight: Number(bodyWeight) })} options={[400, 450, 500].map(weight => ({ value: String(weight), label: weight === 400 ? 'Обычная' : weight === 450 ? 'Средняя' : 'Выразительная' }))} /></label>
        <label>Насыщенность заголовков<Select label="Насыщенность заголовков" value={String(value.typography.headingWeight)} onChange={headingWeight => typography({ headingWeight: Number(headingWeight) })} options={[500, 600, 650, 700].map(weight => ({ value: String(weight), label: String(weight) }))} /></label>
      </div>
      <div className="typography-sample" aria-label="Пример шрифтов интерфейса"><span className="eyebrow">ПРЕДПРОСМОТР</span><h3>Свой ритм. Свой стиль.</h3><p>Разбирайся в новом, пробуй идеи и возвращайся к своему коду. Всё начинается с практики.</p></div>
    </section>
    <MotionSettings />
    <TypingSettings />
    <section className="settings-section"><SectionTitle title="Звуки интерфейса" />
      <div className="setting-row"><div><h3>Звуки</h3><p>Короткие мягкие отклики без мелодий: касания, щелчки и шорохи. По умолчанию выключены. Не воспроизводятся при открытии приложения или вводе текста.</p></div><button className="toggle" role="switch" aria-label="Звуки интерфейса" aria-checked={value.sounds.enabled} onClick={() => { const sounds = { ...value.sounds, enabled: !value.sounds.enabled }; void prepareSound(sounds); update({ sounds }); setAudioStatus(''); }}><span /></button></div>
      <div className="editor-option-list">
        <label className="editor-option-check"><input type="checkbox" checked={value.sounds.learning !== false} onChange={event => sound({ learning: event.target.checked })} />Успехи в обучении</label>
        <label className="editor-option-check"><input type="checkbox" checked={value.sounds.interactions === true} onChange={event => sound({ interactions: event.target.checked })} />Нажатия и переключения</label>
      </div>
      <p className="settings-small-print">Нажатия озвучивают кнопки, вкладки, ссылки и переключатели, но не каждую букву в редакторе. Быстрые повторы ограничены, чтобы сигналы не накладывались.</p>
      <label className="appearance-select">Звуковой пресет<Select label="Звуковой пресет" value={value.sounds.preset ?? 'soft'} onChange={preset => { sound({ preset: preset as SoundPreset }); setAudioStatus(''); }} options={Object.entries(soundPresets).map(([id, preset]) => ({ value: id, label: preset.title }))} /></label>
      <p className="settings-small-print">{soundPresets[value.sounds.preset ?? 'soft'].description}</p>
      <label className="appearance-select">Что прослушать<Select label="Что прослушать" value={previewKind} onChange={kind => { setPreviewKind(kind as InterfaceSound); setAudioStatus(''); }} options={[{ value: 'preview', label: 'Короткое касание (образец)' }, { value: 'tap', label: 'Нажатие кнопки' }, { value: 'toggle', label: 'Переключатель' }, { value: 'selection', label: 'Выбор предмета' }, { value: 'tab', label: 'Переключение вкладки' }, { value: 'navigation', label: 'Переход на страницу' }, { value: 'expand', label: 'Открытие панели' }, { value: 'run', label: 'Запуск кода' }, { value: 'check', label: 'Проверка решения' }, { value: 'exercise', label: 'Правильный ответ' }, { value: 'error', label: 'Ошибка' }, { value: 'lesson', label: 'Завершение урока' }, { value: 'skill', label: 'Освоенный навык' }]} /></label>
      <div className="sound-volume"><label htmlFor="interface-volume">Громкость звуков · {Math.round(value.sounds.volume * 100)}%</label><input id="interface-volume" type="range" min="0" max="100" step="1" disabled={!value.sounds.enabled} value={Math.round(value.sounds.volume * 100)} onChange={event => sound({ volume: Number(event.target.value) / 100 })} /><Button data-sound-preview variant="secondary" disabled={!value.sounds.enabled || value.sounds.volume === 0} onClick={() => void previewSound()}><Volume2 size={16} />Прослушать</Button></div>
      <p role="status" className="settings-small-print">{audioStatus}</p>
    </section>
  </>;
}

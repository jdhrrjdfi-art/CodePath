import { t } from "../i18n/locale";
import { Check, Moon, Sun, Volume2 } from 'lucide-react';
import { useState, type CSSProperties } from 'react';
import { accentPalettes, appearanceSettings, type AccentColor, type SoundPreset } from '../appearance/settings';
import { headingWeights, interfaceFonts, type InterfaceFont, type TypographyPreferences } from '../appearance/typography';
import { configureSound, playSound, prepareSound } from '../audio/interface-sounds';
import type { InterfaceSound } from '../audio/interface-sounds';
import { soundPresets } from '../audio/sound-presets';
import { soundDuration } from '../audio/sound-design';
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
    setAudioStatus(ready && playSound(previewKind, { preview: true }) ? t("Сигнал воспроизведён браузером. Если его не слышно, проверь громкость устройства и вкладки.") : t("Браузер не разрешил звук. Попробуй ещё раз и проверь разрешения вкладки."));
  }
  return <>
    <section className="settings-section"><SectionTitle title={t("Цвета и тема")} />
      <div className="theme-options">{(['dark', 'light'] as const).map(theme => <button key={theme} className={'theme-option ' + (profile.settings.theme === theme ? 'selected' : '')} aria-pressed={profile.settings.theme === theme} onClick={() => updateSettings({ theme })}>
        <span className={'theme-preview preview-' + theme}><i /><span><b /><b /><b /></span></span>
        <span>{theme === 'dark' ? <Moon size={17} /> : <Sun size={17} />} {theme === 'dark' ? t("Тёмная") : t("Светлая")}{profile.settings.theme === theme && <Check size={17} />}</span>
      </button>)}</div>
      <h3>{t("Акцентный цвет")}</h3><p>{t("Фон, панели, кнопки и редактор следуют палитре в обеих темах. Цвета ошибок и подсветки кода сохраняют свой смысл.")}</p>
      <div className="accent-options" role="group" aria-label={t("Акцентный цвет")}>{(Object.entries(accentPalettes) as [AccentColor, typeof accentPalettes.sage][]).map(([id, palette]) => <button key={id} className="accent-option" aria-pressed={value.accent === id} onClick={() => update({ accent: id })}><span className="accent-swatch" style={{ '--swatch': palette[profile.settings.theme][0] } as CSSProperties} />{palette.title}<Check size={16} aria-hidden="true" /></button>)}</div>
      <Button variant="secondary" onClick={() => { configureSound(appearanceSettings().sounds); updateSettings({ theme: 'dark', appearance: appearanceSettings() }); }}>{t("Стандартное оформление")}</Button>
      <p className="settings-small-print">{t("Возвращает тему, фон, шрифты интерфейса, звуки и анимации к стандартным. Не меняет код, уроки и настройки редактора.")}</p>
    </section>
    <BackgroundSettings />
    <section className="settings-section"><SectionTitle title={t("Шрифты интерфейса")} />
      <p>{t("Выбери характер текста и заголовков. Встроенные шрифты работают и с русским, и с английским, без установки на устройство. Шрифт кода меняется отдельно, прямо в редакторе.")}</p>
      <div className="interface-fonts" role="group" aria-label={t("Шрифт интерфейса")}>{(Object.entries(interfaceFonts) as [InterfaceFont, typeof interfaceFonts.system][]).map(([id, font]) => <button className="interface-font-card" key={id} aria-label={t("Шрифт: ") + font.title} aria-pressed={value.typography.font === id} onClick={() => typography({ font: id })} style={{ fontFamily: font.stack }}><span>{t("Аа")}</span><strong>{font.title}</strong>{value.typography.font === id && <Check size={16} />}</button>)}</div>
      <div className="editor-settings-grid">
        <label>{t("Шрифт заголовков")}<Select label={t("Шрифт заголовков")} value={value.typography.headingFont} onChange={headingFont => typography({ headingFont: headingFont as TypographyPreferences['headingFont'] })} options={[{ value: 'inherit', label: t("Как основной текст") }, ...Object.entries(interfaceFonts).map(([id, font]) => ({ value: id, label: font.title }))]} /></label>
        <label>{t("Насыщенность текста")}<Select label={t("Насыщенность текста")} value={String(value.typography.bodyWeight)} onChange={bodyWeight => typography({ bodyWeight: Number(bodyWeight) })} options={[400, 450, 500].map(weight => ({ value: String(weight), label: weight === 400 ? t("Обычная") : weight === 450 ? t("Средняя") : t("Выразительная") }))} /></label>
        <label>{t("Насыщенность заголовков")}<Select label={t("Насыщенность заголовков")} value={String(value.typography.headingWeight)} onChange={headingWeight => typography({ headingWeight: Number(headingWeight) })} options={(headingWeights.includes(value.typography.headingWeight as typeof headingWeights[number]) ? [...headingWeights] : [...headingWeights, value.typography.headingWeight].sort((a, b) => a - b)).map(weight => ({ value: String(weight), label: String(weight) }))} /></label>
      </div>
      <div className="typography-sample" aria-label={t("Пример шрифтов интерфейса")}><span className="eyebrow">{t("ПРЕДПРОСМОТР")}</span><h3>{t("Свой ритм. Свой стиль.")}</h3><p>{t("Разбирайся в новом, пробуй идеи и возвращайся к своему коду. Всё начинается с практики.")}</p></div>
    </section>
    <MotionSettings />
    <TypingSettings />
    <section className="settings-section"><SectionTitle title={t("Звуки интерфейса")} />
      <div className="setting-row"><div><h3>{t("Звуки")}</h3><p>{t("Короткие отклики действий и более развёрнутые сигналы успеха. У каждого события свой ритм и интонация. По умолчанию выключены; ввод текста и открытие приложения остаются беззвучными.")}</p></div><button className="toggle" role="switch" aria-label={t("Звуки интерфейса")} aria-checked={value.sounds.enabled} onClick={() => { const sounds = { ...value.sounds, enabled: !value.sounds.enabled }; void prepareSound(sounds); update({ sounds }); setAudioStatus(''); }}><span /></button></div>
      <div className="editor-option-list">
        <label className="editor-option-check"><input type="checkbox" checked={value.sounds.learning !== false} onChange={event => sound({ learning: event.target.checked })} />{t("Успехи в обучении")}</label>
        <label className="editor-option-check"><input type="checkbox" checked={value.sounds.interactions === true} onChange={event => sound({ interactions: event.target.checked })} />{t("Нажатия и переключения")}</label>
      </div>
      <p className="settings-small-print">{t("Нажатия озвучивают кнопки, вкладки, ссылки и переключатели, но не каждую букву в редакторе. Быстрые повторы ограничены, чтобы сигналы не накладывались.")}</p>
      <label className="appearance-select">{t("Звуковой пресет")}<Select label={t("Звуковой пресет")} value={value.sounds.preset ?? 'soft'} onChange={preset => { sound({ preset: preset as SoundPreset }); setAudioStatus(''); }} options={Object.entries(soundPresets).map(([id, preset]) => ({ value: id, label: preset.title }))} /></label>
      <p className="settings-small-print">{soundPresets[value.sounds.preset ?? 'soft'].description}</p>
      <label className="appearance-select">{t("Что прослушать")}<Select label={t("Что прослушать")} value={previewKind} onChange={kind => { setPreviewKind(kind as InterfaceSound); setAudioStatus(''); }} options={[{ value: 'preview', label: t("Короткое касание (образец)") }, { value: 'tap', label: t("Нажатие кнопки") }, { value: 'toggle', label: t("Переключатель") }, { value: 'selection', label: t("Выбор предмета") }, { value: 'tab', label: t("Переключение вкладки") }, { value: 'navigation', label: t("Переход на страницу") }, { value: 'expand', label: t("Открытие панели") }, { value: 'run', label: t("Запуск кода") }, { value: 'check', label: t("Проверка решения") }, { value: 'exercise', label: t("Правильный ответ") }, { value: 'error', label: t("Ошибка") }, { value: 'lesson', label: t("Завершение урока") }, { value: 'skill', label: t("Освоенный навык") }]} /></label>
      <p className="settings-small-print">{Object.keys(soundPresets).length}{t(" пресетов · выбранный сценарий: ")}{soundDuration(value.sounds.preset ?? 'soft', previewKind).toFixed(2)}{t(" с. Предпросмотр использует тот же сигнал, что и само действие.")}</p>
      <div className="sound-volume"><label htmlFor="interface-volume">{t("Громкость звуков · ")}{Math.round(value.sounds.volume * 100)}%</label><input id="interface-volume" type="range" min="0" max="100" step="1" disabled={!value.sounds.enabled} value={Math.round(value.sounds.volume * 100)} onChange={event => sound({ volume: Number(event.target.value) / 100 })} /><Button data-sound-preview variant="secondary" disabled={!value.sounds.enabled || value.sounds.volume === 0} onClick={() => void previewSound()}><Volume2 size={16} />{t("Прослушать")}</Button></div>
      <p role="status" className="settings-small-print">{audioStatus}</p>
    </section>
  </>;
}

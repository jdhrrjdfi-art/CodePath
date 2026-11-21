import { t } from "../i18n/locale";
import { Check, Moon, Sun, Volume2 } from 'lucide-react';
import { useState, type CSSProperties } from 'react';
import { accentPalettes, appearanceSettings, type AccentColor, type SoundPreset } from '../appearance/settings';
import { interfaceFonts, type InterfaceFont, type TypographyPreferences } from '../appearance/typography';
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
    setAudioStatus(ready && playSound(previewKind, { preview: true }) ? "" : t("Не удалось воспроизвести звук"));
  }
  return <>
    <section className="settings-section"><SectionTitle title={t("Цвета и тема")} />
      <div className="theme-options">{(['dark', 'light'] as const).map(theme => <button key={theme} className="theme-option" aria-pressed={profile.settings.theme === theme} onClick={() => updateSettings({ theme, appearance: { ...value, holiday: false } })}>
        <span className={'theme-preview preview-' + theme}><i /><span><b /><b /><b /></span></span>
        <span>{theme === 'dark' ? <Moon size={17} /> : <Sun size={17} />} {theme === 'dark' ? t("Тёмная") : t("Светлая")}{profile.settings.theme === theme && <Check size={17} />}</span>
      </button>)}
      </div>
      <div className="setting-row snow-setting-tile"><h3>{t('Падающий снег')}</h3><button className="toggle" role="switch" type="button" aria-label={t('Падающий снег')} aria-checked={value.snow === true} onClick={() => update({ snow: !value.snow })}><span /></button></div>
      <h3>{t("Акцентный цвет")}</h3>
      <div className="accent-options" role="group" aria-label={t("Акцентный цвет")}>{(Object.entries(accentPalettes) as [AccentColor, typeof accentPalettes.sage][]).map(([id, palette]) => <button key={id} className="accent-option" aria-pressed={value.accent === id} onClick={() => update({ accent: id })}><span className="accent-swatch" aria-hidden="true" style={{ '--swatch': palette[profile.settings.theme][0] } as CSSProperties} /><span>{palette.title}</span></button>)}</div>
    </section>
    <BackgroundSettings />
    <section className="settings-section"><SectionTitle title={t("Шрифты интерфейса")} />
      <div className="interface-fonts" role="group" aria-label={t("Шрифт интерфейса")}>{(Object.entries(interfaceFonts) as [InterfaceFont, typeof interfaceFonts.system][]).map(([id, font]) => <button className="interface-font-card" key={id} aria-label={t("Шрифт: ") + font.title} aria-pressed={value.typography.font === id} onClick={() => typography({ font: id })} style={{ fontFamily: font.stack }}><span>{t("Аа")}</span><strong>{font.title}</strong>{value.typography.font === id && <Check size={16} />}</button>)}</div>
      <div className="typography-sample" aria-label={t("Пример шрифтов интерфейса")}><span className="eyebrow">{t("ПРЕДПРОСМОТР")}</span><h3>{t("Свой ритм. Свой стиль.")}</h3><p>{t("Разбирайся в новом, пробуй идеи и возвращайся к своему коду. Всё начинается с практики.")}</p></div>
    </section>
    <MotionSettings />
    <TypingSettings />
    <section className="settings-section"><SectionTitle title={t("Звуки интерфейса")} />
      <div className="setting-row"><div><h3>{t("Звуки")}</h3><p>{t("Короткие звуковые отклики на нажатия и успехи в обучении. Можно выключить в любой момент. Ввод текста остаётся беззвучным.")}</p></div><button className="toggle" role="switch" aria-label={t("Звуки интерфейса")} aria-checked={value.sounds.enabled} onClick={() => { const sounds = { ...value.sounds, enabled: !value.sounds.enabled }; void prepareSound(sounds); update({ sounds }); setAudioStatus(''); }}><span /></button></div>
      <fieldset className="sound-controls" disabled={!value.sounds.enabled}>
      <div className="editor-option-list">
        <label className="editor-option-check"><input type="checkbox" checked={value.sounds.learning !== false} onChange={event => sound({ learning: event.target.checked })} />{t("Успехи в обучении")}</label>
        <label className="editor-option-check"><input type="checkbox" checked={value.sounds.interactions === true} onChange={event => sound({ interactions: event.target.checked })} />{t("Нажатия и переключения")}</label>
      </div>
      <p className="settings-small-print">{t("Нажатия озвучивают кнопки, вкладки, ссылки и переключатели, но не каждую букву в редакторе. Быстрые повторы ограничены, чтобы сигналы не накладывались.")}</p>
      <label className="appearance-select">{t("Звуковой пресет")}<Select disabled={!value.sounds.enabled} label={t("Звуковой пресет")} value={value.sounds.preset ?? 'soft'} onChange={preset => { sound({ preset: preset as SoundPreset }); setAudioStatus(''); }} options={Object.entries(soundPresets).map(([id, preset]) => ({ value: id, label: preset.title }))} /></label>
      <p className="settings-small-print">{soundPresets[value.sounds.preset ?? 'soft'].description}</p>
      <label className="appearance-select">{t("Что прослушать")}<Select disabled={!value.sounds.enabled} label={t("Что прослушать")} value={previewKind} onChange={kind => { setPreviewKind(kind as InterfaceSound); setAudioStatus(''); }} options={[{ value: 'preview', label: t("Короткое касание (образец)") }, { value: 'tap', label: t("Нажатие кнопки") }, { value: 'toggle', label: t("Переключатель") }, { value: 'selection', label: t("Выбор предмета") }, { value: 'tab', label: t("Переключение вкладки") }, { value: 'navigation', label: t("Переход на страницу") }, { value: 'expand', label: t("Открытие панели") }, { value: 'run', label: t("Запуск кода") }, { value: 'check', label: t("Проверка решения") }, { value: 'exercise', label: t("Правильный ответ") }, { value: 'error', label: t("Ошибка") }, { value: 'lesson', label: t("Завершение урока") }, { value: 'skill', label: t("Освоенный навык") }]} /></label>
      <p className="settings-small-print">{Object.keys(soundPresets).length}{t(" пресетов · выбранный сценарий: ")}{soundDuration(value.sounds.preset ?? 'soft', previewKind).toFixed(2)}{t(" с. Предпросмотр использует тот же сигнал, что и само действие.")}</p>
      <div className="sound-volume"><label htmlFor="interface-volume">{t("Громкость звуков · ")}{Math.round(value.sounds.volume * 100)}%</label><input id="interface-volume" type="range" min="0" max="100" step="1" disabled={!value.sounds.enabled} value={Math.round(value.sounds.volume * 100)} onChange={event => sound({ volume: Number(event.target.value) / 100 })} /><Button data-sound-preview variant="secondary" disabled={!value.sounds.enabled || value.sounds.volume === 0} onClick={() => void previewSound()}><Volume2 size={16} />{t("Прослушать")}</Button></div>
      </fieldset>
      <p role="status" className="settings-small-print">{audioStatus}</p>
    </section>
  </>;
}

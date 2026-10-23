import { t } from "../i18n/locale";
import { useEffect, useRef } from 'react';
import { Check } from 'lucide-react';
import { backgroundParticles, backgroundPresets, type BackgroundPreset } from '../appearance/backgrounds';
import { drawBackground } from '../appearance/background-renderer';
import { appearanceSettings, appearanceTokens } from '../appearance/settings';
import { useLearning } from '../state/learning-context';
import { SectionTitle } from './ui';

function BackgroundThumbnail({ preset, accent, theme }: { preset: BackgroundPreset; accent: string; theme: 'light' | 'dark' }) {
  const reference = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = reference.current, context = canvas?.getContext('2d');
    if (canvas && context) drawBackground(context, canvas.width, canvas.height, 2.4, { preset, accent, theme, motion: false, level: 'rich' }, backgroundParticles(32));
  }, [preset, accent, theme]);
  return <canvas ref={reference} width={360} height={180} aria-hidden="true" className="background-thumbnail" />;
}

export function BackgroundSettings() {
  const { profile, updateSettings } = useLearning(), value = appearanceSettings(profile.settings.appearance);
  const accent = appearanceTokens(profile.settings.theme, value.accent)['--accent'];
  return <section className="settings-section background-settings"><SectionTitle title={t("Фон пространства")} />
    <p>{t("Выбери атмосферу для всего CodePath — от первого экрана до редактора. Фон сразу меняется во всех разделах и сохраняется на этом устройстве.")}</p>
    <div className="background-options" role="group" aria-label={t("Фон приложения")}>{(Object.entries(backgroundPresets) as [BackgroundPreset, typeof backgroundPresets[BackgroundPreset]][]).map(([id, preset]) => <button key={id} type="button" className="background-option" aria-label={t("Фон: ") + preset.title} aria-pressed={value.background === id} onClick={() => updateSettings({ appearance: { ...value, background: id } })}>
      <span className="background-thumbnail-wrap"><BackgroundThumbnail preset={id} accent={accent} theme={profile.settings.theme} />{id === 'none' && <span className="background-clean-mark" aria-hidden="true" />}</span>
      <span className="background-option-title"><strong>{preset.title}</strong>{value.background === id && <Check size={18} aria-hidden="true" />}</span>
      <span className="background-option-description">{preset.description}</span>
    </button>)}</div>
    <p className="settings-small-print">{t("Движение зависит от настройки «Анимации». В минимальном режиме и при системном уменьшении движения фон неподвижен. Для полного отключения декора выбери «Чистый».")}</p>
  </section>;
}

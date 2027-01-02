import { t } from "../i18n/locale";
import { useEffect, useRef, useState } from 'react';
import { backgroundParticles, backgroundPresets, type BackgroundPreset } from '../appearance/backgrounds';
import { drawBackground } from '../appearance/background-renderer';
import { appearanceSettings, appearanceTokens } from '../appearance/settings';
import { useLearning } from '../state/learning-context';
import { SectionTitle } from './ui';

function BackgroundThumbnail({ preset, accent, theme }: { preset: BackgroundPreset; accent: string; theme: 'light' | 'dark' }) {
  const reference = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = reference.current;
    if (!canvas) return;
    const draw = () => {
      const context = canvas.getContext('2d');
      if (context) drawBackground(context, canvas.width, canvas.height, 2.4,
        { preset, accent, theme, motion: false, level: 'rich' }, backgroundParticles(32));
    };
    if (!('IntersectionObserver' in window)) return draw();
    // Repaint only nearby thumbnails. Discard stale work on quick theme changes.
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      draw();
    }, { rootMargin: '100px' });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [preset, accent, theme]);
  return <canvas ref={reference} width={360} height={180} aria-hidden="true" className="background-thumbnail" />;
}

export function BackgroundSettings() {
  const { profile, updateSettings } = useLearning(), value = appearanceSettings(profile.settings.appearance);
  const [, refreshSystemTheme] = useState(0);
  useEffect(() => { if (profile.settings.theme !== 'system') return; const media = matchMedia('(prefers-color-scheme: dark)'); const refresh = () => refreshSystemTheme(value => value + 1); media.addEventListener('change', refresh); return () => media.removeEventListener('change', refresh); }, [profile.settings.theme]);
  const effectiveTheme = profile.settings.theme === 'system' ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : profile.settings.theme;
  const accent = appearanceTokens(effectiveTheme, value.accent, false, value.customAccent)['--accent'];
  return <section id="settings-custom-background" className="settings-section open-options background-settings"><SectionTitle title={t("Фон пространства")} />
    <div className="background-options" role="group" aria-label={t("Фон приложения")}>{(Object.entries(backgroundPresets) as [BackgroundPreset, typeof backgroundPresets[BackgroundPreset]][]).map(([id, preset]) => <button key={id} type="button" className="background-option" aria-pressed={value.background === id} onClick={() => updateSettings({ appearance: { ...value, background: id }, exploredFeatures:id==='none'?profile.settings.exploredFeatures:[...new Set([...(profile.settings.exploredFeatures??[]),'custom-background'])] })}>
      <span className="background-thumbnail-wrap"><BackgroundThumbnail preset={id} accent={accent} theme={effectiveTheme} />{id === 'none' && <span className="background-clean-mark" aria-hidden="true" />}</span>
      <span className="background-option-title"><strong>{preset.title}</strong></span>
      <span className="background-option-description">{preset.description}</span>
    </button>)}</div>
  </section>;
}

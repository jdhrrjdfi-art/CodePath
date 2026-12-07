import {createPortal} from 'react-dom';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { appearanceSettings, appearanceTokens, resolvedTheme } from '../appearance/settings';
import { startBackground, type BackgroundOptions } from '../appearance/background-renderer';
import { useLearning } from '../state/learning-context';

export function ApplicationBackground() {
  const { profile, ready } = useLearning();
  const [, refreshSystemTheme] = useState(0);
  useEffect(() => { if (profile.settings.theme !== 'system') return; const media = matchMedia('(prefers-color-scheme: dark)'); const refresh = () => refreshSystemTheme(value => value + 1); media.addEventListener('change', refresh); return () => media.removeEventListener('change', refresh); }, [profile.settings.theme]);
  const value = appearanceSettings(profile.settings.appearance), canvas = useRef<HTMLCanvasElement>(null);
    const theme = resolvedTheme(profile.settings.theme), accent = appearanceTokens(theme, value.accent, false, value.customAccent)['--accent'];
  const options=useRef<BackgroundOptions>({preset:value.background,accent,theme,motion:value.motion,level:value.motionLevel});
  Object.assign(options.current,{preset:value.background,accent,theme,motion:value.motion,level:value.motionLevel});
  useEffect(() => {
    if (ready && canvas.current) return startBackground(canvas.current, options.current);
  }, [ready]);
  if (!ready) return null;
  return <div className="app-backdrop" data-background={value.background} aria-hidden="true">
    <canvas ref={canvas} className="app-backdrop-canvas" />
    {value.snow && createPortal(<div className="winter-snow" aria-hidden="true">{Array.from({ length: 22 }, (_, index) => (
      <i key={index} style={{
        '--flake-x': ((index * 43 + 7) % 100) + '%',
        '--flake-size': (2 + index % 4) + 'px',
        '--flake-time': (11 + index % 11) + 's',
        '--flake-delay': -((index * 7) % 21) + 's',
      } as CSSProperties} />
    ))}</div>,document.body)}
  </div>;
}

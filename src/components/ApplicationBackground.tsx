import { useEffect, useRef, type CSSProperties } from 'react';
import { appearanceSettings, appearanceTokens } from '../appearance/settings';
import { startBackground } from '../appearance/background-renderer';
import { useLearning } from '../state/learning-context';

export function ApplicationBackground() {
  const { profile, ready } = useLearning();
  const value = appearanceSettings(profile.settings.appearance), canvas = useRef<HTMLCanvasElement>(null);
  const theme = profile.settings.theme, accent = appearanceTokens(theme, value.accent)['--accent'];
  useEffect(() => {
    if (ready && canvas.current) return startBackground(canvas.current, { preset: value.background, accent, theme, motion: value.motion, level: value.motionLevel });
  }, [ready, value.background, value.motion, value.motionLevel, theme, accent]);
  if (!ready) return null;
  return <div className="app-backdrop" data-background={value.background} aria-hidden="true">
    <canvas ref={canvas} className="app-backdrop-canvas" />
    {value.snow && <div className="winter-snow">{Array.from({ length: 22 }, (_, index) => (
      <i key={index} style={{
        '--flake-x': ((index * 43 + 7) % 100) + '%',
        '--flake-size': (2 + index % 4) + 'px',
        '--flake-time': (11 + index % 11) + 's',
        '--flake-delay': -((index * 7) % 21) + 's',
      } as CSSProperties} />
    ))}</div>}
  </div>;
}

import { useEffect, useRef } from 'react';
import { appearanceSettings, appearanceTokens } from '../appearance/settings';
import { startBackground } from '../appearance/background-renderer';
import { useLearning } from '../state/learning-context';

export function ApplicationBackground() {
  const { profile } = useLearning();
  const value = appearanceSettings(profile.settings.appearance), canvas = useRef<HTMLCanvasElement>(null);
  const theme = profile.settings.theme, accent = appearanceTokens(theme, value.accent)['--accent'];
  useEffect(() => {
    if (canvas.current) return startBackground(canvas.current, { preset: value.background, accent, theme, motion: value.motion, level: value.motionLevel });
  }, [value.background, value.motion, value.motionLevel, theme, accent]);
  return <div className="app-backdrop" data-background={value.background} aria-hidden="true"><canvas ref={canvas} className="app-backdrop-canvas" /></div>;
}

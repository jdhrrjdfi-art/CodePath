import { Snowflake } from 'lucide-react';
import { memo, useEffect, useRef, useState, type CSSProperties } from 'react';
import { appearanceColorDuration, appearanceSettings, appearanceTokens, resolvedTheme } from '../appearance/settings';
import { startBackground, type BackgroundOptions } from '../appearance/background-renderer';
import { useLearning } from '../state/learning-context';
import { GlassOptics } from './GlassLens';

// A single layer spans the opening shot and welcome so flakes keep their paths.
const EntrySnow = memo(function EntrySnow() {
  return <div className="winter-snow entry-snow" aria-hidden="true">
    {Array.from({ length: 64 }, (_, index) => {
      const crystal = index % 9 === 0;
      const depth = index % 5;
      const beats = 64 - depth * 8 + (index * 13) % 15;
      return <i key={index} style={{
        '--flake-x': ((index * 37 + 3) % 101) + '%',
        '--flake-size': (crystal ? 10 + depth * 2 : 1.5 + depth * .8) + 'px',
        '--flake-time': 'calc(var(--stage-beat) * ' + beats + ')',
        '--flake-delay': 'calc(var(--stage-beat) * -' + ((index * 29 + 11) % beats) + ')',
        '--drift': ((index * 31) % 124 - 62) + 'px',
        opacity: crystal ? .62 : .34 + depth * .115,
      } as CSSProperties}>
        {crystal && <Snowflake size="100%" strokeWidth={1.5}/>}
      </i>;
    })}
  </div>;
});

export function ApplicationBackground() {
  const { profile, ready } = useLearning();
  const [, refreshSystemTheme] = useState(0);
  useEffect(() => { if (profile.settings.theme !== 'system') return; const media = matchMedia('(prefers-color-scheme: dark)'); const refresh = () => refreshSystemTheme(value => value + 1); media.addEventListener('change', refresh); return () => media.removeEventListener('change', refresh); }, [profile.settings.theme]);
  const value = appearanceSettings(profile.settings.appearance), canvas = useRef<HTMLCanvasElement>(null);
    const theme = resolvedTheme(profile.settings.theme), accent = appearanceTokens(theme, value.accent, false, value.customAccent)['--accent-original'];
  const transitionDuration=appearanceColorDuration(value,matchMedia('(prefers-reduced-motion: reduce)').matches);
  const options=useRef<BackgroundOptions>({preset:value.background,accent,theme,motion:value.motion,level:value.motionLevel,transitionDuration});
  Object.assign(options.current,{preset:value.background,accent,theme,motion:value.motion,level:value.motionLevel,transitionDuration});
  useEffect(() => {
    if (ready && canvas.current) return startBackground(canvas.current, options.current);
  }, [ready]);
  if (!ready) return null;
  return <>
    <GlassOptics />
    <div className="app-backdrop" data-background={value.background} aria-hidden="true">
      <canvas ref={canvas} className="app-backdrop-canvas" />
      {value.snow && <div className="winter-snow" aria-hidden="true">{Array.from({ length: 72 }, (_, index) => (
        <i key={index} style={{
          '--flake-x': ((index * 43 + 7) % 100) + '%',
          '--flake-size': (index % 7 === 0 ? 8 + index % 5 : 2.6 + index % 4) + 'px',
          '--flake-time': (4.9 + index * 7 % 13 * .39) + 's',
          '--flake-delay': -((index * 3.7) % 18) + 's',
          '--sway': ((index % 2 ? 1 : -1) * (9 + index * 11 % 24)) + 'px',
          opacity: .36 + (index % 6) * .095,
        } as CSSProperties}>{index % 7 === 0 && <Snowflake size="100%" strokeWidth={1.5}/>}</i>
      ))}</div>}
    </div>
    {profile.settings.appearance?.snow !== false && <EntrySnow />}
  </>;
}

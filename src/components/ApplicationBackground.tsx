import { Snowflake } from 'lucide-react';
import { memo, useEffect, useRef, useState, type CSSProperties } from 'react';
import { appearanceColorDuration, appearanceSettings, appearanceTokens, resolvedTheme } from '../appearance/settings';
import { startBackground, type BackgroundOptions } from '../appearance/background-renderer';
import { useLearning } from '../state/learning-context';

// Shared profiles keep a narrow lens on wide controls and a deeper one on cards.
// The maps contain only geometry. The browser samples the live backdrop itself.
function glassProfile(id: string, width: number, height: number, radius: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const offsets = ctx.createImageData(width, height);
  const depth = Math.min(radius, height * .24);
  const scale = 2 * depth / height;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const u = x + .5 - width / 2, v = y + .5 - height / 2;
    const dx = Math.max(0, Math.abs(u) - (width / 2 - radius));
    const dy = Math.max(0, Math.abs(v) - (height / 2 - radius));
    const distance = Math.hypot(dx, dy);
    const nx = Math.sign(u) * dx / (distance || 1), ny = Math.sign(v) * dy / (distance || 1);
    // Circular bevel, with refraction from air into glass (n ≈ 1.5).
    const t = Math.max(0, Math.min(1, 1 - (radius - distance) / depth));
    const slope = t * t * (2 - t);
    const angle = Math.asin(slope) - Math.asin(slope / 1.5);
    const bend = Math.tanh(2.65 * Math.tan(angle));
    const i = 4 * (y * width + x);
    offsets.data[i] = 128 - nx * bend * 127 * height / width;
    offsets.data[i + 1] = 128 - ny * bend * 127;
    offsets.data[i + 3] = 255;
  }
  ctx.putImageData(offsets, 0, 0);
  return <filter key={id} id={id} primitiveUnits="objectBoundingBox" x="0%" y="0%" width="100%" height="100%" colorInterpolationFilters="sRGB">
    <feImage href={canvas.toDataURL()} width="1" height="1" preserveAspectRatio="none" result="rim" />
    <feDisplacementMap in="SourceGraphic" in2="rim" scale={scale} xChannelSelector="R" yChannelSelector="G" />
  </filter>;
}

const GlassOptics = memo(function GlassOptics() {
  const [profiles] = useState(() => typeof SVGFEDisplacementMapElement !== 'undefined' &&
    CSS.supports('backdrop-filter', 'url(#cp-glass-rim)') && [
      glassProfile('cp-glass-rim', 320, 200, 18),
      glassProfile('cp-glass-wide', 320, 112, 18),
      glassProfile('cp-glass-bar', 270, 46, 16),
    ]);
  if (!profiles) return null;
  return <svg width="0" height="0" style={{position:'absolute'}} aria-hidden="true" focusable="false">
    <defs>{profiles}</defs>
  </svg>;
});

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
      {value.snow && <div className="winter-snow" aria-hidden="true">{Array.from({ length: 22 }, (_, index) => (
        <i key={index} style={{
          '--flake-x': ((index * 43 + 7) % 100) + '%',
          '--flake-size': (2 + index % 4) + 'px',
          '--flake-time': (11 + index % 11) + 's',
          '--flake-delay': -((index * 7) % 21) + 's',
        } as CSSProperties} />
      ))}</div>}
    </div>
    {profile.settings.appearance?.snow !== false && <EntrySnow />}
  </>;
}

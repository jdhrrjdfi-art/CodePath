export type MotionStyle = 'smooth' | 'spring' | 'airy';
export type MotionSpeed = 'slow' | 'normal' | 'fast';
export type MotionEvent = 'page' | 'reveal' | 'run' | 'result' | 'success' | 'lesson' | 'select' | 'item' | 'menu' | 'progress';
export const motionStyles = {
  smooth: { title: 'Плавный', description: 'Мягкое скольжение и спокойные переходы.', easing: 'cubic-bezier(.2,.8,.2,1)' },
  spring: { title: 'Пружинный', description: 'Упругие карточки и выразительный отклик.', easing: 'cubic-bezier(.22,1,.36,1)' },
  airy: { title: 'Воздушный', description: 'Мягкое приближение и лёгкое парение.', easing: 'cubic-bezier(.16,1,.3,1)' },
};
export const motionStyle = (value: unknown): MotionStyle => value === 'spring' || value === 'airy' ? value : 'smooth';
export const motionSpeed = (value: unknown): MotionSpeed => value === 'slow' || value === 'fast' ? value : 'normal';
export function motionTiming(level: string | undefined, style: unknown, speed: unknown, celebration = false) {
  const minimal = level === 'minimal', rich = level === 'rich', preset = motionStyle(style);
  const multiplier = motionSpeed(speed) === 'slow' ? 1.4 : motionSpeed(speed) === 'fast' ? .7 : 1;
  return { duration: Math.round((minimal ? 110 : rich ? celebration ? 400 : 360 : 240) * multiplier),
    easing: minimal ? 'ease-out' : motionStyles[preset].easing, preset, minimal, rich };
}
export function motionPlan(event: MotionEvent, level: string | undefined, style: unknown, speed: unknown, editor = false) {
  const timing = motionTiming(level, style, speed, event === 'success' || event === 'lesson');
  const { minimal, rich, preset } = timing;
  const distance = rich ? 14 : 7, scale = rich ? .965 : .985;
  let frames: Keyframe[];
  if (editor || minimal) frames = [{ opacity: 1, boxShadow: 'inset 0 0 0 1px var(--accent-soft)' }, { opacity: 1, boxShadow: 'inset 0 0 0 0 transparent' }];
  else if (event === 'progress') frames = [{ transform: 'scaleX(0)', transformOrigin: 'left' }, { transform: 'scaleX(1)', transformOrigin: 'left' }];
  else if (event === 'select') frames = preset === 'spring'
    ? [{ transform: 'scale(.96)' }, { transform: `scale(${rich ? 1.035 : 1.015})`, offset: .62 }, { transform: 'none' }]
    : preset === 'airy' ? [{ opacity: 1, transform: 'scale(.96)' }, { opacity: 1, transform: 'none' }]
    : [{ transform: 'scale(.985)' }, { transform: 'none' }];
  else if (event === 'success' || event === 'lesson') frames = [
    { opacity: 1, transform: preset === 'airy' ? `translateY(${distance}px) scale(${scale})` : 'scale(.97)', boxShadow: 'inset 0 0 0 1px var(--accent-soft)' },
    { opacity: 1, transform: preset === 'spring' ? `scale(${rich ? 1.025 : 1.01})` : 'scale(1)', boxShadow: 'inset 0 0 0 2px var(--accent)', offset: .65 },
    { opacity: 1, transform: 'none', boxShadow: 'inset 0 0 0 0 transparent' },
  ];
  else frames = preset === 'spring' ? [
    { opacity: 1, transform: `translateY(${distance}px) scale(.985)` },
    { opacity: 1, transform: `translateY(${rich ? -3 : -1}px) scale(1)`, offset: .68 }, { opacity: 1, transform: 'none' },
  ] : preset === 'airy' ? [{ opacity: 1, transform: `translateY(${distance * .6}px) scale(${scale})` }, { opacity: 1, transform: 'none' }]
    : [{ opacity: 1, transform: `translateY(${event === 'menu' ? -distance : distance}px)` }, { opacity: 1, transform: 'none' }];
  return { frames, options: { duration: timing.duration, easing: timing.easing } satisfies KeyframeAnimationOptions };
}

import { t } from "../i18n/locale";
export type MotionStyle = 'smooth' | 'spring' | 'airy';
export type MotionSpeed = 'slow' | 'normal' | 'fast';
export type MotionEvent = 'page' | 'reveal' | 'run' | 'result' | 'success' | 'lesson' | 'select' | 'press' | 'release' | 'item' | 'menu' | 'chart-bar' | 'progress' | 'onboarding-forward' | 'onboarding-back';
export const motionStyles = {
  smooth: { get title() { return t("Плавный"); }, get description() { return t("Мягкое скольжение и спокойные переходы."); }, easing: 'cubic-bezier(.2,.8,.2,1)' },
  spring: { get title() { return t("Пружинный"); }, get description() { return t("Упругие карточки и выразительный отклик."); }, easing: 'cubic-bezier(.22,1,.36,1)' },
  airy: { get title() { return t("Воздушный"); }, get description() { return t("Мягкое приближение и лёгкое парение."); }, easing: 'cubic-bezier(.16,1,.3,1)' },
};
export const motionStyle = (value: unknown): MotionStyle => value === 'spring' || value === 'airy' ? value : 'smooth';
export const motionSpeed = (value: unknown): MotionSpeed => value === 'slow' || value === 'fast' ? value : 'normal';
export const motionSpeedMultiplier = (value: unknown): number => motionSpeed(value) === 'slow' ? 1.6 : motionSpeed(value) === 'fast' ? .7 : 1;
export function motionTiming(level: string | undefined, style: unknown, speed: unknown, celebration = false) {
  const minimal = level === 'minimal', rich = level === 'rich', preset = motionStyle(style);
  const multiplier = motionSpeedMultiplier(speed);
  return { duration: Math.round((minimal ? 100 : rich ? celebration ? 260 : 250 : 220) * multiplier),
    easing: minimal ? 'ease-out' : motionStyles[preset].easing, preset, minimal, rich };
}
export function motionPlan(event: MotionEvent, level: string | undefined, style: unknown, speed: unknown, editor = false, tile = false) {
  const timing = motionTiming(level, style, speed, event === 'success' || event === 'lesson');
  const { minimal, rich, preset } = timing;
  const pace = minimal || editor ? 1 : preset === 'airy' ? 1.08 : preset === 'spring' ? 1.04 : 1;
  const duration = Math.round(pace * (event === 'press' ? 110 : event === 'release' ? 460 : event === 'page' && !minimal ? (rich ? 460 : 360) : event === 'chart-bar' && !minimal ? 680 : event === 'item' && !minimal ? Math.round(timing.duration / motionSpeedMultiplier(speed) * 1.85) : timing.duration / motionSpeedMultiplier(speed)) * motionSpeedMultiplier(speed));
  const distance = rich ? 9 : 4, scale = rich ? .99 : .995;
  let frames: Keyframe[];
  if (editor || minimal) frames = [{ opacity: 1, outlineStyle: 'solid', outlineWidth: '1px', outlineOffset: '-1px', outlineColor: 'var(--accent-soft)' }, { opacity: 1, outlineStyle: 'solid', outlineWidth: '1px', outlineOffset: '-1px', outlineColor: 'transparent' }];
  // Route containers never scale the entire reading surface horizontally.
  else if (event === 'press') frames = [{ scale: '1' }, { scale: rich ? '.955' : '.98' }];
  else if (event === 'release') frames = [
    { scale: rich ? '.955' : '.98' },
    { scale: preset === 'spring' ? '1.035' : preset === 'airy' ? '1.018' : '1.012', offset: .48 },
    { scale: '.998', offset: .76 }, { scale: '1' },
  ];
  else if (event === 'page') frames = preset === 'spring'
    ? [{ transform: 'translate3d(0, 8px, 0)' }, { transform: 'translate3d(0, -3px, 0)', offset: .72 }, { transform: 'none' }]
    : [{ transform: preset === 'airy' ? 'translate3d(0, 17px, 0)' : 'translate3d(14px, 0, 0)' }, { transform: 'translate3d(0, 1px, 0)', offset: .65 }, { transform: 'none' }];
  // Stagger tile entry without fading readable text.
  else if (event === 'item' && tile) frames = preset === 'spring'
    ? [{ transform: 'translateY(26px) scale(.86)' }, { transform: 'translateY(-5px) scale(1.04)', offset: .68 }, { transform: 'none' }]
    : [{ transform: preset === 'airy' ? 'translateY(18px) scale(.97)' : 'translateX(-22px)' }, { transform: 'none' }];
  else if (event === 'item') frames = [
    { transform: `translate3d(0, ${preset === 'airy' ? distance : rich ? 8 : 5}px, 0)` },
    { transform: preset === 'spring' ? 'translate3d(0, -3px, 0)' : 'translate3d(0, 1px, 0)', offset: .76 },
    { transform: 'none' },
  ];
  else if (event === 'chart-bar') frames = [
    { transform: 'scaleY(0)', transformOrigin: 'bottom' },
    { transform: 'scaleY(1)', transformOrigin: 'bottom' },
  ];
  else if (event === 'progress') frames = [{ transform: 'scaleX(0)', transformOrigin: 'left' }, { transform: 'scaleX(1)', transformOrigin: 'left' }];
  else if (event === 'onboarding-forward' || event === 'onboarding-back') {
    const direction = event === 'onboarding-forward' ? 1 : -1;
    frames = preset === 'spring'
      ? [{ opacity: 1, transform: `translate3d(${direction * (rich ? 20 : 12)}px, 0, 0)` }, { opacity: 1, transform: `translate3d(${direction * -2}px, 0, 0)`, offset: .76 }, { opacity: 1, transform: 'none' }]
      : preset === 'airy'
        ? [{ opacity: 1, transform: `translate3d(${direction * (rich ? 18 : 11)}px, 5px, 0)` }, { opacity: 1, transform: 'none' }]
        : [{ opacity: 1, transform: `translate3d(${direction * (rich ? 18 : 11)}px, 0, 0)` }, { opacity: 1, transform: `translate3d(${direction * -1}px, 0, 0)`, offset: .78 }, { opacity: 1, transform: 'none' }];
  }
  else if (event === 'select') frames = preset === 'spring'
    ? [{ transform: 'scale(.985)' }, { transform: `scale(${rich ? 1.012 : 1.006})`, offset: .62 }, { transform: 'none' }]
    : preset === 'airy' ? [{ opacity: 1, transform: 'scale(.99)' }, { opacity: 1, transform: 'none' }]
    : [{ transform: 'scale(.985)' }, { transform: 'none' }];
  else if (event === 'success' || event === 'lesson') frames = [
    { opacity: 1, transform: preset === 'airy' ? `translateY(${distance}px) scale(${scale})` : 'scale(.99)' },
    { opacity: 1, transform: preset === 'spring' ? `scale(${rich ? 1.012 : 1.006})` : 'scale(1)', offset: .65 },
    { opacity: 1, transform: 'none' },
  ];
  else frames = preset === 'spring' ? [
    { opacity: 1, transform: `translateY(${distance}px) scale(.995)` },
    { opacity: 1, transform: `translateY(${rich ? -1 : 0}px) scale(1)`, offset: .68 }, { opacity: 1, transform: 'none' },
  ] : preset === 'airy' ? [{ opacity: 1, transform: `translateY(${distance * .6}px) scale(${scale})` }, { opacity: 1, transform: 'none' }]
    : [{ opacity: 1, transform: `translateY(${event === 'menu' ? -distance : distance}px)` }, { opacity: 1, transform: 'none' }];
  return { frames, options: { duration, easing: timing.easing } satisfies KeyframeAnimationOptions };
}

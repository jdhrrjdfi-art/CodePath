import { t } from "../i18n/locale";
import { motionSpeedMultiplier } from './motion-presets';

export const typingStyles = {
  blur: { get title() { return t("Размытие"); }, get description() { return t("Буква возникает из мягкого расфокуса."); } },
  fade: { get title() { return t("Проявление"); }, get description() { return t("Чистое и быстрое появление из прозрачности."); } },
  rise: { get title() { return t("Лёгкий взлёт"); }, get description() { return t("Буква поднимается и мягко встаёт на место."); } },
  glow: { get title() { return t("Световой след"); }, get description() { return t("Короткое сияние собирается в чёткий символ."); } },
};
export type TypingStyle = keyof typeof typingStyles | 'none';
export function typingStyle(value: unknown): TypingStyle {
  return value === 'fade' || value === 'rise' || value === 'glow' || value === 'none' ? value : 'blur';
}
export function typingPlan(style: TypingStyle, speed?: string, minimal = false) {
  const duration = minimal ? Math.round(100 * motionSpeedMultiplier(speed)) : speed === 'slow' ? 600 : speed === 'fast' ? 147 : 300;
  const clear = { opacity: 1, filter: 'blur(0px)', transform: 'translateY(0px) scale(1)', textShadow: '0 0 0 transparent' };
  const first: Keyframe = minimal || style === 'fade' ? { ...clear, opacity: 0 }
    : style === 'rise' ? { ...clear, opacity: .1, transform: 'translateY(12px) scale(.85)' }
    : style === 'glow' ? { ...clear, opacity: .65, filter: 'blur(2px)', textShadow: '0 0 20px var(--accent), 0 0 10px var(--accent), 0 0 3px currentColor' }
    : { ...clear, opacity: .15, filter: 'blur(10px)', transform: 'scale(1.3)' };
  const middle: Keyframe = style === 'rise' ? { ...clear, offset: .72, transform: 'translateY(-2px) scale(1.04)' }
    : style === 'glow' ? { ...clear, offset: .45, textShadow: '0 0 14px var(--accent), 0 0 6px var(--accent)' }
    : style === 'fade' ? { ...clear, offset: .35, opacity: .15 }
    : { ...clear, offset: .45, opacity: .8, filter: 'blur(4px)', transform: 'scale(1.08)' };
  return { frames: minimal ? [first, clear] : [first, middle, clear], options: { duration, easing: 'ease-in-out', fill: 'both' as FillMode } };
}
// UTF-16 offsets match native selections and Monaco; a grapheme stays intact.
export function insertedText(previous: string, next: string) {
  let start = 0, end = previous.length, nextEnd = next.length;
  while (start < end && start < nextEnd && previous[start] === next[start]) start++;
  while (end > start && nextEnd > start && previous[end - 1] === next[nextEnd - 1]) { end--; nextEnd--; }
  // Expand at surrogate/combining boundaries before segmenting.
  if (start && /[\uDC00-\uDFFF\u0300-\u036F]/u.test(next[start] ?? '')) start--;
  return { start, text: next.slice(start, nextEnd) };
}
export function typingGlyphs(text: string) {
  if (text.length > 128) return [];
  const segments = [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)];
  if (segments.length > 32) return [];
  return segments.filter(segment => !/^\s+$/u.test(segment.segment)).map(segment => ({ text: segment.segment, offset: segment.index }));
}

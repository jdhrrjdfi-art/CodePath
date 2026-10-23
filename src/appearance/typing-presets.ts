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
  const duration = Math.round((minimal ? 100 : 210) * motionSpeedMultiplier(speed));
  const clear = { opacity: 1, filter: 'blur(0px)', transform: 'translateY(0px) scale(1)', textShadow: '0 0 0 transparent' };
  const first: Keyframe = minimal || style === 'fade' ? { ...clear, opacity: 0 }
    : style === 'rise' ? { ...clear, opacity: 0, transform: 'translateY(5px) scale(.94)' }
    : style === 'glow' ? { ...clear, opacity: .08, textShadow: '0 0 12px currentColor, 0 0 6px var(--accent)' }
    : { ...clear, opacity: 0, filter: 'blur(7px)', transform: 'scale(1.2)' };
  return { frames: [first, clear], options: { duration, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'both' as FillMode } };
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

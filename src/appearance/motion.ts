import { useLayoutEffect, type RefObject } from 'react';

export type MotionEvent = 'page' | 'reveal' | 'run' | 'result' | 'success' | 'lesson' | 'select';
const active = new Set<Animation>();
export function stopSurfaceMotion(element?: Element) {
  for (const animation of active) {
    if (!element || (animation.effect as KeyframeEffect | null)?.target === element) { animation.cancel(); active.delete(animation); }
  }
}
export function surfaceMotion(element: Element | null, event: MotionEvent) {
  const root = document.documentElement, level = root.dataset.motionLevel;
  if (!element || !element.isConnected || root.dataset.motion !== 'on' || document.hidden ||
    matchMedia('(prefers-reduced-motion: reduce)').matches || typeof element.animate !== 'function') return () => {};
  const minimal = level === 'minimal', rich = level === 'rich';
  const editorHost = element.matches('main[data-page="learn"], main[data-page="playground"], .learning-page') || Boolean(element.querySelector('iframe, .monaco-editor'));
  const success = event === 'success' || event === 'lesson';
  const duration = minimal ? 110 : rich ? success ? 400 : 360 : 240;
  const frames: Keyframe[] = minimal || editorHost || event === 'select' ? [{ boxShadow: 'inset 0 0 0 3px var(--accent)' }, { boxShadow: 'inset 0 0 0 0 transparent' }]
    : success ? [
      { transform: 'scale(.97)', boxShadow: 'inset 0 0 0 1px var(--accent-soft)' },
      { opacity: 1, transform: rich ? 'scale(1.012)' : 'scale(1)', boxShadow: 'inset 0 0 0 2px var(--accent)' , offset: .55 },
      { opacity: 1, transform: 'none', boxShadow: 'inset 0 0 0 0 transparent' },
    ] : rich ? [
      { transform: 'translateY(10px) scale(.995)' },
      { opacity: 1, transform: 'translateY(-2px) scale(1)', offset: .7 },
      { opacity: 1, transform: 'none' },
    ] : [{ transform: 'translateY(6px)' }, { transform: 'none' }];
  while (active.size >= 24) { const oldest = active.values().next().value; oldest?.cancel(); if (oldest) active.delete(oldest); }
  const animation = element.animate(frames, { duration, easing: minimal ? 'ease-out' : 'cubic-bezier(.2,.8,.2,1)' });
  animation.id = 'codepath-' + event; active.add(animation);
  const finished = () => active.delete(animation);
  void animation.finished.then(finished, finished);
  return () => { animation.cancel(); active.delete(animation); };
}
export function useSurfaceMotion(reference: RefObject<HTMLElement | null>, trigger: unknown, event: MotionEvent = 'reveal', enabled = true) {
  useLayoutEffect(() => enabled ? surfaceMotion(reference.current, event) : undefined, [reference, trigger, event, enabled]);
}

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
  const editorHost = element.matches('.learning-page') || Boolean(element.querySelector('iframe, .monaco-editor, .monaco-container, .loading-state'));
  const success = event === 'success' || event === 'lesson';
  const duration = minimal ? 110 : rich ? success ? 400 : 360 : 240;
  stopSurfaceMotion(element);
  const frames: Keyframe[] = editorHost || minimal ? [{ opacity: minimal ? .8 : .35 }, { opacity: 1 }]
    : event === 'select' ? [{ transform: 'scale(.98)' }, { transform: rich ? 'scale(1.015)' : 'scale(1)', offset: .65 }, { transform: 'none' }]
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
  useLayoutEffect(() => {
    if (!enabled) return;
    const cleanups: (() => void)[] = [];
    const frame = requestAnimationFrame(() => {
      const element = reference.current;
      cleanups.push(surfaceMotion(element, event));
      if (!element || document.documentElement.dataset.motionLevel !== 'rich' ||
        element.querySelector('iframe, .monaco-editor, .monaco-container, .loading-state')) return;
      const items = [...element.querySelectorAll<HTMLElement>('[data-motion-item]')].slice(0, 8);
      items.forEach((item, index) => {
        if (document.documentElement.dataset.motion !== 'on' || document.hidden ||
          matchMedia('(prefers-reduced-motion: reduce)').matches || typeof item.animate !== 'function') return;
        stopSurfaceMotion(item);
        while (active.size >= 24) { const oldest = active.values().next().value; oldest?.cancel(); if (oldest) active.delete(oldest); }
        const animation = item.animate([
          { opacity: .65, transform: 'translateY(14px) scale(.985)' },
          { opacity: 1, transform: 'translateY(-2px) scale(1)', offset: .72 },
          { opacity: 1, transform: 'none' },
        ], { duration: 340, delay: index * 18, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' });
        animation.id = 'codepath-item'; active.add(animation);
        const finished = () => active.delete(animation);
        void animation.finished.then(finished, finished);
        cleanups.push(() => { animation.cancel(); active.delete(animation); });
      });
    });
    return () => { cancelAnimationFrame(frame); cleanups.forEach(cleanup => cleanup()); };
  }, [reference, trigger, event, enabled]);
}

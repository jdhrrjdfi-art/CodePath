import { useLayoutEffect, type RefObject } from 'react';
import { motionPlan, type MotionEvent } from './motion-presets';

export type { MotionEvent } from './motion-presets';
const active = new Set<Animation>();
export function stopSurfaceMotion(element?: Element) {
  for (const animation of active) {
    if (!element || (animation.effect as KeyframeEffect | null)?.target === element) { animation.cancel(); active.delete(animation); }
  }
}
export function settleLanguageSearch(field: HTMLElement) {
  for (const container of [field.closest('main'), field.closest('.language-groups')]) {
    if (container) stopSurfaceMotion(container);
  }
}

export function surfaceMotion(element: Element | null, event: MotionEvent, delay = 0) {
  const root = document.documentElement, level = root.dataset.motionLevel;
  if (!element || !element.isConnected || root.dataset.motion !== 'on' || document.hidden ||
    matchMedia('(prefers-reduced-motion: reduce)').matches || typeof element.animate !== 'function') return () => {};
  const focus = document.activeElement;
  if (focus?.matches('[data-language-search]') && element.contains(focus)) return () => {};
  const editorHost = element.matches('.learning-page') || Boolean(element.querySelector('iframe, .monaco-editor, .monaco-container, .loading-state'));
  const stationary = editorHost || (event === 'select' && element.matches('.choice-card'));
  const plan = motionPlan(event, level, root.dataset.motionStyle, root.dataset.motionSpeed, stationary);
  stopSurfaceMotion(element);
  while (active.size >= 24) { const oldest = active.values().next().value; oldest?.cancel(); if (oldest) active.delete(oldest); }
  const animation = element.animate(plan.frames, { ...plan.options, delay, fill: delay ? 'backwards' : 'none' });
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
    });
    return () => { cancelAnimationFrame(frame); cleanups.forEach(cleanup => cleanup()); };
  }, [reference, trigger, event, enabled]);
}

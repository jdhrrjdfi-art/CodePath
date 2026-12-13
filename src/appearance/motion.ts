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
  // Read the interrupted pose before cancelling, so rapid presses reverse smoothly.
  if (!stationary && level !== 'minimal' && (event === 'press' || event === 'release')) {
    plan.frames[0] = { scale: getComputedStyle(element).scale };
  }
  stopSurfaceMotion(element);
  while (active.size >= 24) { const oldest = active.values().next().value; oldest?.cancel(); if (oldest) active.delete(oldest); }
  const animation = element.animate(plan.frames, { ...plan.options, delay, fill: event === 'press' ? 'forwards' : delay ? 'backwards' : 'none' });
  animation.id = 'codepath-' + event; active.add(animation);
  const finished = () => { if (event !== 'press') active.delete(animation); };
  void animation.finished.then(finished, finished);
  return () => { animation.cancel(); active.delete(animation); };
}
export function useSelectionMotion(reference: RefObject<HTMLElement | null>, selected: unknown) {
  useLayoutEffect(() => {
    const host = reference.current, indicator = host?.querySelector<HTMLElement>('.navigation-indicator');
    if (!host || !indicator) return;
    const position = () => {
      const target = host.querySelector<HTMLElement>('[aria-current="page"]');
      indicator.dataset.visible = target ? 'true' : 'false';
      if (!target) return;
      indicator.style.width = target.offsetWidth + 'px'; indicator.style.height = target.offsetHeight + 'px';
      indicator.style.transform = `translate3d(${target.offsetLeft}px,${target.offsetTop}px,0)`;
      indicator.dataset.ready = 'true';
    };
    position(); const observer = new ResizeObserver(position); observer.observe(host);
    return () => observer.disconnect();
  }, [reference, selected]);
}
export function useSurfaceMotion(reference: RefObject<HTMLElement | null>, trigger: unknown, event: MotionEvent = 'reveal', enabled = true) {
  useLayoutEffect(() => {
    if (!enabled) return;
    // Start the incoming section before paint. Waiting for the next frame here
    // exposed its final position briefly before the first motion keyframe.
    if (event === 'page') return surfaceMotion(reference.current, event);
    const cleanups: (() => void)[] = [];
    const frame = requestAnimationFrame(() => {
      const element = reference.current;
      cleanups.push(surfaceMotion(element, event));
    });
    return () => { cancelAnimationFrame(frame); cleanups.forEach(cleanup => cleanup()); };
  }, [reference, trigger, event, enabled]);
}

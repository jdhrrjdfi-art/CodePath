import { useLayoutEffect, useRef, type RefObject } from 'react';
import { motionPlan, motionTiming, type MotionEvent } from './motion-presets';

export type { MotionEvent } from './motion-presets';
export const motionTiles = [
  '.language-group-card', '.language-choice-card', '.choice-card', '.ai-setup-option', '.preferences-course', '.preferences-step',
  '.motion-style-option', '.interface-font-card', '.theme-option', '.background-option', '.snow-setting-tile',
  '.interest-home-card', '.home-advice-card', '.daily-card', '.course-card', '.direction-card', '.interest-tile', '.forecast-card',
  '.path-course-card', '.path-interest-card', '.playground-choice', '.learning-overview-card', '.skill-card', '.course-header-card',
  '.screen-library-card', '.stat-card', '.statistics-card', '.statistics-chart', '.progress-summary', '.playground-banner',
].join(', ');
const active = new Set<Animation>();
const reorders = new Set<Animation>();
export function stopSurfaceMotion(element?: Element) {
  if (!element) for (const move of reorders) move.cancel();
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
  const plan = motionPlan(event, level, root.dataset.motionStyle, root.dataset.motionSpeed, stationary, event === 'item' && element.matches(motionTiles));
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

// Record the current visual positions on activation, including any unfinished move.
// The next React commit puts the actual buttons in their final keyboard order.
export function useTileReorder(host: RefObject<HTMLElement | null>) {
  const before = useRef<Map<HTMLElement, DOMRect> | null>(null);
  const running = useRef(new Set<Animation>());

  function capture() {
    const root = document.documentElement.dataset;
    if (!host.current || root.motion !== 'on' || root.motionLevel === 'minimal' ||
        document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const tiles = host.current.querySelectorAll<HTMLElement>('.interest-option[data-interest]');
    before.current = new Map(Array.from(tiles, tile => [tile, tile.getBoundingClientRect()]));
  }

  useLayoutEffect(() => {
    const moves = running.current;
    return () => { for (const move of moves) move.cancel(); };
  }, []);

  useLayoutEffect(() => {
    const positions = before.current;
    if (!positions) return;
    before.current = null;
    for (const move of running.current) move.cancel();
    const root = document.documentElement.dataset;
    const timing = motionTiming(root.motionLevel, root.motionStyle, root.motionSpeed);
    if (root.motion !== 'on' || timing.minimal || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const changes = Array.from(positions, ([tile, old]) => {
      const rect = tile.getBoundingClientRect();
      return { tile, x: old.x - rect.x, y: old.y - rect.y };
    });
    for (const {tile, x, y} of changes) {
      if (!tile.isConnected || Math.hypot(x,y) < 1 || !tile.animate) continue;
      const leading = tile.matches('[aria-pressed=true]') && tile.parentElement?.firstElementChild === tile;
      const frames: Keyframe[] = [{translate: x + 'px ' + y + 'px'}];
      if (timing.preset === 'spring') frames.push({translate: '0 -3px', offset:.76});
      frames.push({translate:'0 0'});
      const move = tile.animate(frames, {
        duration: timing.duration * (leading ? 2.6 : 2.15),
        easing: timing.easing
      });
      move.id = 'codepath-reorder';
      running.current.add(move);
      reorders.add(move);
      const finished = () => { running.current.delete(move); reorders.delete(move); };
      void move.finished.then(finished, finished);
    }
  });
  return capture;
}

import { useLayoutEffect, useRef, type RefObject } from 'react';
import { motionPlan, motionTiming, type MotionEvent } from './motion-presets';

export type { MotionEvent } from './motion-presets';
export const motionTiles = [
  '.language-group-card', '.language-choice-card', '.choice-card', '.ai-setup-option', '.preferences-course', '.preferences-step',
  '.motion-style-option', '.interface-font-card', '.theme-option', '.background-option',
  '.interest-home-card', '.home-advice-card', '.snow-setting-tile', '.daily-card', '.course-card', '.direction-card', '.interest-tile', '.forecast-card',
  '.path-course-card', '.path-interest-card', '.playground-choice', '.learning-overview-card', '.skill-card', '.course-header-card',
  '.screen-library-card', '.stat-card', '.statistics-card', '.statistics-chart', '.progress-summary', '.playground-banner',
].join(', ');
export const glassControls = motionTiles + ', .typing-style-choice, .nav-item, .ai-setup-model, .account-switch-option';
// Larger panels accept direct pulls without taking over nested checkboxes.
export const glassSurfaces = [
  glassControls,
  '.settings-section:not(.onboarding-ai-settings,.open-options)', '.motion-preview-card', '.motion-preview-result', '.sidebar-hour-limit',
  '.study-chapter-card', '.study-program-card', '.course-overview', '.interest-overview', '.prepared-course-overview',
  '.path-personal-program', '.path-module', '.statistics-intro', '.statistics-section', '.statistics-pro-grid > div',
  '.progress-empty', '.empty-state.panel', '.guided-course-status', '.dynamic-form', '.dynamic-program', '.dynamic-theory',
  '.dynamic-activities', '.dynamic-result', '.native-lesson-panel', '.theory-content', '.screen-block',
  '.workbench-layout-choices > button', '.project-files', '.account-providers', '.account-login-step', '.ai-setup-detail',
].join(', ');
export const elasticControls = glassSurfaces + ', button, a[href], [role="radio"], [role="option"], [role="button"], [role="tab"], [role="switch"], summary';
const active = new Set<Animation>();
const reorders = new Set<Animation>();
export function trackLayoutMotion(animation: Animation, finished: () => void) {
  reorders.add(animation);
  const done = () => { reorders.delete(animation); finished(); };
  void animation.finished.then(done, done);
}
export function motionEnabled() {
  const root = document.documentElement.dataset;
  return root.motion === 'on' && root.motionLevel !== 'minimal' && !document.hidden &&
    !matchMedia('(prefers-reduced-motion: reduce)').matches;
}
export function stopSurfaceMotion(element?: Element, pressOnly = false) {
  if (!element && !pressOnly) for (const move of reorders) move.cancel();
  for (const animation of active) {
    if (pressOnly && animation.id !== 'codepath-press' && animation.id !== 'codepath-release') continue;
    if (!element || (animation.effect as KeyframeEffect | null)?.target === element) { animation.cancel(); active.delete(animation); }
  }
}
export function settleLanguageSearch(field: HTMLElement) {
  for (const container of [field.closest('main'), field.closest('.language-groups')]) {
    if (container) stopSurfaceMotion(container);
  }
}

// Exact damped spring step. Time is in seconds, independent of the refresh rate.
export function springStep(offset: number, velocity: number, time: number, frequency: number, damping: number) {
  const decay = damping * frequency;
  const rate = frequency * Math.sqrt(1 - damping * damping);
  const envelope = Math.exp(-decay * time);
  const cos = Math.cos(rate * time), sin = Math.sin(rate * time) / rate;
  return {
    offset: envelope * (offset * cos + (velocity + decay * offset) * sin),
    velocity: envelope * (velocity * cos - (decay * velocity + frequency * frequency * offset) * sin),
  };
}

export function surfaceMotion(element: Element | null, event: MotionEvent, delay = 0, velocity?: number[]) {
  const root = document.documentElement, level = root.dataset.motionLevel;
  const contact = event === 'press' || event === 'release';
  if (root.dataset.liquidPress === 'off' && contact) return () => {};
  if (!element || !element.isConnected || root.dataset.motion !== 'on' || document.hidden ||
    matchMedia('(prefers-reduced-motion: reduce)').matches || typeof element.animate !== 'function') return () => {};
  const focus = document.activeElement;
  if (focus?.matches('[data-language-search]') && element.contains(focus)) return () => {};
  const editorHost = element.matches('.learning-page') || Boolean(element.querySelector('iframe, .monaco-editor, .monaco-container, .loading-state'));
  const stationary = editorHost || (event === 'select' && element.matches('.choice-card'));
  const plan = motionPlan(event, level, root.dataset.motionStyle, root.dataset.motionSpeed, stationary, event === 'item' && element.matches(motionTiles));
  // Read the interrupted pose before cancelling, so rapid presses reverse smoothly.
  if (!stationary && level !== 'minimal' && contact) {
    plan.frames[0] = { scale: getComputedStyle(element).scale };
    if (element.matches(elasticControls)) {
      // Limit growth in pixels so even an entire row stays inside the grid gap.
      const bounds = element.getBoundingClientRect();
      const timing = motionTiming(level, root.dataset.motionStyle, root.dataset.motionSpeed);
      const button=element.matches('button,a[href],summary,[role=button],[role=option],[role=tab],[role=radio]');
      const grow = button ? Math.min(timing.rich ? .115 : .085, 16 / Math.max(1, bounds.width, bounds.height)) : Math.min(timing.rich ? .065 : .045, (timing.rich ? 10 : 7) / Math.max(1, bounds.width, bounds.height)) *
        (timing.preset === 'spring' ? 1.18 : timing.preset === 'airy' ? .86 : .55);
      if (event === 'press') {
        const returning = element.getAnimations().some(a => a.id === 'codepath-release');
        plan.frames = returning
          ? [{ ...plan.frames[0], translate: getComputedStyle(element).translate }, { scale: String(1 + grow), translate: 'none' }]
          : [plan.frames[0], { scale: String(1 + grow) }];
      } else {
        const pulled = element.hasAttribute('data-glass-pull');
        const style = getComputedStyle(element);
        const [x, y = 0] = style.translate.split(' ').map(n => parseFloat(n) || 0);
        const [sx, sy = sx] = style.scale.split(' ').map(n => Number(n) || 1);
        const damping = button ? .54 : timing.preset === 'spring' ? .56 : timing.preset === 'airy' ? .73 : .9;
        const duration = plan.options.duration / 1000;
        const frequency = 7.5 / (damping * duration);
        // Down and up can fit in the same paint. Carry the unspent lift into
        // the return as velocity rather than jumping straight to a larger size.
        const impulse = pulled ? 0 : Math.max(0, grow - (sx - 1)) * frequency * 2.8;
        plan.options.easing = 'linear';
        plan.frames = Array.from({ length: 31 }, (_, frame) => {
          const sample = (offset: number, axis: number) => frame === 30 ? 0 :
            springStep(offset, (velocity?.[axis] ?? 0) + (axis >= 2 ? impulse : 0), frame * duration / 30,
              axis < 2 ? frequency : frequency * 1.35, axis < 2 ? damping : damping - .07).offset;
          return {
            scale: (1 + sample(sx - 1, 2)) + ' ' + (1 + sample(sy - 1, 3)),
            ...(pulled ? { translate: sample(x, 0) + 'px ' + sample(y, 1) + 'px' } : {}),
          };
        });
      }
    }
  }
  stopSurfaceMotion(element, contact);
  while (active.size >= 24) { const oldest = active.values().next().value; oldest?.cancel(); if (oldest) active.delete(oldest); }
  const animation = element.animate(plan.frames, { ...plan.options, delay, fill: event === 'press' ? 'forwards' : delay ? 'backwards' : 'none' });
  animation.id = 'codepath-' + event; active.add(animation);
  if (root.hasAttribute('data-mobile-reveal')) element.dispatchEvent(new CustomEvent('surface-motion', {bubbles:true,detail:animation}));
  const finished = () => { if (event !== 'press') active.delete(animation); };
  void animation.finished.then(finished, finished);
  return () => { animation.cancel(); active.delete(animation); };
}
export function useSelectionMotion(reference: RefObject<HTMLElement | null>, selected: unknown, segmented = false) {
  useLayoutEffect(() => {
    const host = reference.current;
    const indicator = host?.querySelector<HTMLElement>(segmented ? '.segment-indicator' : '.navigation-indicator');
    if (!host || !indicator) return;
    const position = (resized = false) => {
      const target = host.querySelector<HTMLElement>(segmented ? '[aria-pressed="true"]' : '[aria-current="page"]');
      indicator.dataset.visible = target ? 'true' : 'false';
      if (!target) return;
      const width = target.offsetWidth + 'px', height = target.offsetHeight + 'px';
      const transform = `translate3d(${target.offsetLeft}px, ${target.offsetTop}px, 0px)`;
      if (indicator.style.transform === transform && indicator.style.width === width && indicator.style.height === height) return;
      indicator.style.width = width; indicator.style.height = height;
      indicator.style.transform = transform;
      indicator.dataset.ready = 'true';
      if (resized) indicator.getAnimations().forEach(animation => animation.finish());
    };
    position();
    const observer = new ResizeObserver(() => position(true));
    observer.observe(host);
    // Fonts and translations can resize a label without resizing the group.
    if (segmented) host.querySelectorAll('button').forEach(button => observer.observe(button));
    return () => observer.disconnect();
  }, [reference, selected, segmented]);
}
export function useSurfaceMotion(reference: RefObject<HTMLElement | null>, trigger: unknown, event: MotionEvent = 'reveal', enabled = true) {
  useLayoutEffect(() => {
    if (!enabled) return;
    // Start the incoming section before paint. Waiting for the next frame here
    // exposed its final position briefly before the first motion keyframe.
    return surfaceMotion(reference.current, event);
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
      trackLayoutMotion(move, () => running.current.delete(move));
    }
  });
  return capture;
}

import { playSound, prepareSound, type InterfaceSound } from '../audio/interface-sounds';
import type { AppearanceSettings } from './settings';
import { elasticControls, glassControls, springStep, stopSurfaceMotion, surfaceMotion } from './motion';
import { installMotionSurfaces } from './motion-surfaces';
import { motionTiming } from './motion-presets';
import {rememberPaletteOrigin} from './palette-transition';

const controls = 'button, a[href], summary, [role="button"], [role="tab"], [role="switch"], [role="radio"], [role="option"], input[type="checkbox"], input[type="radio"], input[type="range"], select';
export function feedbackKind(element: Element): InterfaceSound {
  if (element.getAttribute('data-feedback') === 'run') return 'run';
  if (element.getAttribute('data-feedback') === 'check') return 'check';
  if (element.matches('[role="tab"]')) return 'tab';
  if (element.matches('input[type="checkbox"], input[type="radio"]')) return 'selection';
  if (element.matches('a[href]')) return 'navigation';
  if (element.matches('summary, select, [role="combobox"]')) return 'expand';
  if (element.matches('input, [role="switch"], [role="radio"], [role="tab"], [role="option"], [aria-pressed]')) return 'toggle';
  return 'tap';
}
// Measure once and hand off the current press pose when dragging starts.
// No pointer capture: native scrolling, cancellation and link activation win.
function holdGlass(tile: HTMLElement, down: PointerEvent) {
  const box = tile.getBoundingClientRect();
  if (!box.width || !box.height) return;
  const root = document.documentElement.dataset;
  const timing = motionTiming(root.motionLevel, root.motionStyle, root.motionSpeed);
  const limit = timing.rich ? 16 : 12;
  const velocity = [0, 0, 0, 0];
  const frequency = 30 * (timing.rich ? 250 : 220) / timing.duration;
  let pose: number[] | undefined, last = 0;
  let frame = 0, point = down;
  const update = (now: number) => {
    frame = 0;
    if (!tile.isConnected) return;
    const x = Math.max(0, Math.min(box.width, point.clientX - box.left));
    const y = Math.max(0, Math.min(box.height, point.clientY - box.top));
    // A radial limit prevents diagonal pulls from gaining extra travel.
    const deltaX = point.clientX - down.clientX, deltaY = point.clientY - down.clientY;
    const distance = Math.hypot(deltaX, deltaY);
    const pull = Math.tanh(distance / 76);
    const dx = deltaX / (distance || 1) * pull, dy = deltaY / (distance || 1) * pull;
    tile.style.setProperty('--glass-contact', x + 'px ' + y + 'px');
    tile.style.setProperty('--glass-x', x + 'px');
    tile.style.setProperty('--glass-y', y + 'px');
    if (!pose) {
      if (distance < 4) return;
      const style = getComputedStyle(tile);
      const [sx, sy = sx] = style.scale.split(' ').map(n => Number(n) || 1);
      const [tx, ty = 0] = style.translate.split(' ').map(n => parseFloat(n) || 0);
      pose = [tx, ty, sx, sy];
      last = now;
      stopSurfaceMotion(tile);
      tile.dataset.glassPull = '';
    }
    // The near edge stretches first. Keep the trailing side anchored while
    // the slower center catches up, with compression across the drag axis.
    const sx = Math.min(.13, 1.8 * limit / box.width) * Math.abs(dx);
    const sy = Math.min(.13, 1.8 * limit / box.height) * Math.abs(dy);
    const lift = Math.min(.045, 7 / Math.max(box.width, box.height)) * (1 - pull);
    const target = [limit * dx, limit * dy, (1 + lift + sx) / (1 + sy * .38), (1 + lift + sy) / (1 + sx * .38)];
    const dt = Math.min((now - last) / 1000, .032);
    last = now;
    let moving = false;
    for (let i = 0; i < pose.length; i++) {
      const next = springStep(pose[i] - target[i], velocity[i], dt,
        i < 2 ? frequency : frequency * 1.55, i < 2 ? .78 : .7);
      pose[i] = target[i] + next.offset;
      velocity[i] = next.velocity;
      if (Math.abs(next.offset) + Math.abs(next.velocity) / frequency > (i < 2 ? .02 : .0001)) moving = true;
    }
    tile.style.setProperty('--glass-stretch', pose[2] + ' ' + pose[3]);
    tile.style.setProperty('--glass-pull', pose[0] + 'px ' + pose[1] + 'px');
    if (moving) frame = requestAnimationFrame(update);
  };
  const move = (event: PointerEvent) => {
    if (event.pointerId !== down.pointerId) return;
    point = event;
    if (!frame) frame = requestAnimationFrame(update);
  };
  update(performance.now());
  tile.dataset.glassHeld = '';
  document.addEventListener('pointermove', move, { passive: true, capture: true });
  const dispose = () => {
    document.removeEventListener('pointermove', move, true);
    cancelAnimationFrame(frame);
    delete tile.dataset.glassHeld;
    delete tile.dataset.glassPull;
    tile.style.removeProperty('--glass-stretch');
    tile.style.removeProperty('--glass-contact');
    tile.style.removeProperty('--glass-x');
    tile.style.removeProperty('--glass-y');
    tile.style.removeProperty('--glass-pull');
  };
  return { dispose, velocity };
}

export function installInteractionFeedback(getSettings: () => AppearanceSettings) {
  const removeSurfaces = installMotionSurfaces();
  const animations = new Set<Animation>();
  let pressed: Element | null = null;
  let held: ReturnType<typeof holdGlass>;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const glassEnabled = () => {
    const root = document.documentElement.dataset;
    return root.motion === 'on' && root.motionLevel !== 'minimal' && !reduced.matches;
  };
  // Follow a mouse over a single tile. Touch uses the held contact instead.
  let lit: HTMLElement | undefined, shineFrame = 0, mouseX = 0, mouseY = 0;
  const clearShine = () => {
    cancelAnimationFrame(shineFrame);
    shineFrame = 0;
    lit?.style.removeProperty('--glass-x');
    lit?.style.removeProperty('--glass-y');
    lit?.removeEventListener('pointerleave', clearShine);
    lit = undefined;
  };
  const shine = (event: PointerEvent) => {
    if (pressed || event.pointerType !== 'mouse' || !(event.target instanceof Element) || !glassEnabled()) return;
    if (!lit || !lit.contains(event.target)) {
      const tile = event.target.closest(glassControls);
      if (!(tile instanceof HTMLElement) || tile.matches(':disabled') ||
          tile.closest('[inert],[data-motion-ignore],.monaco-editor')) return;
      clearShine();
      lit = tile;
      tile.addEventListener('pointerleave', clearShine);
    }
    mouseX = event.clientX;
    mouseY = event.clientY;
    if (!shineFrame) shineFrame = requestAnimationFrame(() => {
      shineFrame = 0;
      if (!lit) return;
      const bounds = lit.getBoundingClientRect();
      lit.style.setProperty('--glass-x', Math.round(mouseX - bounds.left) + 'px');
      lit.style.setProperty('--glass-y', Math.round(mouseY - bounds.top) + 'px');
    });
  };
  let released: Element | null = null, releasedAt = 0;
  const motionTarget = (target: EventTarget | null) => {
    if (!(target instanceof Element)) return null;
    const element = target.closest(controls);
    if (!element || element.matches(':disabled') || element.closest('.monaco-editor, [inert], [aria-disabled="true"], .google-provider-icon, .profile-google-link, [data-motion-ignore]')) return null;
    if (element.matches('input[type=checkbox], input[type=radio], .card-progress > .button, .path-course-select')) {
      return element.closest(glassControls) ?? element;
    }
    return element.closest('.choice-card') ?? element;
  };
  const cancelPress = () => {
    clearShine();
    held?.dispose(); held = undefined;
    if (pressed) stopSurfaceMotion(pressed);
    pressed = null;
  };
  const pointerDown = (event: PointerEvent) => {
    if (!event.isPrimary || event.button !== 0) return;
    cancelPress();
    pressed = motionTarget(event.target);
    if (pressed instanceof HTMLElement && pressed.matches(elasticControls) && glassEnabled() &&
        !pressed.querySelector('iframe,.monaco-editor,.monaco-container')) {
      held = holdGlass(pressed, event);
    }
    if (pressed) surfaceMotion(pressed, 'press');
  };
  const pointerUp = (event: PointerEvent) => {
    if (!pressed || !event.isPrimary) return;
    const element = pressed; pressed = null;
    if (motionTarget(event.target) === element || element.hasAttribute('data-glass-pull') || (held && event.type === 'pointercancel')) {
      surfaceMotion(element, 'release', 0, held?.velocity); released = element; releasedAt = performance.now();
    } else stopSurfaceMotion(element);
    held?.dispose(); held = undefined;
  };
  let layer: HTMLDivElement | undefined;
  const reserveAnimation = () => {
    while (animations.size >= 12) {
      const oldest = animations.values().next().value;
      oldest?.cancel(); if (oldest) animations.delete(oldest);
    }
  };
  const removeAnimations = () => {
    cancelPress();
    stopSurfaceMotion();
    for (const animation of animations) animation.cancel();
    animations.clear(); layer?.replaceChildren();
  };
  const stamp = () => [document.documentElement.dataset.motion, document.documentElement.dataset.motionLevel, document.documentElement.dataset.motionStyle, document.documentElement.dataset.motionSpeed].join(':');
  let mode = stamp();
  const observe = new MutationObserver(() => {
    const next = stamp();
    if (next !== mode || document.documentElement.dataset.motion === 'off') removeAnimations();
    mode = next;
  });
  observe.observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion', 'data-motion-level', 'data-motion-style', 'data-motion-speed'] });
  function animate(element: Element, event: MouseEvent, settings: AppearanceSettings) {
    const deselected = element.matches('input[type="checkbox"]') && !(element as HTMLInputElement).checked;
    element = motionTarget(element) ?? element;
    if (deselected) stopSurfaceMotion(element);
    if (!settings.motion || window.matchMedia('(prefers-reduced-motion: reduce)').matches || typeof element.animate !== 'function') return;
    const rich = settings.motionLevel === 'rich', minimal = settings.motionLevel === 'minimal';
    const timing = motionTiming(settings.motionLevel, settings.motionStyle, settings.motionSpeed);
    if (!deselected && !(released === element && performance.now() - releasedAt < 150) && motionTarget(element)) {
      surfaceMotion(element.closest('.theme-option, .interface-font-card, .accent-option, .skill-card') ?? element, 'release');
    }
    if (!layer) {
      layer = document.createElement('div'); layer.className = 'interaction-feedback-layer';
      layer.setAttribute('aria-hidden', 'true'); document.body.append(layer);
    }
    const rect = element.getBoundingClientRect();
    if (minimal) {
      reserveAnimation();
      const outline = document.createElement('span'); outline.className = 'interaction-feedback-outline';
      Object.assign(outline.style, { left: rect.left + 'px', top: rect.top + 'px', width: rect.width + 'px', height: rect.height + 'px', borderRadius: getComputedStyle(element).borderRadius });
      layer.append(outline);
      const animation = outline.animate([{ opacity: .7 }, { opacity: 0 }], { duration: timing.duration, fill: 'both' });
      animations.add(animation);
      const finish = () => { outline.remove(); animations.delete(animation); }; void animation.finished.then(finish, finish);
      return;
    }
    // No expanding click ripples: keep tile selection motion, but avoid the
    // distracting tap waves consistently on web, desktop and Android.
    void rich; void event;
  }
  function handle(event: Event) {
    if (!event.isTrusted || !(event.target instanceof Element) || document.hidden) return;
    const element = event.target.closest(controls);
    if (!element || element.closest('.monaco-editor, [inert], [aria-disabled="true"]') || element.matches(':disabled')) return;
    if (event.type === 'change' && !element.matches('select, input[type="range"]')) return;
    const settings = getSettings();
    if(event instanceof MouseEvent)rememberPaletteOrigin(element,event);
    if (settings.sounds.enabled && settings.sounds.interactions && !element.closest('[data-sound-preview]')) void prepareSound(settings.sounds).then(ready => { if (ready) playSound(feedbackKind(element)); });
    if (event instanceof MouseEvent) animate(element, event, settings);
  }
  document.addEventListener('click', handle, true); document.addEventListener('change', handle, true);
  document.addEventListener('pointerdown', pointerDown, true);
  document.addEventListener('pointermove', shine, { capture: true, passive: true });
  reduced.addEventListener('change', cancelPress);
  document.addEventListener('pointerup', pointerUp, true);
  document.addEventListener('pointercancel', pointerUp, true);
  window.addEventListener('blur', cancelPress);
  const visibility = () => { if (document.hidden) removeAnimations(); };
  document.addEventListener('visibilitychange', visibility);
  return () => {
    document.removeEventListener('pointermove', shine, true);
    reduced.removeEventListener('change', cancelPress);
    document.removeEventListener('click', handle, true); document.removeEventListener('change', handle, true);
    document.removeEventListener('pointerdown', pointerDown, true); document.removeEventListener('pointerup', pointerUp, true);
    document.removeEventListener('pointercancel', pointerUp, true); window.removeEventListener('blur', cancelPress);
    document.removeEventListener('visibilitychange', visibility);
    observe.disconnect(); removeSurfaces(); removeAnimations(); layer?.remove();
  };
}

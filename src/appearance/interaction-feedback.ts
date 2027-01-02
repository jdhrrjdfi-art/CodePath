import { installSwitchGestures } from './switch-gesture';
import { playSound, prepareSound, type InterfaceSound } from '../audio/interface-sounds';
import type { AppearanceSettings } from './settings';
import { elasticControls, glassControls, glassSurfaces, springStep, stopSurfaceMotion, surfaceMotion } from './motion';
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
  const spring = timing.preset === 'spring', airy = timing.preset === 'airy';
  const button = tile.matches('button,a[href],summary,[role=button],[role=option],[role=tab],[role=radio]');
  const limit = button ? (spring ? 20 : 16) : (timing.rich ? 16 : 12) * (spring ? 1.2 : airy ? .94 : .78);
  const damping = spring ? .56 : airy ? .76 : .92;
  const velocity = [0, 0, 0, 0];
  const frequency = 30 * (timing.rich ? 250 : 220) / timing.duration;
  let pose: number[] | undefined, last = 0;
  let frame = 0, point = down;
  let dragged = false;
  // A quick vertical swipe scrolls the page. After a deliberate hold,
  // keep both axes with the button before Android can cancel the pointer.
  const lockAfterHold = (e:TouchEvent) => {
    if (e.cancelable && e.touches.length===1 && (dragged || e.timeStamp-down.timeStamp>=140)) e.preventDefault();
  };
  const touchButton = button && down.pointerType==='touch';
  if (touchButton) tile.addEventListener('touchmove',lockAfterHold,{passive:false});
  const update = (now: number) => {
    frame = 0;
    if (!tile.isConnected) return;
    const x = Math.max(0, Math.min(box.width, point.clientX - box.left));
    const y = Math.max(0, Math.min(box.height, point.clientY - box.top));
    // A radial limit prevents diagonal pulls from gaining extra travel.
    const deltaX = point.clientX - down.clientX, deltaY = point.clientY - down.clientY;
    const distance = Math.hypot(deltaX, deltaY);
    const pull = Math.tanh(distance / (button ? 38 : 76));
    const dx = deltaX / (distance || 1) * pull, dy = deltaY / (distance || 1) * pull;
    tile.style.setProperty('--glass-contact', x + 'px ' + y + 'px');
    if (!pose) {
      if (distance < 4) return;
      const style = getComputedStyle(tile);
      const [sx, sy = sx] = style.scale.split(' ').map(n => Number(n) || 1);
      const [tx, ty = 0] = style.translate.split(' ').map(n => parseFloat(n) || 0);
      pose = [tx, ty, sx, sy];
      last = now - 1000 / 60;
      stopSurfaceMotion(tile, true);
      tile.dataset.glassPull = '';
    }
    // The near edge stretches first. Keep the trailing side anchored while
    // the slower center catches up, with compression across the drag axis.
    const sx = Math.min(.13, 1.8 * limit / box.width) * Math.abs(dx);
    const sy = Math.min(.13, 1.8 * limit / box.height) * Math.abs(dy);
    const lift = Math.min(button ? .1 : .045, (button ? 14 : 7) / Math.max(box.width, box.height)) * (1 - pull);
    const target = [limit * dx, limit * dy, (1 + lift + sx) / (1 + sy * .38), (1 + lift + sy) / (1 + sx * .38)];
    const dt = Math.min((now - last) / 1000, .032);
    last = now;
    let moving = false;
    for (let i = 0; i < pose.length; i++) {
      const next = springStep(pose[i] - target[i], velocity[i], dt,
        i < 2 ? frequency : frequency * 1.55, i < 2 ? damping : damping - .06);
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
    if (Math.hypot(point.clientX-down.clientX,point.clientY-down.clientY)>10) dragged = true;
    if (!pose) update(performance.now());
    else if (!frame) frame = requestAnimationFrame(update);
  };
  update(performance.now());
  tile.dataset.glassHeld = '';
  document.addEventListener('pointermove', move, { passive: true, capture: true });
  const dispose = () => {
    tile.removeEventListener('touchmove',lockAfterHold);
    document.removeEventListener('pointermove', move, true);
    cancelAnimationFrame(frame);
    delete tile.dataset.glassHeld;
    delete tile.dataset.glassPull;
    tile.style.removeProperty('--glass-stretch');
    tile.style.removeProperty('--glass-contact');
    tile.style.removeProperty('--glass-pull');
  };
  return { dispose, velocity, dragged:()=>touchButton && dragged };
}

export function installInteractionFeedback(getSettings: () => AppearanceSettings) {
  const removeSwitches = installSwitchGestures();
  const removeSurfaces = installMotionSurfaces();
  const animations = new Set<Animation>();
  let pressed: Element | null = null;
  let suppressClick: Element | null = null;
  let keyHeld = '';
  let held: ReturnType<typeof holdGlass>;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const glassEnabled = () => {
    const root = document.documentElement.dataset;
    return root.liquidPress !== 'off' && root.motion === 'on' && root.motionLevel !== 'minimal' && !reduced.matches;
  };
  let released: Element | null = null, releasedAt = 0;
  const motionTarget = (target: EventTarget | null) => {
    if (!(target instanceof Element) || target.closest('.liquid-switch, .mobile-nav')) return null;
    const element = target.closest(controls);
    if (!element || element.matches(':disabled') || element.closest('.monaco-editor, [inert], [aria-disabled="true"], .google-provider-icon, .profile-google-link, [data-motion-ignore]')) return null;
    if (element.matches('input[type=checkbox], input[type=radio], .card-progress > .button, .path-course-select')) {
      return element.closest(glassControls) ?? element;
    }
    return element.closest('.choice-card') ?? element;
  };
  // Keep card backgrounds out of the click/sound handler. Nested controls
  // own their gesture, and editing, selecting lesson text and sliders stay native.
  const pointerTarget = (target: EventTarget | null) => {
    if (!(target instanceof Element)) return null;
    if (target.closest(controls)) return motionTarget(target);
    if (!glassEnabled() || target.closest(
      'input, textarea, select, [contenteditable], [role=slider], pre, code, .monaco-editor, [draggable=true], ' +
      '[inert], [aria-disabled=true], [data-motion-ignore], .color-wheel, .profile-google-link, .google-provider-icon, ' +
      ':is(.dynamic-theory,.native-lesson-panel,.theory-content,.screen-block) :is(p,li,table,blockquote)'
    )) return null;
    return target.closest(glassSurfaces);
  };
  const cancelPress = () => {
    held?.dispose(); held = undefined;
    if (pressed) stopSurfaceMotion(pressed, true);
    pressed = null; keyHeld = '';
  };
  const pointerDown = (event: PointerEvent) => {
    if (!event.isPrimary || event.button !== 0) return;
    cancelPress();
    suppressClick=null;
    // Horizontal swipes move this row directly. Avoid a second glass drag.
    pressed = pointerTarget(event.target);
    if (pressed instanceof HTMLElement && !pressed.matches('.home-advice-link') && pressed.matches(elasticControls) && !pressed.closest('.segmented-control') && glassEnabled() &&
        !pressed.querySelector('iframe,.monaco-editor,.monaco-container')) {
      held = holdGlass(pressed, event);
    }
    if (pressed) surfaceMotion(pressed, 'press');
  };
  const pointerUp = (event: PointerEvent) => {
    if (!pressed || keyHeld || !event.isPrimary) return;
    const element = pressed; pressed = null;
    if (held?.dragged()) suppressClick=element;
    if (pointerTarget(event.target) === element || element.hasAttribute('data-glass-pull') || (held && event.type === 'pointercancel')) {
      surfaceMotion(element, 'release', 0, held?.velocity); released = element; releasedAt = performance.now();
    } else stopSurfaceMotion(element);
    held?.dispose(); held = undefined;
  };
  const keyDown = (event: KeyboardEvent) => {
    if (event.repeat || event.altKey || event.ctrlKey || event.metaKey || !glassEnabled() ||
      (event.key !== ' ' && event.key !== 'Enter') || !(event.target instanceof Element)) return;
    if (!event.target.matches('button, summary, [role="button"], [role="tab"]') &&
      !(event.key === 'Enter' && event.target.matches('a[href]'))) return;
    const element = motionTarget(event.target);
    if (!element || pressed) return;
    pressed = element; keyHeld = event.key;
    surfaceMotion(element, 'press');
  };
  const releaseKey = (event: KeyboardEvent | FocusEvent) => {
    if (!pressed || !keyHeld || (event instanceof KeyboardEvent && event.key !== keyHeld)) return;
    released = pressed; releasedAt = performance.now();
    pressed = null; keyHeld = '';
    surfaceMotion(released, 'release');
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
  // Let gestures already in flight settle. New gestures read the latest preset.
  const observe = new MutationObserver(() => {
    const mode = document.documentElement.dataset;
    if (mode.motion === 'off' || mode.motionLevel === 'minimal') removeAnimations();
    else if (mode.liquidPress === 'off') { cancelPress(); stopSurfaceMotion(undefined, true); }
  });
  observe.observe(document.documentElement, { attributes:true, attributeFilter:['data-motion','data-motion-level','data-liquid-press'] });
  function animate(element: Element, settings: AppearanceSettings) {
    const deselected = element.matches('input[type="checkbox"]') && !(element as HTMLInputElement).checked;
    element = motionTarget(element) ?? element;
    if (deselected) stopSurfaceMotion(element);
    if (!settings.motion || window.matchMedia('(prefers-reduced-motion: reduce)').matches || typeof element.animate !== 'function') return;
    if (!deselected && pressed !== element && !(released === element && performance.now() - releasedAt < 150) && motionTarget(element)) {
      surfaceMotion(element.closest('.theme-option, .interface-font-card, .accent-option, .skill-card') ?? element, 'release');
    }
    if (settings.motionLevel !== 'minimal') return;
    const timing = motionTiming(settings.motionLevel, settings.motionStyle, settings.motionSpeed);
    if (!layer) {
      layer = document.createElement('div'); layer.className = 'interaction-feedback-layer';
      layer.setAttribute('aria-hidden', 'true'); document.body.append(layer);
    }
    const rect = element.getBoundingClientRect();
    reserveAnimation();
    const outline = document.createElement('span'); outline.className = 'interaction-feedback-outline';
    Object.assign(outline.style, { left: rect.left + 'px', top: rect.top + 'px', width: rect.width + 'px', height: rect.height + 'px', borderRadius: getComputedStyle(element).borderRadius });
    layer.append(outline);
    const animation = outline.animate([{ opacity: .7 }, { opacity: 0 }], { duration: timing.duration, fill: 'both' });
    animations.add(animation);
    const finish = () => { outline.remove(); animations.delete(animation); }; void animation.finished.then(finish, finish);
  }
  function handle(event: Event) {
    if (event instanceof MouseEvent && event.detail && event.target instanceof Node && suppressClick?.contains(event.target)) {
      suppressClick=null;event.preventDefault();event.stopImmediatePropagation();return;
    }
    if (event.target instanceof Element && event.target.closest('.liquid-switch, .mobile-nav')) return;
    if (!event.isTrusted || !(event.target instanceof Element) || document.hidden) return;
    const element = event.target.closest(controls);
    if (!element || element.closest('.monaco-editor, [inert], [aria-disabled="true"]') || element.matches(':disabled')) return;
    if (event.type === 'change' && !element.matches('select, input[type="range"]')) return;
    const settings = getSettings();
    if(event instanceof MouseEvent)rememberPaletteOrigin(element,event);
    if (settings.sounds.enabled && settings.sounds.interactions && !element.closest('[data-sound-preview]')) void prepareSound(settings.sounds).then(ready => { if (ready) playSound(feedbackKind(element)); });
    if (event instanceof MouseEvent) animate(element, settings);
  }
  document.addEventListener('click', handle, true); document.addEventListener('change', handle, true);
  document.addEventListener('pointerdown', pointerDown, true);
  document.addEventListener('keydown', keyDown, true);
  document.addEventListener('keyup', releaseKey, true);
  document.addEventListener('focusout', releaseKey, true);
  reduced.addEventListener('change', removeAnimations);
  document.addEventListener('pointerup', pointerUp, true);
  document.addEventListener('pointercancel', pointerUp, true);
  window.addEventListener('blur', cancelPress);
  const visibility = () => { if (document.hidden) removeAnimations(); };
  document.addEventListener('visibilitychange', visibility);
  return () => {
    reduced.removeEventListener('change', removeAnimations);
    document.removeEventListener('keydown', keyDown, true);
    document.removeEventListener('keyup', releaseKey, true);
    document.removeEventListener('focusout', releaseKey, true);
    document.removeEventListener('click', handle, true); document.removeEventListener('change', handle, true);
    document.removeEventListener('pointerdown', pointerDown, true); document.removeEventListener('pointerup', pointerUp, true);
    document.removeEventListener('pointercancel', pointerUp, true); window.removeEventListener('blur', cancelPress);
    document.removeEventListener('visibilitychange', visibility);
    observe.disconnect(); removeSwitches(); removeSurfaces(); removeAnimations(); layer?.remove();
  };
}

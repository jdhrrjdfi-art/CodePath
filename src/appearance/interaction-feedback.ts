import { playSound, prepareSound, type InterfaceSound } from '../audio/interface-sounds';
import type { AppearanceSettings } from './settings';
import { stopSurfaceMotion, surfaceMotion } from './motion';
import { installMotionSurfaces } from './motion-surfaces';
import { motionTiming } from './motion-presets';
import {rememberPaletteOrigin} from './palette-transition';

const controls = 'button, a[href], summary, [role="tab"], [role="switch"], [role="radio"], [role="option"], input[type="checkbox"], input[type="radio"], input[type="range"], select';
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
export function installInteractionFeedback(getSettings: () => AppearanceSettings) {
  const removeSurfaces = installMotionSurfaces();
  const animations = new Set<Animation>();
  let pressed: Element | null = null;
  let released: Element | null = null, releasedAt = 0;
  const motionTarget = (target: EventTarget | null) => {
    if (!(target instanceof Element)) return null;
    const element = target.closest(controls);
    if (!element || element.matches(':disabled') || element.closest('.monaco-editor, [inert], [aria-disabled="true"], .google-provider-icon, .profile-google-link, [data-motion-ignore]')) return null;
    return element.closest('.choice-card') ?? element;
  };
  const pointerDown = (event: PointerEvent) => {
    if (!event.isPrimary || event.button !== 0) return;
    pressed = motionTarget(event.target);
    if (pressed) surfaceMotion(pressed, 'press');
  };
  const pointerUp = (event: PointerEvent) => {
    if (!pressed) return;
    const element = pressed; pressed = null;
    if (motionTarget(event.target) === element) {
      surfaceMotion(element, 'release'); released = element; releasedAt = performance.now();
    } else stopSurfaceMotion(element);
  };
  const cancelPress = () => { if (pressed) stopSurfaceMotion(pressed); pressed = null; };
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
    element = element.closest('.choice-card') ?? element;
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
  document.addEventListener('pointerup', pointerUp, true);
  document.addEventListener('pointercancel', cancelPress, true);
  window.addEventListener('blur', cancelPress);
  const visibility = () => { if (document.hidden) removeAnimations(); };
  document.addEventListener('visibilitychange', visibility);
  return () => {
    document.removeEventListener('click', handle, true); document.removeEventListener('change', handle, true);
    document.removeEventListener('pointerdown', pointerDown, true); document.removeEventListener('pointerup', pointerUp, true);
    document.removeEventListener('pointercancel', cancelPress, true); window.removeEventListener('blur', cancelPress);
    document.removeEventListener('visibilitychange', visibility);
    observe.disconnect(); removeSurfaces(); removeAnimations(); layer?.remove();
  };
}

import { playSound, prepareSound, type InterfaceSound } from '../audio/interface-sounds';
import type { AppearanceSettings } from './settings';
import { stopSurfaceMotion, surfaceMotion } from './motion';
import { installMotionSurfaces } from './motion-surfaces';
import { motionTiming } from './motion-presets';
import { installTypingMotion } from './typing-motion';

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
  const removeTyping = installTypingMotion(getSettings);
  const animations = new Set<Animation>();
  let layer: HTMLDivElement | undefined;
  const reserveAnimation = () => {
    while (animations.size >= 12) {
      const oldest = animations.values().next().value;
      oldest?.cancel(); if (oldest) animations.delete(oldest);
    }
  };
  const removeAnimations = () => {
    stopSurfaceMotion();
    for (const animation of animations) animation.cancel();
    animations.clear(); layer?.replaceChildren();
  };
  const stamp = () => [document.documentElement.dataset.motion, document.documentElement.dataset.motionLevel, document.documentElement.dataset.motionStyle, document.documentElement.dataset.motionSpeed, document.documentElement.dataset.theme, document.documentElement.dataset.accent].join(':');
  let mode = stamp();
  const observe = new MutationObserver(() => {
    const next = stamp();
    if (next !== mode || document.documentElement.dataset.motion === 'off') removeAnimations();
    mode = next;
  });
  observe.observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion', 'data-motion-level', 'data-motion-style', 'data-motion-speed', 'data-theme', 'data-accent'] });
  function animate(element: Element, event: MouseEvent, settings: AppearanceSettings) {
    const deselected = element.matches('input[type="checkbox"]') && !(element as HTMLInputElement).checked;
    element = element.closest('.choice-card') ?? element;
    if (deselected) stopSurfaceMotion(element);
    if (!settings.motion || window.matchMedia('(prefers-reduced-motion: reduce)').matches || typeof element.animate !== 'function') return;
    const rich = settings.motionLevel === 'rich', minimal = settings.motionLevel === 'minimal';
    const timing = motionTiming(settings.motionLevel, settings.motionStyle, settings.motionSpeed);
    if (!deselected && element.matches('.choice-card, [aria-pressed], [role="tab"], [role="radio"], [role="option"], [aria-current="step"]')) {
      surfaceMotion(element.closest('.theme-option, .interface-font-card, .accent-option, .skill-card') ?? element, 'select');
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
    const position = event.detail === 0 ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : { x: event.clientX, y: event.clientY };
    for (let index = 0; index < (rich ? 2 : 1); index++) {
      reserveAnimation();
      const ring = document.createElement('span'); ring.className = 'interaction-feedback-ring';
      ring.style.left = position.x + 'px'; ring.style.top = position.y + 'px'; layer.append(ring);
      const animation = ring.animate([
        { transform: 'translate(-50%, -50%) scale(.3)', opacity: 0.65 },
        { transform: 'translate(-50%, -50%) scale(' + (rich ? 4 : 2.5) + ')', opacity: 0 },
      ], { duration: timing.duration, delay: index * 40, easing: timing.easing, fill: 'both' });
      animations.add(animation);
      const finished = () => { ring.remove(); animations.delete(animation); };
      void animation.finished.then(finished, finished);
    }
  }
  function handle(event: Event) {
    if (!event.isTrusted || !(event.target instanceof Element) || document.hidden) return;
    const element = event.target.closest(controls);
    if (!element || element.closest('.monaco-editor, [inert], [aria-disabled="true"]') || element.matches(':disabled')) return;
    if (event.type === 'change' && !element.matches('select, input[type="range"]')) return;
    const settings = getSettings();
    if (settings.sounds.enabled && settings.sounds.interactions && !element.closest('[data-sound-preview]')) void prepareSound(settings.sounds).then(ready => { if (ready) playSound(feedbackKind(element)); });
    if (event instanceof MouseEvent) animate(element, event, settings);
  }
  document.addEventListener('click', handle, true); document.addEventListener('change', handle, true);
  const visibility = () => { if (document.hidden) removeAnimations(); };
  document.addEventListener('visibilitychange', visibility);
  return () => {
    document.removeEventListener('click', handle, true); document.removeEventListener('change', handle, true);
    document.removeEventListener('visibilitychange', visibility);
    observe.disconnect(); removeTyping(); removeSurfaces(); removeAnimations(); layer?.remove();
  };
}

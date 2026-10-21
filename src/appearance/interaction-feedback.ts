import { playSound, prepareSound, type InterfaceSound } from '../audio/interface-sounds';
import type { AppearanceSettings } from './settings';
import { stopSurfaceMotion, surfaceMotion } from './motion';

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
  const stamp = () => [document.documentElement.dataset.motion, document.documentElement.dataset.motionLevel, document.documentElement.dataset.theme, document.documentElement.dataset.accent].join(':');
  let mode = stamp();
  const observe = new MutationObserver(() => {
    const next = stamp();
    if (next !== mode || document.documentElement.dataset.motion === 'off') removeAnimations();
    mode = next;
  });
  observe.observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion', 'data-motion-level', 'data-theme', 'data-accent'] });
  function animate(element: Element, event: MouseEvent, settings: AppearanceSettings) {
    const deselected = element.matches('input[type="checkbox"]') && !(element as HTMLInputElement).checked;
    element = element.closest('.choice-card') ?? element;
    if (deselected) stopSurfaceMotion(element);
    if (!settings.motion || window.matchMedia('(prefers-reduced-motion: reduce)').matches || typeof element.animate !== 'function') return;
    const rich = settings.motionLevel === 'rich', minimal = settings.motionLevel === 'minimal';
    reserveAnimation();
    const pulse = element.animate([{ filter: 'brightness(1)' }, { filter: 'brightness(1.14)' }, { filter: 'brightness(1)' }], { duration: minimal ? 100 : 180 });
    animations.add(pulse); void pulse.finished.then(() => animations.delete(pulse), () => animations.delete(pulse));
    if (minimal) return;
    if (!deselected && element.matches('.choice-card, [aria-pressed], [role="tab"], [role="radio"], [role="option"], [aria-current="step"]')) {
      surfaceMotion(element.closest('.theme-option, .interface-font-card, .accent-option, .skill-card') ?? element, 'select');
    }
    if (!layer) {
      layer = document.createElement('div'); layer.className = 'interaction-feedback-layer';
      layer.setAttribute('aria-hidden', 'true'); document.body.append(layer);
    }
    const rect = element.getBoundingClientRect();
    const position = event.detail === 0 ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : { x: event.clientX, y: event.clientY };
    for (let index = 0; index < (rich ? 2 : 1); index++) {
      reserveAnimation();
      const ring = document.createElement('span'); ring.className = 'interaction-feedback-ring';
      ring.style.left = position.x + 'px'; ring.style.top = position.y + 'px'; layer.append(ring);
      const animation = ring.animate([
        { transform: 'translate(-50%, -50%) scale(.3)', opacity: 0.65 },
        { transform: 'translate(-50%, -50%) scale(' + (rich ? 4 : 2.5) + ')', opacity: 0 },
      ], { duration: rich ? 380 : 260, delay: index * 40, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'both' });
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
    if (settings.sounds.enabled && settings.sounds.interactions) void prepareSound(settings.sounds).then(ready => { if (ready) playSound(feedbackKind(element)); });
    if (event instanceof MouseEvent) animate(element, event, settings);
  }
  document.addEventListener('click', handle, true); document.addEventListener('change', handle, true);
  const visibility = () => { if (document.hidden) removeAnimations(); };
  document.addEventListener('visibilitychange', visibility);
  return () => {
    document.removeEventListener('click', handle, true); document.removeEventListener('change', handle, true);
    document.removeEventListener('visibilitychange', visibility);
    observe.disconnect(); removeAnimations(); layer?.remove();
  };
}

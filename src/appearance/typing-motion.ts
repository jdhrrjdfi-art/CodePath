import type { AppearanceSettings } from './settings';
import { insertedText, typingGlyphs, typingPlan, typingStyle } from './typing-presets';

const cleanups = new Set<() => void>();
export function registerTypingCleanup(cleanup: () => void) { cleanups.add(cleanup); return () => cleanups.delete(cleanup); }
export function cancelTypingMotion() { for (const cleanup of cleanups) cleanup(); }
export function typingEnabled(settings: AppearanceSettings) {
  return settings.motion && typingStyle(settings.typingStyle) !== 'none' && !document.hidden && !matchMedia('(prefers-reduced-motion: reduce)').matches
    && (!document.querySelector('dialog[open]') || typeof HTMLElement.prototype.showPopover === 'function');
}
export function typingLayer() {
  const layer = document.createElement('div');
  layer.className = 'typing-motion-layer'; layer.setAttribute('aria-hidden', 'true'); layer.setAttribute('data-motion-ignore', '');
  const modal = document.querySelector('dialog[open]');
  if (modal) layer.setAttribute('popover', 'manual');
  document.body.append(layer);
  if (modal) layer.showPopover();
  return layer;
}
export function animateTypingGlyph(glyph: HTMLElement, settings: AppearanceSettings) {
  const plan = typingPlan(typingStyle(settings.typingStyle), settings.typingSpeed ?? settings.motionSpeed, settings.motionLevel === 'minimal');
  return glyph.animate(plan.frames, plan.options);
}

type Field = HTMLInputElement | HTMLTextAreaElement;
function editable(target: EventTarget | null): target is Field {
  return (target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement && ['text', 'search', 'email', 'url', 'tel', 'number'].includes(target.type))
    && !target.closest('.monaco-editor, [data-private], [data-typing-motion="off"]') && !target.disabled && !target.readOnly;
}
const fontProperties = ['font-family', 'font-size', 'font-weight', 'font-style', 'font-variant-ligatures', 'font-feature-settings', 'line-height', 'letter-spacing', 'word-spacing', 'text-align', 'text-indent', 'text-transform', 'tab-size', 'direction'] as const;
export function installTypingMotion(getSettings: () => AppearanceSettings) {
  const previous = new WeakMap<Field, string>(), compositions = new WeakMap<Field, { before: string }>();
  let stop: (() => void) | undefined, disposed = false;
  const clear = () => { stop?.(); stop = undefined; };
  const removeCleanup = registerTypingCleanup(clear);
  function paint(field: Field, before: string) {
    clear();
    const settings = getSettings(), next = field.value;
    if (!field.isConnected || !typingEnabled(settings) || next.length > 200_000 || typeof field.animate !== 'function') return;
    const insertion = insertedText(before, next), glyphs = typingGlyphs(insertion.text);
    if (!glyphs.length) return;
    const layer = typingLayer(), clip = document.createElement('div'), mirror = document.createElement('div');
    clip.className = 'typing-field-clip'; mirror.className = 'typing-field-mirror'; layer.append(clip); clip.append(mirror);
    const style = getComputedStyle(field);
    for (const property of fontProperties) mirror.style.setProperty(property, style.getPropertyValue(property));
    mirror.style.color = style.color;
    mirror.style.padding = [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft].join(' ');
    mirror.style.whiteSpace = field instanceof HTMLTextAreaElement && field.wrap !== 'off' ? 'pre-wrap' : 'pre';
    mirror.style.overflowWrap = style.overflowWrap;
    if (field instanceof HTMLInputElement) mirror.style.lineHeight = Math.max(1, field.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)) + 'px';
    let offset = 0;
    const animations: Animation[] = [];
    for (const part of glyphs) {
      const at = insertion.start + part.offset;
      mirror.append(document.createTextNode(next.slice(offset, at)));
      const glyph = document.createElement('span'); glyph.className = 'typing-glyph'; glyph.textContent = part.text;
      mirror.append(glyph); offset = at + part.text.length;
      animations.push(animateTypingGlyph(glyph, settings));
    }
    mirror.append(document.createTextNode(next.slice(offset) + (next.endsWith('\n') ? '\u200b' : '')));
    let frame = 0, finished = false;
    const finish = () => {
      if (finished) return; finished = true;
      cancelAnimationFrame(frame); field.classList.remove('typing-native-masked');
      for (const animation of animations) animation.cancel(); layer.remove();
    };
    stop = finish;
    const position = () => {
      if (finished) return;
      if (disposed || !field.isConnected || !editable(field) || field.value !== next || document.activeElement !== field || !typingEnabled(getSettings())) { clear(); return; }
      const rect = field.getBoundingClientRect();
      Object.assign(clip.style, { left: rect.left + field.clientLeft + 'px', top: rect.top + field.clientTop + 'px', width: field.clientWidth + 'px', height: field.clientHeight + 'px' });
      Object.assign(mirror.style, { width: field.clientWidth + 'px', minHeight: field.clientHeight + 'px', transform: `translate(${-field.scrollLeft}px, ${-field.scrollTop}px)` });
      frame = requestAnimationFrame(position);
    };
    position();
    if (!finished) field.classList.add('typing-native-masked');
    void Promise.allSettled(animations.map(animation => animation.finished)).then(finish);
  }
  const beforeInput = (event: Event) => { if (editable(event.target) && !compositions.has(event.target)) previous.set(event.target, event.target.value); };
  const input = (event: Event) => {
    if (!editable(event.target)) return;
    const field = event.target, before = previous.get(field) ?? '';
    previous.set(field, field.value);
    if (compositions.has(field) || event instanceof InputEvent && (event.isComposing || /^(delete|history)/.test(event.inputType))) { clear(); return; }
    try { paint(field, before); } catch { clear(); }
  };
  const start = (event: Event) => { if (editable(event.target)) { clear(); compositions.set(event.target, { before: event.target.value }); } };
  const end = (event: Event) => {
    if (!editable(event.target)) return;
    const field = event.target, composition = compositions.get(field);
    requestAnimationFrame(() => {
      if (compositions.get(field) !== composition) return;
      compositions.delete(field); previous.set(field, field.value);
      if (!disposed && composition && field.isConnected && document.activeElement === field) {
        try { paint(field, composition.before); } catch { clear(); }
      }
    });
  };
  const focus = (event: Event) => { if (editable(event.target)) previous.set(event.target, event.target.value); };
  const blur = (event: Event) => { clear(); if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) compositions.delete(event.target); };
  const selection = () => { const field = document.activeElement; if (editable(field) && field.selectionStart !== field.selectionEnd) clear(); };
  const visibility = () => { if (document.hidden) cancelTypingMotion(); };
  const observe = new MutationObserver(() => cancelTypingMotion());
  observe.observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion', 'data-motion-level', 'data-motion-speed', 'data-typing-style', 'data-typing-speed', 'data-theme', 'data-accent', 'data-interface-font'] });
  document.addEventListener('focusin', focus, true); document.addEventListener('focusout', blur, true);
  document.addEventListener('beforeinput', beforeInput, true); document.addEventListener('input', input, true);
  document.addEventListener('compositionstart', start, true); document.addEventListener('compositionend', end, true);
  document.addEventListener('selectionchange', selection); document.addEventListener('visibilitychange', visibility);
  window.addEventListener('hashchange', clear); window.addEventListener('resize', clear);
  return () => {
    disposed = true; clear(); observe.disconnect(); removeCleanup();
    document.removeEventListener('focusin', focus, true); document.removeEventListener('focusout', blur, true);
    document.removeEventListener('beforeinput', beforeInput, true); document.removeEventListener('input', input, true);
    document.removeEventListener('compositionstart', start, true); document.removeEventListener('compositionend', end, true);
    document.removeEventListener('selectionchange', selection); document.removeEventListener('visibilitychange', visibility);
    window.removeEventListener('hashchange', clear); window.removeEventListener('resize', clear);
  };
}

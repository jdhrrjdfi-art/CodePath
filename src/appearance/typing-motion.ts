import type { AppearanceSettings } from './settings';
import { insertedText, typingGlyphs, typingPlan, typingStyle } from './typing-presets';
import { isAndroidPreview } from '../platform/environment';

const cleanups = new Set<() => void>();
export function registerTypingCleanup(cleanup: () => void) { cleanups.add(cleanup); return () => cleanups.delete(cleanup); }
export function cancelTypingMotion() { for (const cleanup of cleanups) cleanup(); }
export function typingEnabled(settings: AppearanceSettings) {
  return settings.motion && typingStyle(settings.typingStyle) !== 'none' && !document.hidden && !matchMedia('(prefers-reduced-motion: reduce)').matches;
}
export function typingLayer() {
  const layer = document.createElement('div');
  layer.className = 'typing-motion-layer'; layer.setAttribute('aria-hidden', 'true'); layer.setAttribute('data-motion-ignore', '');
  const modal = document.querySelector('dialog[open]');
  // Keep the overlay in the active top-layer dialog instead of depending on
  // WebView's Popover API, which is missing in some Android System WebViews.
  (modal ?? document.body).append(layer);
  return layer;
}
export function animateTypingGlyph(glyph: HTMLElement, settings: AppearanceSettings, reverse = false) {
  const plan = typingPlan(typingStyle(settings.typingStyle), settings.typingSpeed ?? settings.motionSpeed, settings.motionLevel === 'minimal');
  return glyph.animate(plan.frames, {
    ...plan.options,
    direction: reverse ? 'reverse' : 'normal',
  });
}

type Field = HTMLInputElement | HTMLTextAreaElement;
function editable(target: EventTarget | null): target is Field {
  return (target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement && ['text', 'search', 'email', 'url', 'tel', 'number'].includes(target.type))
    && !target.closest('.monaco-editor, [data-private], [data-typing-motion="off"]') && !target.disabled && !target.readOnly;
}
const fontProperties = ['font-family', 'font-size', 'font-weight', 'font-style', 'font-variant-ligatures', 'font-feature-settings', 'font-kerning', 'font-stretch', 'font-optical-sizing', 'line-height', 'letter-spacing', 'word-spacing', 'text-align', 'text-indent', 'text-transform', 'tab-size', 'direction', 'word-break', 'unicode-bidi'] as const;
function placeFieldInk(layer: HTMLElement, clip: HTMLElement, mirror: HTMLElement, field: Field,
  scrollLeft = field.scrollLeft, scrollTop = field.scrollTop) {
  const bounds = field.getBoundingClientRect(), origin = layer.getBoundingClientRect();
  const layerX = origin.width / (layer.offsetWidth || 1) || 1;
  const layerY = origin.height / (layer.offsetHeight || 1) || 1;
  const rawX = bounds.width / (field.offsetWidth || 1) / layerX;
  const rawY = bounds.height / (field.offsetHeight || 1) / layerY;
  const scaleX = Math.abs(rawX - 1) < .008 ? 1 : rawX;
  const scaleY = Math.abs(rawY - 1) < .024 ? 1 : rawY;
  const clipStyle = {
    left: ((bounds.left - origin.left) / layerX + field.clientLeft * scaleX) + 'px',
    top: ((bounds.top - origin.top) / layerY + field.clientTop * scaleY) + 'px',
    width: (field.clientWidth * scaleX) + 'px',
    height: (field.clientHeight * scaleY) + 'px',
  };
  const mirrorStyle = {
    width: field.clientWidth + 'px', minHeight: field.clientHeight + 'px',
    transform: 'scale(' + scaleX + ',' + scaleY + ') translate(' + -scrollLeft + 'px,' + -scrollTop + 'px)',
  };
  for (const [element, values] of [[clip, clipStyle], [mirror, mirrorStyle]] as const)
    for (const [property, value] of Object.entries(values))
      if (Reflect.get(element.style, property) !== value) Reflect.set(element.style, property, value);
}

export function installTypingMotion(getSettings: () => AppearanceSettings) {
  const previous = new WeakMap<Field, string>(), compositions = new WeakMap<Field, { before: string; displayed?: string }>();
  const selections = new WeakMap<Field, {start: number | null; end: number | null; left: number; top: number}>();
  const removals = new Set<() => void>();
  let stop: (() => void) | undefined, disposed = false;
  let active: { field: Field; value: string; update: (before: string, next: string) => void } | undefined;
  const clearInk = () => { stop?.(); stop = undefined; };
  const clear = () => { clearInk(); for (const finish of [...removals]) finish(); };
  const removeCleanup = registerTypingCleanup(clear);
  function paint(field: Field, before: string) {
    const settings = getSettings(), next = field.value;
    if (!field.isConnected || !typingEnabled(settings) || next.length > 200_000 || typeof field.animate !== 'function') { clear(); return; }
    if (active?.field === field && active.value === before) { active.update(before, next); return; }
    clearInk();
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
    type Ink = { at: number; text: string; node: HTMLSpanElement; placeholder: HTMLSpanElement; animation?: Animation };
    const inks = new Set<Ink>();
    const highlight = typeof Highlight === 'function' && CSS.highlights ? new Highlight() : null;
    const run = highlight ? document.createTextNode('') : null;
    if (run && highlight) {
      mirror.prepend(run);
      CSS.highlights.set('codepath-typing-ink', highlight);
    }
    let value = before;
    let frame = 0, finished = false;
    let layoutDirty = true, layoutWidth = 0;
    field.classList.add('typing-native-masked');
    const finish = () => {
      if (finished) return; finished = true;
      cancelAnimationFrame(frame);
      for (const ink of inks) ink.animation?.cancel();
      inks.clear(); layer.remove();
      if (highlight && CSS.highlights.get('codepath-typing-ink') === highlight) {
        CSS.highlights.delete('codepath-typing-ink');
      }
      field.classList.remove('typing-native-masked');
      if (active?.field === field) active = undefined;
    };
    stop = finish;
    const render = () => {
      layoutDirty = true;
      const ordered = [...inks].sort((a, b) => a.at - b.at);
      const trailing = value.endsWith('\n') ? '\u200b' : '';
      if (run && highlight) {
        // Keep a single shaped text run so the mirror wraps exactly like the field.
        if (run.data !== value + trailing) run.data = value + trailing;
        highlight.clear();
        let anchor = run.nextSibling;
        for (const ink of ordered) {
          const range = new Range();
          range.setStart(run, ink.at);
          range.setEnd(run, ink.at + ink.text.length);
          highlight.add(range);
          if (ink.node !== anchor) mirror.insertBefore(ink.node, anchor);
          anchor = ink.node.nextSibling;
        }
        return;
      }
      const fragment = document.createDocumentFragment();
      let cursor = 0;
      for (const ink of ordered) {
        fragment.append(value.slice(cursor, ink.at), ink.placeholder, ink.node);
        cursor = ink.at + ink.text.length;
      }
      fragment.append(value.slice(cursor) + trailing);
      mirror.replaceChildren(fragment);
    };
    const layout = () => {
      const range = new Range();
      mirror.classList.add('typing-measuring');
      const scale = mirror.getBoundingClientRect();
      const factorX = scale.width / (mirror.offsetWidth || 1) || 1;
      const factorY = scale.height / (mirror.offsetHeight || 1) || 1;
      const positions = [...inks].map(ink => {
        if (run) {
          range.setStart(run, ink.at);
          range.setEnd(run, ink.at + ink.text.length);
        } else range.selectNodeContents(ink.placeholder);
        const box = range.getBoundingClientRect();
        range.selectNodeContents(ink.node);
        const glyph = range.getBoundingClientRect();
        return {
          ink,
          left: (parseFloat(ink.node.style.left) || 0) + (box.left - glyph.left) / factorX,
          top: (parseFloat(ink.node.style.top) || 0) + (box.top - glyph.top) / factorY,
        };
      });
      for (const { ink, left, top } of positions) {
        ink.node.style.left = left + 'px';
        ink.node.style.top = top + 'px';
      }
      mirror.classList.remove('typing-measuring');
      layoutDirty = false;
    };
    const update = (old: string, nextValue: string) => {
      const change = insertedText(old, nextValue), added = typingGlyphs(change.text);
      const removedEnd = change.start + old.length - nextValue.length + change.text.length;
      for (const ink of inks) {
        if (ink.at + ink.text.length <= change.start) continue;
        if (ink.at >= removedEnd) ink.at += nextValue.length-old.length;
        else { inks.delete(ink); ink.animation?.cancel(); ink.node.remove(); }
      }
      value = nextValue;
      if (active) active.value = value;
      const fresh: Ink[] = added.map(part => {
        const node = document.createElement('span'); node.className = 'typing-glyph typing-insert-overlay'; node.textContent = part.text;
        node.style.color = style.color;
        node.style.position = 'absolute';
        node.style.top = node.style.left = '0px';
        const placeholder = document.createElement('span');
        placeholder.style.color = 'transparent';
        placeholder.textContent = part.text;
        const ink = {at: change.start+part.offset, text: part.text, node, placeholder}; inks.add(ink); return ink;
      });
      render();
      for (const ink of fresh) {
        ink.animation = animateTypingGlyph(ink.node, settings);
        void ink.animation.finished.then(() => {
          if (finished || !inks.delete(ink)) return;
          ink.node.remove();
          if (!inks.size) finish(); else render();
        }, () => {});
      }
      if (!inks.size) finish();
      else syncPosition();
    };
    function syncPosition() {
      placeFieldInk(layer, clip, mirror, field);
      if (layoutDirty || layoutWidth !== field.clientWidth) { layoutWidth = field.clientWidth; layout(); }
    }
    active = {field, value, update};
    update(before, next);
    const position = () => {
      if (finished) return;
      if (disposed || !field.isConnected || !editable(field) || field.value !== value || document.activeElement !== field || !typingEnabled(getSettings())) { clear(); return; }
      syncPosition();
      frame = requestAnimationFrame(position);
    };
    position();
  }
  function erase(field: Field, before: string, inputType: string) {
    const settings=getSettings(), snapshot=selections.get(field);
    if (!typingEnabled(settings) || before.length>200_000) return;
    const difference=insertedText(field.value,before), length=before.length-field.value.length;
    if (length<=0) return;
    const at=snapshot?.start!=null ? snapshot.start!==snapshot.end ? snapshot.start : inputType.endsWith('Backward') ? snapshot.start-length : snapshot.start : difference.start;
    const text=before.slice(at,at+length), parts=typingGlyphs(text);
    if (!parts.length) return;
    const layer=typingLayer(),clip=document.createElement('div'),mirror=document.createElement('div');
    clip.className='typing-field-clip';mirror.className='typing-field-mirror';layer.append(clip);clip.append(mirror);
    const style=getComputedStyle(field);
    for (const property of fontProperties) mirror.style.setProperty(property,style.getPropertyValue(property));
    Object.assign(mirror.style,{color:'transparent',padding:[style.paddingTop,style.paddingRight,style.paddingBottom,style.paddingLeft].join(' '),whiteSpace:field instanceof HTMLTextAreaElement&&field.wrap!=='off'?'pre-wrap':'pre',overflowWrap:style.overflowWrap});
    if(field instanceof HTMLInputElement)mirror.style.lineHeight=Math.max(1,field.clientHeight-parseFloat(style.paddingTop)-parseFloat(style.paddingBottom))+'px';
    const animations:Animation[]=[];let offset=0,frame=0,done=false;
    for(const part of parts){
      const index=at+part.offset;mirror.append(document.createTextNode(before.slice(offset,index)));
      const glyph=document.createElement('span');glyph.className='typing-glyph typing-erasing-glyph';glyph.textContent=part.text;glyph.style.color=style.color;
      mirror.append(glyph);offset=index+part.text.length;animations.push(animateTypingGlyph(glyph,settings,true));
    }
    mirror.append(document.createTextNode(before.slice(offset)));
    const finish=()=>{if(done)return;done=true;cancelAnimationFrame(frame);for(const animation of animations)animation.cancel();layer.remove();removals.delete(finish);};
    removals.add(finish);
    const position=()=>{
      if(done)return;
      if(disposed||!field.isConnected||document.activeElement!==field||!typingEnabled(getSettings())){finish();return;}
      placeFieldInk(layer, clip, mirror, field, snapshot?.left, snapshot?.top);
      frame=requestAnimationFrame(position);
    };
    position();void Promise.allSettled(animations.map(animation=>animation.finished)).then(finish);
  }
  const beforeInput = (event: Event) => { if (editable(event.target) && !compositions.has(event.target)) {
    previous.set(event.target,event.target.value);
    selections.set(event.target,{start:event.target.selectionStart,end:event.target.selectionEnd,left:event.target.scrollLeft,top:event.target.scrollTop});
  } };
  const input = (event: Event) => {
    if (!editable(event.target)) return;
    const field = event.target, before = previous.get(field) ?? '';
    previous.set(field, field.value);
    if (event instanceof InputEvent && /^history/.test(event.inputType)) { clear(); return; }
    const composing = compositions.get(field);
    if (composing || event instanceof InputEvent && event.isComposing) {
      if (isAndroidPreview()) {
        if (!composing) compositions.set(field, { before });
        clear();
        return;
      }
      // Android keyboards can keep a whole word in composition until space is pressed.
      // Animate each visible update rather than waiting for that final commit.
      if (composing) composing.displayed = field.value;
      try {
        if (event instanceof InputEvent && /^delete/.test(event.inputType)) erase(field, before, event.inputType);
        paint(field, before);
      } catch { clear(); }
      return;
    }
    try {
      if(event instanceof InputEvent && /^delete/.test(event.inputType)) erase(field,before,event.inputType);
      paint(field, before);
    } catch { clear(); }
  };
  const start = (event: Event) => { if (editable(event.target)) { clear(); compositions.set(event.target, { before: event.target.value }); } };
  const end = (event: Event) => {
    if (!editable(event.target)) return;
    const field = event.target, composition = compositions.get(field);
    requestAnimationFrame(() => {
      if (compositions.get(field) !== composition) return;
      compositions.delete(field); previous.set(field, field.value);
      if (!disposed && composition && field.isConnected && document.activeElement === field) {
        if (composition.displayed !== field.value) {
          try { paint(field, composition.displayed ?? composition.before); } catch { clear(); }
        }
      }
    });
  };
  const focus = (event: Event) => { if (editable(event.target)) previous.set(event.target, event.target.value); };
  const blur = (event: Event) => { clear(); if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) compositions.delete(event.target); };
  const selection = () => { const field = document.activeElement; if (editable(field) && !compositions.has(field) && field.selectionStart !== field.selectionEnd) clear(); };
  const visibility = () => { if (document.hidden) cancelTypingMotion(); };
  const observe = new MutationObserver(records => {
    if (records.some(record => record.attributeName && record.oldValue !== document.documentElement.getAttribute(record.attributeName))) cancelTypingMotion();
  });
  observe.observe(document.documentElement, { attributes: true, attributeOldValue: true, attributeFilter: ['data-motion', 'data-motion-level', 'data-motion-speed', 'data-typing-style', 'data-typing-speed', 'data-theme', 'data-accent', 'data-interface-font'] });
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

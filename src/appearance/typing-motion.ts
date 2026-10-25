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
export function animateTypingGlyph(glyph: HTMLElement, settings: AppearanceSettings, reverse = false) {
  const plan = typingPlan(typingStyle(settings.typingStyle), settings.typingSpeed ?? settings.motionSpeed, settings.motionLevel === 'minimal');
  return glyph.animate(plan.frames, {
    ...plan.options,
    // Reversed ease-in starts erasing quickly rather than lingering on the clear frame.
    ...(reverse ? { duration: Math.max(70, Math.round(plan.options.duration * .35)), easing: 'ease-in' } : {}),
    direction: reverse ? 'reverse' : 'normal',
  });
}

type Field = HTMLInputElement | HTMLTextAreaElement;
function editable(target: EventTarget | null): target is Field {
  return (target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement && ['text', 'search', 'email', 'url', 'tel', 'number'].includes(target.type))
    && !target.closest('.monaco-editor, [data-private], [data-typing-motion="off"]') && !target.disabled && !target.readOnly;
}
const fontProperties = ['font-family', 'font-size', 'font-weight', 'font-style', 'font-variant-ligatures', 'font-feature-settings', 'line-height', 'letter-spacing', 'word-spacing', 'text-align', 'text-indent', 'text-transform', 'tab-size', 'direction'] as const;
export function installTypingMotion(getSettings: () => AppearanceSettings) {
  const previous = new WeakMap<Field, string>(), compositions = new WeakMap<Field, { before: string }>();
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
    type Ink = { at: number; text: string; node: HTMLSpanElement; animation?: Animation };
    const inks = new Set<Ink>();
    let value = before;
    let frame = 0, finished = false;
    const finish = () => {
      if (finished) return; finished = true;
      cancelAnimationFrame(frame); field.classList.remove('typing-native-masked');
      for (const ink of inks) ink.animation?.cancel();
      inks.clear(); layer.remove();
      if (active?.field === field) active = undefined;
    };
    stop = finish;
    const render = () => {
      let offset = 0;
      const nodes: Node[] = [];
      for (const ink of [...inks].sort((a,b) => a.at-b.at)) {
        nodes.push(document.createTextNode(value.slice(offset, ink.at)), ink.node);
        offset = ink.at + ink.text.length;
      }
      nodes.push(document.createTextNode(value.slice(offset) + (value.endsWith('\n') ? '\u200b' : '')));
      mirror.replaceChildren(...nodes);
    };
    const update = (old: string, nextValue: string) => {
      const change = insertedText(old, nextValue), added = typingGlyphs(change.text);
      const removedEnd = change.start + old.length - nextValue.length + change.text.length;
      for (const ink of inks) {
        if (ink.at + ink.text.length <= change.start) continue;
        if (ink.at >= removedEnd) ink.at += nextValue.length-old.length;
        else { inks.delete(ink); ink.animation?.cancel(); }
      }
      value = nextValue;
      if (active) active.value = value;
      const fresh: Ink[] = added.map(part => {
        const node = document.createElement('span'); node.className = 'typing-glyph'; node.textContent = part.text;
        const ink = {at: change.start+part.offset, text: part.text, node}; inks.add(ink); return ink;
      });
      render();
      for (const ink of fresh) {
        ink.animation = animateTypingGlyph(ink.node, settings);
        void ink.animation.finished.then(() => {
          if (finished || !inks.delete(ink)) return;
          if (!inks.size) finish(); else render();
        }, () => {});
      }
      if (!inks.size) finish();
    };
    active = {field, value, update};
    update(before, next);
    const position = () => {
      if (finished) return;
      if (disposed || !field.isConnected || !editable(field) || field.value !== value || document.activeElement !== field || !typingEnabled(getSettings())) { clear(); return; }
      const rect = field.getBoundingClientRect();
      Object.assign(clip.style, { left: rect.left + field.clientLeft + 'px', top: rect.top + field.clientTop + 'px', width: field.clientWidth + 'px', height: field.clientHeight + 'px' });
      Object.assign(mirror.style, { width: field.clientWidth + 'px', minHeight: field.clientHeight + 'px', transform: `translate(${-field.scrollLeft}px, ${-field.scrollTop}px)` });
      frame = requestAnimationFrame(position);
    };
    position();
    if (!finished) field.classList.add('typing-native-masked');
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
      const rect=field.getBoundingClientRect();
      Object.assign(clip.style,{left:rect.left+field.clientLeft+'px',top:rect.top+field.clientTop+'px',width:field.clientWidth+'px',height:field.clientHeight+'px'});
      Object.assign(mirror.style,{width:field.clientWidth+'px',minHeight:field.clientHeight+'px',transform:`translate(${- (snapshot?.left??field.scrollLeft)}px, ${- (snapshot?.top??field.scrollTop)}px)`});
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
    if (compositions.has(field) || event instanceof InputEvent && (event.isComposing || /^history/.test(event.inputType))) { clear(); return; }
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
        try { paint(field, composition.before); } catch { clear(); }
      }
    });
  };
  const focus = (event: Event) => { if (editable(event.target)) previous.set(event.target, event.target.value); };
  const blur = (event: Event) => { clear(); if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) compositions.delete(event.target); };
  const selection = () => { const field = document.activeElement; if (editable(field) && field.selectionStart !== field.selectionEnd) clear(); };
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

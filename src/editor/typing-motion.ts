import type { editor, IDisposable } from 'monaco-editor/editor/editor.api';
import type { AppearanceSettings } from '../appearance/settings';
import { animateTypingGlyph, registerTypingCleanup, typingEnabled, typingLayer } from '../appearance/typing-motion';
import { typingGlyphs } from '../appearance/typing-presets';

let sequence = 0;
export function installEditorTypingMotion(instance: editor.IStandaloneCodeEditor, getSettings: () => AppearanceSettings) {
  let composing = false, disposed = false;
  let pending: editor.IModelContentChange[] = [];
  const batches = new Set<() => void>();
  const removals = new Set<() => void>();
  const stopInsertions = () => { for (const finish of [...batches]) finish(); };
  const stop = () => { stopInsertions(); for (const finish of [...removals]) finish(); };
  type Snapshot = { model: editor.ITextModel; text: string; font: CSSStyleDeclaration; positions: Map<number,{left:number;top:number;height:number}> };
  let snapshot: Snapshot | undefined;
  function capture() {
    const model=instance.getModel(),node=instance.getDomNode(),selection=instance.getSelection();
    snapshot=undefined;
    if(!model||!node||!selection||model.getValueLength()>200_000||!typingEnabled(getSettings()))return;
    const start=model.getOffsetAt(selection.getStartPosition()),end=model.getOffsetAt(selection.getEndPosition());
    const positions:Snapshot['positions']=new Map();
    for(const origin of [Math.max(0,start-64),start,end])for(let offset=origin;offset<=Math.min(model.getValueLength(),origin+64);offset++){
      if(positions.has(offset))continue;
      const position=instance.getScrolledVisiblePosition(model.getPositionAt(offset));if(position)positions.set(offset,position);
    }
    snapshot={model,text:model.getValue(),font:getComputedStyle(node.querySelector('.view-lines')??node),positions};
  }
  function erase(changes: editor.IModelContentChange[], before: Snapshot | undefined) {
    const settings=getSettings(),node=instance.getDomNode();
    if(!before||!node||before.model!==instance.getModel()||!typingEnabled(settings))return;
    const glyphs=changes.filter(change=>change.rangeLength>0&&!change.text).flatMap(change=>typingGlyphs(before.text.slice(change.rangeOffset,change.rangeOffset+change.rangeLength)).map(glyph=>({...glyph,position:before.positions.get(change.rangeOffset+glyph.offset)}))).filter(glyph=>glyph.position);
    if(!glyphs.length)return;
    const layer=typingLayer(),animations:Animation[]=[];let frame=0,done=false;
    const inks=glyphs.map(glyph=>{
      const clip=document.createElement('div');clip.className='typing-code-clip';
      const ink=document.createElement('span');ink.className='typing-glyph typing-code-glyph typing-erasing-glyph';ink.textContent=glyph.text;
      for(const property of ['font-family','font-size','font-weight','font-style','line-height','letter-spacing','color'])ink.style.setProperty(property,before.font.getPropertyValue(property));
      const position=glyph.position!;
      Object.assign(ink.style,{left:position.left+'px',top:position.top+'px',height:position.height+'px'});
      clip.append(ink);layer.append(clip);animations.push(animateTypingGlyph(ink,settings,true));return clip;
    });
    const finish=()=>{if(done)return;done=true;cancelAnimationFrame(frame);for(const animation of animations)animation.cancel();layer.remove();removals.delete(finish);};
    removals.add(finish);
    const position=()=>{
      if(done)return;
      if(disposed||!node.isConnected||before.model!==instance.getModel()||!instance.hasTextFocus()||!typingEnabled(getSettings())){finish();return;}
      const rect=node.getBoundingClientRect(),layout=instance.getLayoutInfo();
      for(const clip of inks)Object.assign(clip.style,{left:rect.left+'px',top:rect.top+'px',width:layout.width+'px',height:layout.height+'px'});
      frame=requestAnimationFrame(position);
    };
    position();void Promise.allSettled(animations.map(animation=>animation.finished)).then(finish);
  }
  const unregister = registerTypingCleanup(stop);
  function paint(changes: editor.IModelContentChange[]) {
    const settings = getSettings(), model = instance.getModel(), node = instance.getDomNode();
    if (disposed || !model || !node || !instance.hasTextFocus() || !typingEnabled(settings)) return;
    let shift = 0;
    const inserted = changes.slice().sort((a, b) => a.rangeOffset - b.rangeOffset).flatMap(change => {
      const start = change.rangeOffset + shift;
      shift += change.text.length - change.rangeLength;
      return typingGlyphs(change.text).map(glyph => ({ ...glyph, offset: start + glyph.offset }));
    }).slice(-32);
    if (!inserted.length) return;
    if (batches.size >= 32) batches.values().next().value?.();
    const collection = instance.createDecorationsCollection();
    const id = 'typing-code-ink-' + sequence++;
    let frame = 0, done = false, layer: HTMLDivElement | undefined;
    const animations: Animation[] = [];
    const finish = () => {
      if (done) return; done = true;
      cancelAnimationFrame(frame);
      for (const animation of animations) animation.cancel();
      collection.clear(); layer?.remove(); batches.delete(finish);
    };
    batches.add(finish);
    try {
      // Create tracked ranges before the next keystroke can move the model offsets.
      collection.set(inserted.map((glyph, index) => {
        const start = model.getPositionAt(glyph.offset), end = model.getPositionAt(glyph.offset + glyph.text.length);
        return { range: { startLineNumber: start.lineNumber, startColumn: start.column, endLineNumber: end.lineNumber, endColumn: end.column },
          options: { inlineClassName: 'typing-code-masked ' + id + '-' + index, inlineClassNameAffectsLetterSpacing: false, stickiness: 1 } };
      }));
      frame = requestAnimationFrame(() => {
        if (done) return;
        if (disposed || model !== instance.getModel() || !instance.hasTextFocus() || !typingEnabled(getSettings())) { finish(); return; }
        try {
          layer = typingLayer(); instance.render(true);
          const font = getComputedStyle(node.querySelector('.view-lines') ?? node);
          const inks = inserted.map((glyph,index) => {
            const clip = document.createElement('div'); clip.className = 'typing-code-clip';
            const ink = document.createElement('span'); ink.className = 'typing-glyph typing-code-glyph'; ink.textContent = glyph.text;
            Object.assign(ink.style, { fontFamily: font.fontFamily, fontSize: font.fontSize, fontWeight: font.fontWeight, fontStyle: font.fontStyle,
              fontFeatureSettings: font.fontFeatureSettings, fontVariationSettings: font.fontVariationSettings,
              lineHeight: font.lineHeight, letterSpacing: font.letterSpacing, color: getComputedStyle(node.querySelector('.' + id + '-' + index) ?? node).color });
            clip.append(ink); layer!.append(clip); return {clip,ink};
          });
          const position = () => {
            if (done) return;
            if (disposed || model !== instance.getModel() || !instance.hasTextFocus() || !typingEnabled(getSettings())) { finish(); return; }
            const rect = node.getBoundingClientRect(), layout = instance.getLayoutInfo();
            for (const [index,{clip,ink}] of inks.entries()) {
              const range = collection.getRange(index);
              if (!range || model.getValueInRange(range) !== inserted[index].text) { finish(); return; }
              const location = instance.getScrolledVisiblePosition({lineNumber:range.startLineNumber,column:range.startColumn});
              clip.style.visibility = location ? 'visible' : 'hidden';
              if (!location) continue;
              Object.assign(clip.style, { left: rect.left + layout.contentLeft + 'px', top: rect.top + 'px', width: layout.contentWidth + 'px', height: layout.height + 'px' });
              Object.assign(ink.style, { left: location.left - layout.contentLeft + 'px', top: location.top + 'px', height: location.height + 'px' });
            }
            frame = requestAnimationFrame(position);
          };
          position(); if (done) return;
          for (const {ink} of inks) animations.push(animateTypingGlyph(ink, settings));
          void Promise.allSettled(animations.map(animation => animation.finished)).then(finish);
        } catch { finish(); }
      });
    } catch { finish(); }
  }
  const subscriptions: IDisposable[] = [
    instance.onDidChangeModelContent(event => {
      const before=snapshot;snapshot=undefined;
      if (event.isFlush || event.isUndoing || event.isRedoing) { stop(); return; }
      if (event.changes.some(change => change.rangeLength > 0)) stopInsertions();
      if(!composing)erase(event.changes,before);
      if (composing) pending = event.changes; else paint(event.changes);
    }),
    instance.onKeyDown(event=>{if(['Backspace','Delete'].includes(event.browserEvent.key))capture();else snapshot=undefined;}),
    instance.onDidCompositionStart(() => { composing = true; pending = []; stop(); }),
    instance.onDidCompositionEnd(() => { composing = false; paint(pending); pending = []; }),
    instance.onDidScrollChange(stop), instance.onDidBlurEditorText(stop), instance.onDidChangeModel(stop), instance.onDidLayoutChange(stop),
    instance.onDidChangeConfiguration(stop),
    instance.onDidChangeCursorSelection(event => { if (!event.selection.isEmpty()) stop(); }),
  ];
  document.addEventListener('scroll', stop, true);
  const captureInput=(event:Event)=>{if(event.type==='cut'||event instanceof InputEvent&&event.inputType.startsWith('delete'))capture();};
  const node=instance.getDomNode();node?.addEventListener('beforeinput',captureInput,true);node?.addEventListener('cut',captureInput,true);
  window.addEventListener('resize', stop);
  subscriptions.push({ dispose: () => { document.removeEventListener('scroll', stop, true); window.removeEventListener('resize', stop);node?.removeEventListener('beforeinput',captureInput,true);node?.removeEventListener('cut',captureInput,true); } });
  const dispose = () => { if (disposed) return; disposed = true; stop(); unregister(); subscriptions.forEach(subscription => subscription.dispose()); };
  subscriptions.push(instance.onDidDispose(dispose));
  return dispose;
}

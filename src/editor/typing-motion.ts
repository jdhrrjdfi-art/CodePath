import type { editor, IDisposable } from 'monaco-editor/editor/editor.api';
import type { AppearanceSettings } from '../appearance/settings';
import { animateTypingGlyph, registerTypingCleanup, typingEnabled, typingLayer } from '../appearance/typing-motion';
import { typingGlyphs } from '../appearance/typing-presets';

let sequence = 0;
export function installEditorTypingMotion(instance: editor.IStandaloneCodeEditor, getSettings: () => AppearanceSettings) {
  let clear: (() => void) | undefined, frame = 0, composing = false, disposed = false;
  let pending: editor.IModelContentChange[] = [];
  const stop = () => { cancelAnimationFrame(frame); clear?.(); clear = undefined; };
  const unregister = registerTypingCleanup(stop);
  function paint(changes: editor.IModelContentChange[]) {
    stop();
    const settings = getSettings(), model = instance.getModel(), node = instance.getDomNode();
    if (disposed || !model || !node || !instance.hasTextFocus() || !typingEnabled(settings)) return;
    let shift = 0;
    const inserted = changes.slice().sort((a, b) => a.rangeOffset - b.rangeOffset).flatMap(change => {
      const start = change.rangeOffset + shift;
      shift += change.text.length - change.rangeLength;
      return typingGlyphs(change.text).map(glyph => ({ ...glyph, offset: start + glyph.offset }));
    }).slice(-32);
    if (!inserted.length) return;
    frame = requestAnimationFrame(() => {
      if (disposed || model !== instance.getModel() || !instance.hasTextFocus() || !typingEnabled(getSettings())) return;
      const collection = instance.createDecorationsCollection();
      const layer = typingLayer(), animations: Animation[] = [];
      const id = 'typing-code-ink-' + sequence++;
      let done = false;
      const finish = () => {
        if (done) return; done = true;
        for (const animation of animations) animation.cancel();
        collection.clear(); layer.remove();
      };
      clear = finish;
      try {
        const rect = node.getBoundingClientRect(), layout = instance.getLayoutInfo();
        const font = getComputedStyle(node.querySelector('.view-lines') ?? node);
        collection.set(inserted.map((glyph, index) => {
          const start = model.getPositionAt(glyph.offset), end = model.getPositionAt(glyph.offset + glyph.text.length);
          return { range: { startLineNumber: start.lineNumber, startColumn: start.column, endLineNumber: end.lineNumber, endColumn: end.column },
            options: { inlineClassName: 'typing-code-masked ' + id + '-' + index, inlineClassNameAffectsLetterSpacing: false } };
        }));
        instance.render(true);
        for (const [index, glyph] of inserted.entries()) {
          const position = instance.getScrolledVisiblePosition(model.getPositionAt(glyph.offset));
          if (!position) continue;
          const clip = document.createElement('div'); clip.className = 'typing-code-clip';
          Object.assign(clip.style, { left: rect.left + layout.contentLeft + 'px', top: rect.top + 'px', width: layout.contentWidth + 'px', height: layout.height + 'px' });
          const ink = document.createElement('span'); ink.className = 'typing-glyph typing-code-glyph'; ink.textContent = glyph.text;
          Object.assign(ink.style, { left: position.left - layout.contentLeft + 'px', top: position.top + 'px', height: position.height + 'px',
            fontFamily: font.fontFamily, fontSize: font.fontSize, fontWeight: font.fontWeight, fontStyle: font.fontStyle,
            fontFeatureSettings: font.fontFeatureSettings, fontVariationSettings: font.fontVariationSettings,
            lineHeight: font.lineHeight, letterSpacing: font.letterSpacing, color: getComputedStyle(node.querySelector('.' + id + '-' + index) ?? node).color });
          clip.append(ink); layer.append(clip);
          animations.push(animateTypingGlyph(ink, settings));
        }
        if (!animations.length) finish();
        else void Promise.allSettled(animations.map(animation => animation.finished)).then(finish);
      } catch { finish(); }
    });
  }
  const subscriptions: IDisposable[] = [
    instance.onDidChangeModelContent(event => {
      stop();
      if (event.isFlush || event.isUndoing || event.isRedoing) return;
      if (composing) pending = event.changes; else paint(event.changes);
    }),
    instance.onDidCompositionStart(() => { composing = true; pending = []; stop(); }),
    instance.onDidCompositionEnd(() => { composing = false; paint(pending); pending = []; }),
    instance.onDidScrollChange(stop), instance.onDidBlurEditorText(stop), instance.onDidChangeModel(stop), instance.onDidLayoutChange(stop),
    instance.onDidChangeConfiguration(stop),
    instance.onDidChangeCursorSelection(event => { if (!event.selection.isEmpty()) stop(); }),
  ];
  document.addEventListener('scroll', stop, true);
  window.addEventListener('resize', stop);
  subscriptions.push({ dispose: () => { document.removeEventListener('scroll', stop, true); window.removeEventListener('resize', stop); } });
  const dispose = () => { if (disposed) return; disposed = true; stop(); unregister(); subscriptions.forEach(subscription => subscription.dispose()); };
  subscriptions.push(instance.onDidDispose(dispose));
  return dispose;
}

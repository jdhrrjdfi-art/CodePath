import { isAndroidPreview } from '../platform/environment';
import { t } from "../i18n/locale";
import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { codeCompletions, completionPrefix } from './completions';
import type { CodeCompletion } from './completions';
import type { editorOptions } from './preferences';
import './mobile-editor.css';
import { pythonSignature } from './python-intelligence';

export function MobileCodeEditor({ language, value, onChange, onRun, options, readOnly = false }: {
  language: string; value: string; onChange: (value: string) => void; onRun?: () => void;
  options: ReturnType<typeof editorOptions>;
  readOnly?: boolean;
}) {
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const mirrorRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const composing = useRef(false);
  const lastSelection = useRef<{start:number;end:number}|undefined>(undefined);
  const helpId = useId();
  // A textarea exposes LF even when the saved draft uses CRLF or CR.
  const textareaValue = value.replace(/\r\n?/g, '\n');
  const savedLineEnding = useRef('\n');
  const initialValue = useRef(textareaValue);
  const [source, setSource] = useState(textareaValue);
  const [suggestions, setSuggestions] = useState<readonly CodeCompletion[]>([]);
  const [selected, setSelected] = useState(0);
  const [popup, setPopup] = useState({ left: 8, top: 48, width: 280, maxHeight: 220 });
  const [signature, setSignature] = useState<ReturnType<typeof pythonSignature>>();
  const latestChange = useRef(onChange);
  latestChange.current = onChange;

  useLayoutEffect(() => {
    const menu = menuRef.current, option = menu?.children[selected] as HTMLElement | undefined;
    if (!menu || !option) return;
    if (option.offsetTop < menu.scrollTop) menu.scrollTop = option.offsetTop;
    if (option.offsetTop + option.offsetHeight > menu.scrollTop + menu.clientHeight) menu.scrollTop = option.offsetTop + option.offsetHeight - menu.clientHeight;
  }, [selected, suggestions]);

  useLayoutEffect(() => {
    // Keep the file's line-ending style even if an edit briefly leaves no newline.
    savedLineEnding.current = value.match(/\r\n?|\n/)?.[0] ?? savedLineEnding.current;
    const input = inputRef.current;
    if (!input || composing.current || input.value === textareaValue) return;
    input.value = textareaValue;
    if (mirrorRef.current) mirrorRef.current.style.transform = 'translate(' + -input.scrollLeft + 'px,' + -input.scrollTop + 'px)';
    setSource(textareaValue);
    setSuggestions([]);
    setSignature(undefined);
  }, [value, textareaValue]);

  const refreshSuggestions = (manual = false) => {
    const input = inputRef.current;
    if (!input || input.selectionStart !== input.selectionEnd) {
      setSuggestions([]);
      setSignature(undefined);
      return;
    }
    const { prefix } = completionPrefix(input.value, input.selectionStart, language);
    const afterDot = input.value[input.selectionStart - 1] === '.';
    setSuggestions(prefix || manual || afterDot ? codeCompletions(language, prefix, input.value, input.selectionStart).slice(0, 8) : []);
    setSignature(language === 'python' ? pythonSignature(input.value, input.selectionStart) : undefined);
    setSelected(0);
    const mirror = document.createElement('div');
    const computed = getComputedStyle(input);
    for (const property of ['box-sizing', 'font-family', 'font-size', 'font-weight', 'font-style', 'font-variant-ligatures', 'line-height', 'letter-spacing', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'tab-size']) {
      mirror.style.setProperty(property, computed.getPropertyValue(property));
    }
    Object.assign(mirror.style, { position: 'absolute', left: '-10000px', top: '0', width: input.clientWidth + 'px',
      whiteSpace: input.wrap === 'off' ? 'pre' : 'pre-wrap', overflowWrap: 'break-word', visibility: 'hidden' });
    mirror.textContent = input.value.slice(0, input.selectionStart);
    const marker = document.createElement('span');
    marker.textContent = input.value.slice(input.selectionStart) || '.';
    mirror.append(marker);
    document.body.append(mirror);
    const left = marker.offsetLeft - input.scrollLeft, top = marker.offsetTop - input.scrollTop;
    mirror.remove();
    const lineHeight = options.lineHeight;
    const bounds = input.getBoundingClientRect();
    const viewport = window.visualViewport;
    const bottom = Math.min(input.clientHeight, (viewport ? viewport.offsetTop + viewport.height : innerHeight) - bounds.top);
    const available = bottom - top - lineHeight - 8;
    const above = available < 140 && top > available;
    const maxHeight = Math.max(44, Math.min(260, above ? top - 8 : available));
    const width = Math.min(360, input.clientWidth - 16);
    setPopup({ left: Math.max(8, Math.min(left, input.clientWidth - width - 8)),
      top: above ? Math.max(0, top - maxHeight) : top + lineHeight, width, maxHeight });
  };
  const publish = (suggest = true) => {
    const input = inputRef.current;
    if (!input) return;
    setSource(input.value);
    lastSelection.current={start:input.selectionStart,end:input.selectionEnd};
    if (input.value !== textareaValue) {
      latestChange.current(savedLineEnding.current === '\n' ? input.value : input.value.replaceAll('\n', savedLineEnding.current));
    }
    if(suggest&&!composing.current)refreshSuggestions();
    else {setSuggestions([]);setSignature(undefined);}
  };
  const insert = (text: string, start: number, end: number, cursor = text.length,
    selectionEnd = cursor, direction: 'forward' | 'backward' | 'none' = 'none') => {
    if (readOnly) return;
    const input = inputRef.current;
    if (!input || composing.current) return;
    input.focus();
    input.setSelectionRange(start, end);
    if (!document.execCommand('insertText', false, text)) input.setRangeText(text, start, end, 'end');
    input.setSelectionRange(start + cursor, start + selectionEnd, direction);
    publish();
    setSuggestions([]);
  };
  const accept = (entry: CodeCompletion) => {
    const input = inputRef.current;
    if (!input) return;
    const apply = () => {
      if (!input.isConnected) return;
      const offset = input.selectionStart;
      let { start } = completionPrefix(input.value, offset, language);
      const suffix = input.value.slice(offset).match(/^[\p{ID_Continue}$]*/u)?.[0].length ?? 0;
      if (language === 'html' && input.value[start - 1] === '<') start -= 1;
      const hasParenthesis = input.value[offset + suffix] === '(' && entry.text.endsWith('()');
      insert(hasParenthesis ? entry.label : entry.text, start, offset + suffix,
        hasParenthesis ? entry.label.length : entry.cursor);
    };
    if (composing.current) {
      input.blur();
      composing.current = false;
      requestAnimationFrame(apply);
    } else apply();
  };
  const indent = () => {
    const input = inputRef.current;
    if (!input || readOnly || composing.current) return;
    const { value: source, selectionStart: start, selectionEnd: end, selectionDirection } = input;
    const pad = ' '.repeat(options.tabSize);
    if (start === end) {
      insert(pad, start, end);
      return;
    }
    // Tab indents the selected lines. A selection ending at column 1
    // belongs to the preceding line, so do not indent the next one.
    const lineStart = source.slice(0, start).lastIndexOf('\n') + 1;
    const editEnd = source[end - 1] === '\n' ? end - 1 : end;
    const block = source.slice(lineStart, editEnd);
    const indented = pad + block.replaceAll('\n', '\n' + pad);
    insert(indented, lineStart, editEnd, start - lineStart + pad.length,
      end - lineStart + indented.length - block.length, selectionDirection);
  };
  const keyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (readOnly) return;
    if (composing.current || event.nativeEvent.isComposing || event.keyCode === 229) return;
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && onRun) {
      event.preventDefault(); onRun();
    } else if (event.ctrlKey && event.code === 'Space') {
      event.preventDefault(); refreshSuggestions(true);
    } else if (event.key === 'Escape') {
      if (suggestions.length || signature) { event.preventDefault(); event.stopPropagation(); }
      setSuggestions([]);
      setSignature(undefined);
    } else if(event.key==='Backspace'||event.key==='Delete'){
      setSuggestions([]);setSignature(undefined);
    } else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && suggestions.length) {
      event.preventDefault();
      setSelected(index => (index + (event.key === 'ArrowDown' ? 1 : suggestions.length - 1)) % suggestions.length);
    } else if (event.key === 'Enter' && !event.shiftKey && suggestions.length) {
      event.preventDefault(); accept(suggestions[selected]);
    } else if (event.key === 'Tab' && !event.shiftKey) {
      event.preventDefault();
      if (suggestions.length) accept(suggestions[selected]); else indent();
    }
  };
  const wrapped = options.wordWrap === 'on';
  return <section className="mobile-code-editor" style={{
    fontFamily: options.fontFamily, fontSize: options.fontSize, lineHeight: options.lineHeight + 'px',
    tabSize: options.tabSize, fontVariantLigatures: options.fontLigatures ? 'normal' : 'none',
  }}>
    <div className="mobile-code-surface" data-line-numbers={options.lineNumbers === 'on'} data-wrap={wrapped}>
      <div className="mobile-code-mirror-clip" aria-hidden="true">
        <div className="mobile-code-mirror" ref={mirrorRef}>
          {source.split('\n').map((line, index) => <div className="mobile-code-line" key={index} data-line={index + 1}>{line || '\u200b'}</div>)}
        </div>
      </div>
      <textarea ref={inputRef} defaultValue={initialValue.current} className="mobile-code-input" readOnly={readOnly}
        aria-label={t("Редактор ") + language} aria-describedby={helpId}
        aria-autocomplete="list" aria-haspopup="listbox" aria-controls={suggestions.length ? helpId + '-list' : undefined}
        aria-activedescendant={suggestions.length ? helpId + '-option-' + selected : undefined}
        autoCapitalize="off" autoCorrect="off" autoComplete="off" spellCheck={false}
        wrap={wrapped ? 'soft' : 'off'} inputMode="text"
        onChange={event=>publish(!/^(delete|history)/.test((event.nativeEvent as InputEvent).inputType??''))} onKeyDown={keyDown}
        onCompositionStart={() => { composing.current = true;setSuggestions([]);setSignature(undefined); }}
        onCompositionEnd={() => { composing.current = false; publish(); }}
        onSelect={event=>{const input=event.currentTarget;if(lastSelection.current?.start!==input.selectionStart||lastSelection.current?.end!==input.selectionEnd){lastSelection.current={start:input.selectionStart,end:input.selectionEnd};setSuggestions([]);setSignature(undefined);}}}
        onBlur={() => { composing.current = false; publish(false); setSuggestions([]); setSignature(undefined); }}
        onScroll={event => {
          if (mirrorRef.current) mirrorRef.current.style.transform = 'translate(' + -event.currentTarget.scrollLeft + 'px,' + -event.currentTarget.scrollTop + 'px)';
          setSuggestions([]);
          setSignature(undefined);
        }}
      />
      {suggestions.length > 0 && <div ref={menuRef} className="mobile-code-completions" id={helpId + '-list'} role="listbox" aria-label={t("Дополнение кода")} style={popup}>
        {suggestions.map((entry, index) => <div key={entry.label} id={helpId + '-option-' + index}
          role="option" aria-selected={selected === index} className="mobile-code-completion"
          onPointerDown={event => event.preventDefault()} onClick={() => accept(entry)}>
          <span className="completion-symbol" aria-hidden="true">{entry.kind === 'variable' ? 'x' : entry.cursor !== undefined ? 'ƒ' : '#'}</span>
          <span><strong>{entry.label}</strong><small>{entry.description}</small></span>
          {selected === index && <span className="completion-enter" aria-hidden="true">↵</span>}
        </div>)}
      </div>}
      {signature && !suggestions.length && <div className="mobile-code-completions mobile-code-signature" style={popup} role="status">
        <strong>{signature.label}</strong><span>{t(signature.description)}</span>
      </div>}
    </div>
    <div className="mobile-code-suggestions" role="group" aria-label={t("Подсказки по коду")}>
      <button type="button" onPointerDown={event => event.preventDefault()} onClick={indent} aria-label={t("Вставить отступ")}>Tab</button>
      {isAndroidPreview() && !readOnly && ['()', '[]', '{}', '"', ':', '=', ','].map(symbol =>
        <button key={symbol} type="button" onPointerDown={event=>event.preventDefault()} onClick={()=>{
          const input=inputRef.current;
          if (!input) return;
          const {selectionStart:start,selectionEnd:end}=input;
          const selected=input.value.slice(start,end);
          if (symbol.length===2) insert(symbol[0]+selected+symbol[1],start,end,1,1+selected.length);
          else insert(symbol,start,end);
        }}>{symbol}</button>)}
      <span id={helpId} className={isAndroidPreview() ? 'sr-only' : undefined}>{t("Подсказки: Enter или касание · Ctrl+Space")}</span>
    </div>
  </section>;
}

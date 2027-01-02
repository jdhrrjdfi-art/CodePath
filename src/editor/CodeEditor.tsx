import { t } from "../i18n/locale";
import { editorOptions } from './preferences';
import { accentPalettes, appearanceSettings } from '../appearance/settings';
import { editorTheme } from './themes';
import Editor, { loader } from '@monaco-editor/react';
import * as monaco from 'monaco-editor/editor/editor.api';
// Register services before any editor creates its contribution instances.
import 'monaco-editor/editor/contrib/codelens/browser/codeLensCache.js';
import 'monaco-editor/editor/common/services/treeViewsDndService.js';
import 'monaco-editor/editor/contrib/suggest/browser/suggestController.js';
import 'monaco-editor/editor/contrib/parameterHints/browser/parameterHints.js';
import 'monaco-editor/editor/contrib/hover/browser/hoverContribution.js';
import { getTypeScriptWorker } from 'monaco-editor/languages/features/typescript/register.js';

export async function compileScratchScript(source:string) {
  const model = monaco.editor.createModel(source, 'typescript', monaco.Uri.parse('file:///'+crypto.randomUUID()+'.ts'));
  try {
    const worker = await (await getTypeScriptWorker())(model.uri);
    const diagnostics = await worker.getSyntacticDiagnostics(model.uri.toString());
    if(diagnostics.length) throw new Error(String(diagnostics[0].messageText));
    const output = await worker.getEmitOutput(model.uri.toString());
    const js = output.outputFiles.find(file => file.name.endsWith('.js'));
    if(!js) throw new Error(t('Ошибка программы'));
    return js.text;
  } finally { model.dispose(); }
}
import 'monaco-editor/languages/features/html/register.js';
import 'monaco-editor/languages/features/css/register.js';
import 'monaco-editor/languages/features/json/register.js';
import 'monaco-editor/languages/definitions/html/register.js';
import 'monaco-editor/languages/definitions/css/register.js';
import 'monaco-editor/languages/definitions/javascript/register.js';
import 'monaco-editor/languages/definitions/python/register.js';
import 'monaco-editor/languages/definitions/typescript/register.js';
import 'monaco-editor/languages/definitions/cpp/register.js';
import 'monaco-editor/languages/definitions/scala/register.js';
import 'monaco-editor/languages/definitions/clojure/register.js';
import 'monaco-editor/languages/definitions/perl/register.js';
import 'monaco-editor/languages/definitions/sql/register.js';
import 'monaco-editor/languages/definitions/fsharp/register.js';
import EditorWorker from 'monaco-editor/editor/editor.worker.js?worker';
import TypeScriptWorker from 'monaco-editor/languages/features/typescript/ts.worker.js?worker';
import HtmlWorker from 'monaco-editor/languages/features/html/html.worker.js?worker';
import CssWorker from 'monaco-editor/languages/features/css/css.worker.js?worker';
import JsonWorker from 'monaco-editor/languages/features/json/json.worker.js?worker';
import { useEffect, useRef, useState } from 'react';
import type { CodeFiles, FileName } from '../domain/types';
import { useLearning } from '../state/learning-context';
import { Loading } from '../components/ui';
import { MobileCodeEditor } from './MobileCodeEditor';
import './register-completions';
import { usesNativeCodeInput } from './platform';
import type { SourceDiagnostic } from '../runtime/python/diagnostics';

self.MonacoEnvironment = { getWorker: (_moduleId, label) => {
  if (label === 'javascript' || label === 'typescript') return new TypeScriptWorker();
  if (label === 'html' || label === 'handlebars' || label === 'razor') return new HtmlWorker();
  if (label === 'css' || label === 'scss' || label === 'less') return new CssWorker();
  if (label === 'json') return new JsonWorker();
  return new EditorWorker();
} };
loader.config({ monaco });
for (const theme of ['dark', 'light'] as const) for (const accent of Object.keys(accentPalettes) as (keyof typeof accentPalettes)[]) {
  monaco.editor.defineTheme('codepath-' + theme + '-' + accent, editorTheme(theme, accent));
}

export default function CodeEditor({ files, file, id, onChange, onRun }: { files: CodeFiles; file: FileName; id: string; onChange: (value: string) => void; onRun: () => void }) {
  const name = file === 'javascript' ? 'script.js' : file === 'css' ? 'style.css' : 'index.html';
  return <SourceEditor path={id + '/' + name} language={file} value={files[file]} onChange={onChange} onRun={onRun} />;
}

export function SourceEditor({ path, language, value, onChange, onRun, readOnly = false, compact = false, diagnostics = [] }: { path: string; language: string; value: string; onChange: (value: string) => void; onRun?: () => void; readOnly?: boolean; compact?: boolean; diagnostics?: SourceDiagnostic[] }) {
  const { profile } = useLearning();
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [systemDark, setSystemDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => { const media = window.matchMedia('(prefers-reduced-motion: reduce)'); const changed = () => setReducedMotion(media.matches); media.addEventListener('change', changed); return () => media.removeEventListener('change', changed); }, []);
  useEffect(() => { const media = window.matchMedia('(prefers-color-scheme: dark)'); const changed = () => setSystemDark(media.matches); media.addEventListener('change', changed); return () => media.removeEventListener('change', changed); }, []);
  const appearance = appearanceSettings(profile.settings.appearance), options = editorOptions(profile.settings);
  const effectiveTheme = profile.settings.theme === 'system' ? (systemDark ? 'dark' : 'light') : profile.settings.theme;
  const themeName = 'codepath-' + effectiveTheme + '-' + appearance.accent + (appearance.customAccent ? '-' + appearance.customAccent.slice(1) : '');
  useEffect(() => {
    monaco.editor.defineTheme(themeName, editorTheme(effectiveTheme, appearance.accent, appearance.customAccent));
    monaco.editor.setTheme(themeName);
  }, [themeName, effectiveTheme, appearance.accent, appearance.customAccent]);
  const compactHeight = Math.min(420, Math.max(126, (value.split('\n').length + 1) * Math.round(options.fontSize * 1.55) + 28));
  useEffect(() => {
    let active = true;
    void document.fonts.load(options.fontSize + 'px ' + options.fontFamily).then(() => { if (active) monaco.editor.remeasureFonts(); }).catch(() => {});
    return () => { active = false; };
  }, [options.fontFamily, options.fontSize]);
  const runRef = useRef(onRun);
  const model = useRef<monaco.editor.ITextModel | null>(null);
  const diagnosticRef = useRef(diagnostics); diagnosticRef.current = diagnostics;
  function mark(items: SourceDiagnostic[]) {
    if (model.current && !model.current.isDisposed()) monaco.editor.setModelMarkers(model.current, 'codepath-python', items.map(item => ({ startLineNumber: item.line, endLineNumber: item.line, startColumn: item.column, endColumn: item.column + 1, message: item.message, severity: monaco.MarkerSeverity.Error })));
  }
  function adoptModel(next: monaco.editor.ITextModel | null) {
    model.current = next;
    // New files target the shared Linux runtimes. Existing/imported source
    // keeps its own line endings and is never rewritten here.
    if (next?.getValueLength() === 0) next.setEOL(monaco.editor.EndOfLineSequence.LF);
    mark(diagnosticRef.current);
  }
  useEffect(() => { mark(diagnostics); }, [diagnostics, path]);
  useEffect(() => () => { mark([]); model.current = null; }, [path]);
  runRef.current = onRun;
  if (usesNativeCodeInput()) return <MobileCodeEditor key={path} language={language} value={value} onChange={onChange} onRun={onRun} options={options} readOnly={readOnly} />;
  return <Editor
    height={compact ? compactHeight : '100%'}
    path={path}
    language={language}
    value={value}
    theme={themeName}
    loading={<Loading text={t("Загружаем редактор…")} />}
    onChange={(nextValue) => {
      // Monaco can switch models before React replaces the previous callback.
      // Never save the new model's content through the previous file's handler.
      if(model.current?.uri.toString()!==monaco.Uri.parse(path).toString())return;
      onChange(nextValue ?? '');
    }}
    onMount={(editor) => { adoptModel(editor.getModel()); editor.onDidChangeModel(() => adoptModel(editor.getModel())); void document.fonts.ready.then(() => monaco.editor.remeasureFonts()); if (runRef.current) editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => runRef.current?.()); }}
    options={{
      ...options,
      readOnly,
      scrollBeyondLastLine: false, 
      padding: { top: compact ? 12 : 22, bottom: compact ? 12 : 22 }, lineNumbersMinChars: compact ? 2 : 3, folding: false,
      automaticLayout: true, insertSpaces: true,
      overviewRulerLanes: 0, hideCursorInOverviewRuler: true,
      roundedSelection: true, contextmenu: false,
      quickSuggestions: { other: true, comments: false, strings: false }, quickSuggestionsDelay: 80,
      wordBasedSuggestions: 'currentDocument', suggestOnTriggerCharacters: true,
      acceptSuggestionOnEnter: 'on', tabCompletion: 'on', snippetSuggestions: 'inline',
      suggestSelection: 'first', fixedOverflowWidgets: true,
      suggest: { showStatusBar: true, preview: false },
      parameterHints: { enabled: true, cycle: true }, hover: { enabled: 'on' },
      cursorBlinking: reducedMotion ? 'solid' : options.cursorBlinking,
      ariaLabel: t("Редактор ") + language, accessibilitySupport: 'auto',
      scrollbar: { verticalScrollbarSize: 6, horizontalScrollbarSize: 6 },
    }}
  />;
}

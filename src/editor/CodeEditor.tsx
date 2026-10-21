import { editorOptions } from './preferences';
import { accentPalettes, appearanceSettings } from '../appearance/settings';
import { editorTheme } from './themes';
import Editor, { loader } from '@monaco-editor/react';
import * as monaco from 'monaco-editor/editor/editor.api';
import 'monaco-editor/languages/definitions/html/register.js';
import 'monaco-editor/languages/definitions/css/register.js';
import 'monaco-editor/languages/definitions/javascript/register.js';
import 'monaco-editor/languages/definitions/python/register.js';
import 'monaco-editor/languages/definitions/typescript/register.js';
import 'monaco-editor/languages/definitions/cpp/register.js';
import EditorWorker from 'monaco-editor/editor/editor.worker.js?worker';
import { useEffect, useRef, useState } from 'react';
import type { CodeFiles, FileName } from '../domain/types';
import { useLearning } from '../state/learning-context';
import { Loading } from '../components/ui';

self.MonacoEnvironment = { getWorker: () => new EditorWorker() };
loader.config({ monaco });
for (const theme of ['dark', 'light'] as const) for (const accent of Object.keys(accentPalettes) as (keyof typeof accentPalettes)[]) {
  monaco.editor.defineTheme('codepath-' + theme + '-' + accent, editorTheme(theme, accent));
}

export default function CodeEditor({ files, file, id, onChange, onRun }: { files: CodeFiles; file: FileName; id: string; onChange: (value: string) => void; onRun: () => void }) {
  const name = file === 'javascript' ? 'script.js' : file === 'css' ? 'style.css' : 'index.html';
  return <SourceEditor path={id + '/' + name} language={file} value={files[file]} onChange={onChange} onRun={onRun} />;
}

export function SourceEditor({ path, language, value, onChange, onRun }: { path: string; language: string; value: string; onChange: (value: string) => void; onRun?: () => void }) {
  const { profile } = useLearning();
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => { const media = window.matchMedia('(prefers-reduced-motion: reduce)'); const changed = () => setReducedMotion(media.matches); media.addEventListener('change', changed); return () => media.removeEventListener('change', changed); }, []);
  const appearance = appearanceSettings(profile.settings.appearance), options = editorOptions(profile.settings);
  useEffect(() => {
    let active = true;
    void document.fonts.load(options.fontSize + 'px ' + options.fontFamily).then(() => { if (active) monaco.editor.remeasureFonts(); }).catch(() => {});
    return () => { active = false; };
  }, [options.fontFamily, options.fontSize]);
  const runRef = useRef(onRun);
  runRef.current = onRun;
  return <Editor
    path={path}
    language={language}
    value={value}
    theme={'codepath-' + profile.settings.theme + '-' + appearance.accent}
    loading={<Loading text="Загружаем редактор…" />}
    onChange={(value) => onChange(value ?? '')}
    onMount={(editor) => { void document.fonts.ready.then(() => monaco.editor.remeasureFonts()); if (runRef.current) editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => runRef.current?.()); }}
    options={{
      ...options,
      scrollBeyondLastLine: false, 
      padding: { top: 22, bottom: 22 }, lineNumbersMinChars: 3, folding: false,
      automaticLayout: true, insertSpaces: true,
      overviewRulerLanes: 0, hideCursorInOverviewRuler: true,
      roundedSelection: true, contextmenu: false, quickSuggestions: false,
      cursorBlinking: reducedMotion ? 'solid' : options.cursorBlinking,
      ariaLabel: 'Редактор ' + language, accessibilitySupport: 'on',
      scrollbar: { verticalScrollbarSize: 6, horizontalScrollbarSize: 6 },
    }}
  />;
}

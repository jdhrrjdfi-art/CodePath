import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ScreenBlock, ScreenFacts } from '../domain/ui-screen';
import type { CodeFiles, FileName } from '../domain/types';
import { miniappFiles } from '../domain/ui-screen';
import { useSourceDraft } from '../editor/useSourceDraft';
import { loadDraft, saveDraft } from '../storage/database';
import { useLearning } from '../state/learning-context';
import { useRuntime } from '../runtime/useRuntime';
import { PythonSession } from '../runtime/python/session';
import { checkInterfaceStyles, decodePythonTrace, expectedScreenOutput, pythonTraceSource, scopedInterfaceCss, type PythonTrace } from '../learning/screen-runtime';
import { interfaceChecks, interfaceSelectors } from '../content/interface-css.mjs';
import { useScreenExecution } from './ScreenExecution';
import { RuntimePreview } from './RuntimePreview';
import { EditorSettingsAccess } from './EditorSettings';
import { Button, Loading } from './ui';
import { t } from '../i18n/locale';
const SourceEditor = lazy(() => import('../editor/CodeEditor').then(module => ({ default: module.SourceEditor })));
const FilesEditor = lazy(() => import('../editor/CodeEditor'));

interface BlockProps { block: ScreenBlock; screenId: string; rootId: string; styleReset: number; onCss: (id: string, css: string) => void; onFact: (kind: keyof ScreenFacts, passed?: boolean) => void }

export function ScreenBlockContent(props: BlockProps) {
  switch (props.block.type) {
    case 'text': return <p className="screen-prose">{props.block.text}</p>;
    case 'editor': return <PythonBlock {...props} />;
    case 'console': return <ConsoleBlock {...props} />;
    case 'tests': return <TestsBlock {...props} />;
    case 'quiz': return <QuizBlock {...props} />;
    case 'chart': return <ChartBlock {...props} />;
    case 'diagram': return <DiagramBlock {...props} />;
    case 'trace': return <TraceBlock {...props} />;
    case 'miniapp': return <MiniAppBlock {...props} />;
    case 'interface': return <InterfaceBlock {...props} />;
  }
}

function PythonBlock({ block, screenId }: BlockProps) {
  const draft = useSourceDraft('python', 'screen:' + screenId + ':' + block.id, block.code);
  const execution = useScreenExecution();
  useLayoutEffect(() => { if (draft.loaded) execution.register(block.id, draft.source); }, [draft.loaded, draft.source, block.id, execution.register]);
  return <>
    <p className="screen-prose">{block.text}</p>
    <div className="editor-toolbar"><span className="python-file">main.py</span><EditorSettingsAccess /></div>
    <div className="screen-code-editor"><Suspense fallback={<Loading />}>{draft.loaded ? <SourceEditor path={'screen/' + screenId + '/' + block.id + '/main.py'} language="python" value={draft.source} onChange={draft.update} onRun={() => void execution.run(block.id)} /> : <Loading />}</Suspense></div>
    <p className="screen-save" role="status">{draft.status}</p>
    <div className="action-group"><Button data-feedback="run" className="screen-action" disabled={!draft.loaded || execution.busy} onClick={() => void execution.run(block.id)}>{t('Запустить')}</Button>{execution.busy && <Button variant="secondary" className="screen-action" onClick={execution.stop}>{t('Остановить')}</Button>}</div>
  </>;
}

function ConsoleBlock({ block }: BlockProps) {
  const { runs } = useScreenExecution(), result = runs[block.target];
  return <>
    {result?.stale && <p role="status">{t('Код изменён. Здесь результат предыдущего запуска.')}</p>}
    {result?.phase === 'loading' || result?.phase === 'running' ? <Loading text={t('Python выполняет код…')} /> : <div role="log" aria-label={block.title}><pre>{result?.execution ? result.execution.stdout || t('Выполнение без вывода.') : t('Запусти связанный редактор, чтобы увидеть вывод.')}</pre>{result?.execution?.error && <p role="alert">{result.execution.error}</p>}</div>}
  </>;
}

function TestsBlock({ block }: BlockProps) {
  const { run, runs, busy } = useScreenExecution(), result = runs[block.target];
  const current = result?.expected?.join('\n') === block.items.join('\n') && !result?.stale;
  const [solution, setSolution] = useState(false);
  return <>
    <p>{block.text || t('Проверяется настоящий вывод Python, включая пробелы и переводы строк.')}</p>
    <p>{t('Ожидаемый вывод:')}</p><pre>{expectedScreenOutput(block.items)}</pre>
    <Button data-feedback="check" className="screen-action" disabled={busy} onClick={() => void run(block.target, block.items)}>{t('Проверить код')}</Button>
    {current && result?.passed !== undefined && <div role="status" className={result.passed ? 'test-success' : 'dynamic-feedback'}>{result.passed ? t('Вывод совпал с условием.') : t('Проверка не пройдена. Сравни ожидаемый вывод с консолью.')}</div>}
    <details onToggle={event => { if (event.currentTarget.open) setSolution(true); }}><summary>{t('Эталонное решение')}</summary>{solution && <><pre>{block.code}</pre><p>{t('Это пример решения. Совпадение вывода не доказывает владение всем навыком.')}</p></>}</details>
  </>;
}

function QuizBlock({ block, onFact }: BlockProps) {
  const [selected, setSelected] = useState<number[]>([]), [answer, setAnswer] = useState<boolean | null>(null);
  const multiple = block.values.length > 1;
  return <>
    <p>{block.text}</p><p className="screen-save">{t('Самопроверка по ключу автора экрана. Это не независимая оценка навыка.')}</p>
    <fieldset className="screen-quiz"><legend>{t(multiple ? 'Выбери все подходящие ответы' : 'Выбери один ответ')}</legend>{block.items.map((item, index) => <label key={index}><input type={multiple ? 'checkbox' : 'radio'} name={block.id} checked={selected.includes(index)} onChange={() => { setAnswer(null); setSelected(multiple ? selected.includes(index) ? selected.filter(value => value !== index) : [...selected, index] : [index]); }} /><span>{item}</span></label>)}</fieldset>
    <Button data-feedback="check" className="screen-action" disabled={!selected.length} onClick={() => { const passed = selected.length === block.values.length && selected.every(value => block.values.includes(value)); setAnswer(passed); if (passed) onFact('quizMatches'); }}>{t('Проверить ответ')}</Button>
    {answer !== null && <p role="status">{t(answer ? 'Ответ совпал с ключом автора.' : 'Ответ отличается от ключа. Вернись к объяснению и попробуй ещё раз.')}</p>}
  </>;
}

function DiagramBlock({ block }: BlockProps) {
  const [step, setStep] = useState(0);
  return <><p>{block.text}</p><p className="screen-save">{t('Это учебная схема. Переходы выбираешь ты; они не имитируют выполнение кода.')}</p>
    <ol className="screen-diagram">{block.items.map((item, index) => <li key={index}><button type="button" aria-current={step === index ? 'step' : undefined} onClick={() => setStep(index)}><span>{index + 1}</span>{item}</button></li>)}</ol>
    <div className="action-group"><Button variant="secondary" className="screen-action" disabled={!step} onClick={() => setStep(step - 1)}>{t('Предыдущий шаг')}</Button><Button className="screen-action" disabled={step >= block.items.length - 1} onClick={() => setStep(step + 1)}>{t('Следующий шаг')}</Button></div>
  </>;
}

function ChartBlock({ block }: BlockProps) {
  const [values, setValues] = useState(block.values);
  const minimum = Math.min(0, ...values), maximum = Math.max(1, ...values), range = maximum - minimum;
  const y = (value: number) => 180 - (value - minimum) / range * 150;
  const width = 440 / values.length;
  return <><p>{block.text}</p>
    <svg className="screen-chart" viewBox="0 0 480 230" role="img" aria-label={block.title}><line x1="20" x2="460" y1={y(0)} y2={y(0)} stroke="currentColor" />{values.map((value, index) => <g key={index}><rect x={24 + index * width} y={Math.min(y(0),y(value))} width={Math.max(3,width - 12)} height={Math.max(1, Math.abs(y(0) - y(value)))} rx="3" fill="var(--accent)" /><text x={24 + index * width} y={Math.max(15,Math.min(y(0),y(value)) - 6)} fill="currentColor">{value}</text><text x={24 + index * width} y="212" fill="currentColor">{index + 1}</text></g>)}</svg>
    <div className="screen-chart-values">{block.items.map((label, index) => <label key={index}><span>{index + 1}. {label}</span><input type="number" min={-1000000} max={1000000} step="any" aria-label={t('Значение: ') + label} value={values[index]} onChange={event => { const next = Number(event.target.value); if (Number.isFinite(next) && Math.abs(next) <= 1000000) setValues(values.map((value, position) => position === index ? next : value)); }} /></label>)}</div>
  </>;
}

function TraceBlock({ block, screenId }: BlockProps) {
  const draft = useSourceDraft('python', 'screen:' + screenId + ':' + block.id, block.code);
  const [trace, setTrace] = useState<PythonTrace | null>(null), [step, setStep] = useState(0), [busy, setBusy] = useState(false), [error, setError] = useState(''), [playing, setPlaying] = useState(false);
  const [recordedSource, setRecordedSource] = useState('');
  const session = useRef<PythonSession | null>(null), mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; session.current?.dispose(); }; }, []);
  useEffect(() => { setTrace(null); setPlaying(false); }, [draft.source]);
  useEffect(() => {
    if (!playing || !trace) return;
    const timer = setInterval(() => setStep(current => { if (current >= trace.steps.length - 1) { setPlaying(false); return current; } return current + 1; }), 900);
    return () => clearInterval(timer);
  }, [playing, trace]);
  async function record() {
    if (session.current || !draft.loaded) return;
    setBusy(true); setError(''); setTrace(null); setPlaying(false);
    const runner = new PythonSession(); session.current = runner;
    const source = draft.source;
    try {
      const marker = '__cp_trace_' + crypto.randomUUID() + '__';
      const execution = await runner.run(pythonTraceSource(source, marker), () => {});
      if (mounted.current) { setTrace(decodePythonTrace(execution, marker, source.split('\n').length)); setRecordedSource(source); setStep(0); }
    } catch (problem) { if (mounted.current) setError((problem as Error).message); }
    finally { runner.dispose(); if (session.current === runner) session.current = null; if (mounted.current) setBusy(false); }
  }
  const current = trace?.steps[step];
  return <>
    <p>{block.text}</p><details><summary>{t('Код пошагового выполнения')}</summary><div className="screen-code-editor"><Suspense fallback={<Loading />}>{draft.loaded && <SourceEditor path={'screen/' + screenId + '/' + block.id + '/trace.py'} language="python" value={draft.source} onChange={draft.update} />}</Suspense></div><p role="status">{draft.status}</p></details>
    <div className="action-group"><Button data-feedback="run" className="screen-action" disabled={busy || !draft.loaded} onClick={() => void record()}>{t('Записать выполнение Python')}</Button>{busy && <Button variant="secondary" className="screen-action" onClick={() => session.current?.dispose()}>{t('Остановить')}</Button>}</div>
    {busy && <Loading text={t('Python выполняет код…')} />}{error && <p role="alert">{error}</p>}
    {trace && current && <div className="screen-trace">
      {recordedSource !== draft.source && <p role="status">{t('Код изменён. Здесь результат предыдущего запуска.')}</p>}
      <div className="action-group"><Button variant="secondary" className="screen-action" disabled={!step} onClick={() => { setPlaying(false); setStep(step - 1); }}>{t('Предыдущий шаг')}</Button><Button className="screen-action" disabled={step >= trace.steps.length - 1} onClick={() => { setPlaying(false); setStep(step + 1); }}>{t('Следующий шаг')}</Button><Button variant="ghost" className="screen-action" onClick={() => { if (step >= trace.steps.length - 1) setStep(0); setPlaying(!playing); }}>{t(playing ? 'Пауза' : 'Воспроизвести')}</Button></div>
      <p role="status">{t('Шаг ')}{step + 1} / {trace.steps.length}{' · '}{t(current.event === 'return' ? 'Состояние при выходе, строка ' : 'Состояние перед строкой ')}{current.line}</p>
      <pre className="screen-trace-code">{recordedSource.split('\n').map((line, index) => <span key={index} className={index + 1 === current.line ? 'current' : ''}>{index + 1}. {line}{'\n'}</span>)}</pre>
      <h4>{t('Переменные и объекты Python')}</h4><p className="screen-save">{t('ID получен через id() в этом запуске. Это идентификатор объекта, а не карта физической памяти.')}</p>
      <p className="screen-save">{t('Показано до 8 переменных и до 6 элементов объекта. Длинные значения сокращены с многоточием.')}</p>
      {current.variables.length ? <div className="screen-variable-table"><table><thead><tr><th>{t('Имя')}</th><th>{t('Тип')}</th><th>{t('Значение')}</th><th>{t('Объект и элементы')}</th></tr></thead><tbody>{current.variables.map(variable => <tr key={variable.name}><th scope="row"><code>{variable.name}</code></th><td>{variable.type}</td><td><code>{variable.value}</code></td><td><span>#{variable.objectId}</span>{variable.children.map((child, index) => <div key={index}><code>[{child.label}] → {child.value}</code><span> #{child.objectId}</span></div>)}</td></tr>)}</tbody></table></div> : <p>{t('На этом шаге переменные ещё не созданы.')}</p>}
      {trace.stdout && <details><summary>{t('Вывод программы')}</summary><pre>{trace.stdout}</pre></details>}
      {trace.error && <p role="alert">{trace.error}</p>}{trace.truncated && <p>{t('Запись ограничена 120 шагами и размером данных. Показана только сохранённая часть выполнения.')}</p>}
    </div>}
  </>;
}

function MiniAppBlock({ block, screenId }: BlockProps) {
  const { notifyStorageError } = useLearning();
  const [files, setFiles] = useState<CodeFiles | null>(null), [file, setFile] = useState<FileName>('html'), [error, setError] = useState(''), [status, setStatus] = useState('');
  const runtime = useRuntime(() => {}), revision = useRef(0), id = 'screen:' + screenId + ':' + block.id;
  const starter = useRef(miniappFiles(block));
  useEffect(() => {
    let active = true;
    void loadDraft(id).then(saved => {
      if (!active) return;
      if (saved && !['html','css','javascript'].every(key => typeof saved[key as FileName] === 'string')) { setError(t('Не удалось прочитать файлы мини-приложения. Сохранённый код не изменён.')); return; }
      const initial = saved ?? starter.current;
      setFiles(initial); runtime.run(initial);
    }).catch(() => { if (active) { setError(t('Не удалось прочитать файлы мини-приложения. Сохранённый код не изменён.')); notifyStorageError(); } });
    return () => { active = false; };
  }, [id, runtime.run, notifyStorageError]);
  function edit(source: string) {
    if (!files) return;
    const next = { ...files, [file]: source }, current = ++revision.current;
    setFiles(next); runtime.invalidate(); setStatus(t('Сохраняем…'));
    void saveDraft(id, next).then(() => { if (revision.current === current) setStatus(t('Все изменения сохранены')); }).catch(() => { if (revision.current === current) setStatus(t('Не удалось сохранить')); notifyStorageError(); });
  }
  return <><p>{block.text}</p>{error && <p role="alert">{error}</p>}
    {files && <>
      <div className="action-group"><Button data-feedback="run" className="screen-action" onClick={() => runtime.run(files)}>{t('Запустить мини-приложение')}</Button></div>
      <details className="screen-miniapp-code"><summary>{t('Код мини-приложения')}</summary><div className="screen-file-buttons" role="group" aria-label={t('Файлы мини-приложения')}>{(['html','css','javascript'] as const).map(name => <button type="button" className="screen-action" key={name} aria-pressed={file === name} onClick={() => setFile(name)}>{name === 'html' ? 'index.html' : name === 'css' ? 'style.css' : 'script.js'}</button>)}</div><div className="screen-code-editor"><Suspense fallback={<Loading />}><FilesEditor id={id} file={file} files={files} onChange={edit} onRun={() => runtime.run(files)} /></Suspense></div><p role="status">{status}</p></details>
      <div className="screen-miniapp-preview"><RuntimePreview runtime={runtime} onRun={() => runtime.run(files)} /></div>
    </>}
  </>;
}

function InterfaceBlock({ block, screenId, rootId, onCss, onFact, styleReset }: BlockProps) {
  const draft = useSourceDraft('css', 'screen:' + screenId + ':' + block.id, block.code);
  const applied = useSourceDraft('css', 'screen:' + screenId + ':' + block.id + ':applied', '');
  const [error, setError] = useState(''), [result, setResult] = useState<ReturnType<typeof checkInterfaceStyles> | null>(null);
  const lastReset = useRef(styleReset);
  const checks = block.items.length ? interfaceChecks(block.items) : [{ selector: '.screen-action', property: 'border-radius', value: block.values[0] + 'px' }, { selector: '.screen-title', property: 'font-size', value: block.values[1] + 'px' }];
  const apply = useCallback((source: string) => { const css = scopedInterfaceCss(source, rootId); onCss(block.id, css); }, [rootId, onCss, block.id]);
  useEffect(() => {
    if (!applied.loaded || !applied.source) return;
    try { apply(applied.source); } catch { /* Invalid stored CSS remains private and cannot escape this screen. */ }
  }, [applied.loaded, applied.source, apply]);
  useEffect(() => {
    if (!applied.loaded || lastReset.current === styleReset) return;
    lastReset.current = styleReset; applied.update(''); onCss(block.id,''); setResult(null); setError('');
  }, [styleReset, applied.loaded, applied.update, onCss, block.id]);
  function check() {
    setResult(null); setError('');
    try {
      apply(draft.source);
      applied.update(draft.source);
      requestAnimationFrame(() => {
        const root = document.getElementById(rootId);
        if (!root) { setError(t('Учебный экран недоступен для проверки.')); return; }
        const rows = checkInterfaceStyles(root,checks), passed = rows.every(row=>row.passed);
        setResult(rows);
        onFact('checks', passed);
      });
    } catch (problem) { setError((problem as Error).message); }
  }
  return <>
    <p>{block.text}</p><ul>{checks.map(check=><li key={check.selector + check.property}><code>{check.selector} · {check.property}: {check.value}</code></li>)}</ul>
    <p className="screen-save">{t('Ты меняешь настоящий учебный экран CodePath. Стиль других страниц не меняется. Кнопка сброса над экраном отменит стиль и сохранит твой код.')}</p>
    <details><summary>{t('Селекторы и свойства для практики')}</summary><ul>{interfaceSelectors.map(selector=><li key={selector}><code>{selector}</code></li>)}</ul><p>{t('Можно менять цвета через #rrggbb и var(--accent), шрифт, выравнивание, границы, отступы и сетку. Размеры задаются в px; grid-template-columns — через 1fr, 1fr 1fr или 1fr 1fr 1fr. Для общего размещения карточек используй grid-column: auto.')}</p></details>
    <div className="screen-code-editor"><Suspense fallback={<Loading />}>{draft.loaded && <SourceEditor path={'screen/' + screenId + '/' + block.id + '/interface.css'} language="css" value={draft.source} onChange={source => { draft.update(source); setResult(null); }} />}</Suspense></div>
    <p role="status">{draft.status}</p><Button data-feedback="check" className="screen-action" disabled={!draft.loaded} onClick={check}>{t('Применить и проверить CSS')}</Button>
    {error && <p role="alert">{error}</p>}{result && <div role="status"><p>{t(result.every(row=>row.passed) ? 'Стиль применён, проверка пройдена.' : 'Стиль применён, но значения пока отличаются.')}</p><ul>{result.map(row=><li key={row.selector+row.property}>{row.passed?'✓':'✗'} <code>{row.selector} · {row.property}</code>: {row.actual} / {row.expected}</li>)}</ul></div>}
  </>;
}

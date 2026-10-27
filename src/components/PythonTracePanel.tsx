import { useEffect, useRef, useState } from 'react';
import { PythonSession } from '../runtime/python/session';
import type { PythonRunOptions } from '../runtime/python/project-options';
import { decodePythonTrace, pythonTraceSource, type PythonTrace } from '../learning/screen-runtime';
import { Button } from './ui';

export function PythonTracePanel({ source, options = {}, disabled = false }: { source: string; options?: PythonRunOptions; disabled?: boolean }) {
  const [trace, setTrace] = useState<PythonTrace | null>(null), [index, setIndex] = useState(0), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const active = useRef<PythonSession | null>(null), generation = useRef(0);
  const signature = JSON.stringify(options);
  useEffect(() => { generation.current++; active.current?.dispose(); active.current = null; setBusy(false); setTrace(null); setError(''); }, [source, signature]);
  useEffect(() => () => { generation.current++; active.current?.dispose(); }, []);
  async function record() {
    const current = ++generation.current, session = new PythonSession();
    active.current?.dispose(); active.current = session; setBusy(true); setTrace(null); setError('');
    const marker = '__cp_trace_' + crypto.randomUUID() + '__';
    try {
      const execution = await session.run(pythonTraceSource(source, marker, options.filename), () => {}, options);
      if (current === generation.current) { setTrace(decodePythonTrace(execution, marker, source.split('\n').length)); setIndex(0); }
    } catch (problem) { if (current === generation.current) setError((problem as Error).message); }
    finally { session.dispose(); if (current === generation.current) { active.current = null; setBusy(false); } }
  }
  const step = trace?.steps[index];
  return <details className="python-debugger"><summary>Пошаговое выполнение Python</summary>
    <p>Запиши реальное выполнение, затем переходи между состояниями перед строкой и при выходе из функции. Запуск отдельный; показана запись, а не остановленный процесс.</p>
    <Button variant="secondary" disabled={disabled || busy} onClick={() => void record()}>Записать выполнение</Button>
    {busy && <Button variant="secondary" onClick={() => active.current?.stop()}>Остановить запись</Button>}
    {busy && <p role="status">Python выполняет программу…</p>}{error && <p role="alert">{error}</p>}
    {trace && step && <div className="trace-record">
      <div className="workspace-actions"><Button variant="secondary" disabled={!index} onClick={() => setIndex(index - 1)}>Предыдущий шаг</Button><span role="status">Шаг {index + 1} из {trace.steps.length} · строка {step.line} · {step.event === 'line' ? 'перед выполнением' : 'выход из функции'}</span><Button variant="secondary" disabled={index === trace.steps.length - 1} onClick={() => setIndex(index + 1)}>Следующий шаг</Button></div>
      <pre aria-label="Текущая строка Python">{source.split('\n')[step.line - 1]}</pre>
      <table><caption>Переменные текущего шага</caption><thead><tr><th>Имя</th><th>Тип</th><th>Значение</th></tr></thead><tbody>{step.variables.map(variable => <tr key={variable.name}><th scope="row">{variable.name}</th><td>{variable.type}</td><td><code>{variable.value}</code>{variable.children.map((child, i) => <div key={i}><code>[{child.label}] = {child.value}</code></div>)}</td></tr>)}</tbody></table>
      {!step.variables.length && <p>Переменные ещё не созданы.</p>}
      <p>До 120 шагов, 8 переменных и 6 элементов объекта; длинные значения сокращаются. Трассируется текущий файл.</p>
      {trace.stdout && <pre aria-label="Вывод пошагового запуска">{trace.stdout}</pre>}{trace.error && <p role="alert">{trace.error}</p>}{trace.truncated && <p>Достигнут предел записи. Показана сохранённая часть выполнения.</p>}
    </div>}
  </details>;
}

import { useCallback, useEffect, useRef, useState } from 'react';
import type { CodeFiles, LessonTest, TestResult } from '../domain/types';
import { buildDocument, isRuntimeReport } from './document';
import { explainRuntimeError } from './explainError';

export interface ConsoleEntry { level: 'log' | 'warn' | 'error'; message: string }
export function useRuntime(onChecked: (results: TestResult[]) => void) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const activeRun = useRef('');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const callback = useRef(onChecked);
  callback.current = onChecked;
  const testIds = useRef<string[]>([]);
  const errors = useRef<string[]>([]);
  const [document, setDocument] = useState('');
  const [status, setStatus] = useState<'idle' | 'running' | 'ready' | 'error'>('idle');
  const [logs, setLogs] = useState<ConsoleEntry[]>([]);
  const [results, setResults] = useState<TestResult[]>([]);

  useEffect(() => {
    function receive(event: MessageEvent) {
      if (event.source !== frameRef.current?.contentWindow || !isRuntimeReport(event.data, activeRun.current)) return;
      const report = event.data;
      if (report.kind === 'console') {
        const entry: ConsoleEntry = { level: report.level === 'warn' || report.level === 'error' ? report.level : 'log', message: report.message!.slice(0, 2000) };
        setLogs((previous) => [...previous, entry].slice(-100));
      }
      if (report.kind === 'error') {
        errors.current.push(report.message!);
        const explanation = explainRuntimeError(report.message!);
        const entries: ConsoleEntry[] = [{ level: 'error', message: report.message!.slice(0, 2000) }];
        if (explanation) entries.push({ level: 'warn', message: explanation });
        setLogs((previous) => [...previous, ...entries].slice(-100));
        setStatus('error');
      }
      if (report.kind === 'ready' && !testIds.current.length) { clearTimeout(timer.current); setStatus(errors.current.length ? 'error' : 'ready'); }
      if (report.kind === 'results' && testIds.current.length) {
        const reported = report.results!;
        if (reported.length !== testIds.current.length || !reported.every((result, index) => result.id === testIds.current[index])) return;
        clearTimeout(timer.current);
        const checked = errors.current.length ? [...reported, { id: 'runtime-error', passed: false, message: 'Сначала исправьте ошибку JavaScript в консоли.' }] : reported;
        testIds.current = [];
        setResults(checked);
        setStatus(errors.current.length ? 'error' : 'ready');
        callback.current(checked);
      }
    }
    window.addEventListener('message', receive);
    return () => { window.removeEventListener('message', receive); clearTimeout(timer.current); };
  }, []);

  const run = useCallback((files: CodeFiles, tests: LessonTest[] = []) => {
    clearTimeout(timer.current);
    const runId = crypto.randomUUID();
    activeRun.current = runId;
    testIds.current = tests.map((test) => test.id);
    errors.current = [];
    setLogs([]);
    setResults([]);
    setStatus('running');
    setDocument(buildDocument(files, tests, runId, crypto.randomUUID()));
    timer.current = setTimeout(() => {
      activeRun.current = '';
      setStatus('error');
      setLogs((previous) => [...previous, { level: 'error', message: 'Среда не ответила за 5 секунд. Проверьте код и запустите снова.' }]);
    }, 5000);
  }, []);

  const invalidate = useCallback(() => {
    activeRun.current = '';
    clearTimeout(timer.current);
    setResults([]);
    setStatus('idle');
  }, []);
  return { frameRef, document, status, logs, results, run, invalidate };
}

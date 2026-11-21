import { useCallback, useEffect, useRef, useState } from 'react';
import type { ConsoleExecution, ExecutionPhase } from '../contracts';
import type { OutputTest } from '../../domain/python';
import type { TestResult } from '../../domain/types';
import { PythonSession } from './session';
import { checkOutput } from '../../learning/check-output';
import type { PythonRunOptions } from './project-options';

export function usePython(onChecked: (results: TestResult[]) => void) {
  const [phase, setPhase] = useState<ExecutionPhase>('idle');
  const [execution, setExecution] = useState<ConsoleExecution | null>(null);
  const [results, setResults] = useState<TestResult[]>([]);
  const session = useRef<PythonSession | null>(null);
  const generation = useRef(0);
  const checked = useRef(onChecked);
  checked.current = onChecked;
  const busy = phase === 'loading' || phase === 'running';

  useEffect(() => () => { generation.current++; session.current?.dispose(); }, []);

  const invalidate = useCallback(() => {
    generation.current++;
    session.current?.stop();
    setPhase('idle');
    setExecution(null);
    setResults([]);
  }, []);

  async function run(code: string, tests: readonly OutputTest[] = [], options: PythonRunOptions = {}) {
    const current = ++generation.current;
    session.current?.dispose();
    session.current = new PythonSession();
    setExecution(null);
    setResults([]);
    let started = false;
    let result: ConsoleExecution;
    try {
      result = await session.current.run(code, (next) => {
        if (next === 'running') started = true;
        if (generation.current === current) setPhase(next);
      }, options);
    } catch {
      session.current?.dispose();
      result = { status: 'error', stdout: '', stderr: '', error: 'Браузер не смог создать исполнитель. Проверьте поддержку WebAssembly, Worker и MessageChannel.', durationMs: 0 };
    }
    if (generation.current !== current) return;
    setExecution(result);
    setPhase(result.status);
    if (tests.length && started && result.status !== 'stopped') {
      const outputResults = checkOutput(result, tests);
      setResults(outputResults);
      checked.current(outputResults);
    }
  }

  return { phase, execution, results, busy, run, invalidate, stop: () => session.current?.stop() };
}

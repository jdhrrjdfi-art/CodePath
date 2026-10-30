import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { ConsoleExecution, ExecutionPhase } from '../runtime/contracts';
import { PythonSession } from '../runtime/python/session';
import { screenOutputPassed } from '../learning/screen-runtime';

export interface ScreenRun { phase: ExecutionPhase; execution?: ConsoleExecution; passed?: boolean; expected?: string[]; stale?: boolean }
interface ScreenExecutionState {
  runs: Record<string, ScreenRun>;
  busy: boolean;
  register: (id: string, source: string) => void;
  run: (id: string, expected?: string[]) => Promise<void>;
  stop: () => void;
}
const Context = createContext<ScreenExecutionState | null>(null);
export function useScreenExecution() { const context = useContext(Context); if (!context) throw new Error('Нет рабочего места экрана'); return context; }
export function ScreenExecutionProvider({ children, onCheck }: { children: ReactNode; onCheck: (passed: boolean) => void }) {
  const [runs, setRuns] = useState<Record<string, ScreenRun>>({});
  const [busy, setBusy] = useState(false);
  const sources = useRef(new Map<string, string>());
  const active = useRef<PythonSession | null>(null);
  const mounted = useRef(true);
  const checked = useRef(onCheck); checked.current = onCheck;
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; active.current?.dispose(); }; }, []);
  const register = useCallback((id: string, source: string) => {
    const previous = sources.current.get(id); sources.current.set(id, source);
    if (previous !== source) setRuns(runs => runs[id]?.execution && !runs[id].stale ? { ...runs, [id]: { ...runs[id], stale: true } } : runs);
  }, []);
  const run = useCallback(async (id: string, expected?: string[]) => {
    if (active.current || !sources.current.has(id)) return;
    const session = new PythonSession(); active.current = session;
    const source = sources.current.get(id)!;
    setBusy(true); setRuns(previous => ({ ...previous, [id]: { phase: 'loading' } }));
    try {
      const execution = await session.run(source, phase => { if (mounted.current) setRuns(previous => ({ ...previous, [id]: { phase } })); });
      if (!mounted.current) return;
      const passed = expected ? screenOutputPassed(execution, expected) : undefined;
      setRuns(previous => ({ ...previous, [id]: { phase: execution.status, execution, passed, expected, stale: sources.current.get(id) !== source } }));
      if (passed !== undefined && execution.status !== 'stopped') checked.current(passed);
    } catch (problem) {
      if (mounted.current) setRuns(previous => ({ ...previous, [id]: { phase: 'error', execution: { status: 'error', stdout: '', stderr: '', error: (problem as Error).message, durationMs: 0 } } }));
    } finally { session.dispose(); if (active.current === session) active.current = null; if (mounted.current) setBusy(false); }
  }, []);
  return <Context.Provider value={{ runs, busy, register, run, stop: () => active.current?.dispose() }}>{children}</Context.Provider>;
}

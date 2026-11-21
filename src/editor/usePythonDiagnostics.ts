import { useEffect, useRef, useState } from 'react';
import { PythonSession } from '../runtime/python/session';
import { decodeDiagnostics, pythonSyntaxSource, type SourceDiagnostic } from '../runtime/python/diagnostics';
export function usePythonDiagnostics(files: Record<string, string>) {
  const [diagnostics, setDiagnostics] = useState<SourceDiagnostic[]>([]), [status, setStatus] = useState(''), [busy, setBusy] = useState(false);
  const active = useRef<PythonSession | null>(null), generation = useRef(0);
  const signature = JSON.stringify(files);
  useEffect(() => { generation.current++; active.current?.dispose(); active.current = null; setBusy(false); setDiagnostics([]); setStatus(''); }, [signature]);
  useEffect(() => () => { generation.current++; active.current?.dispose(); }, []);
  async function check() {
    active.current?.dispose();
    const session = new PythonSession(), current = ++generation.current;
    active.current = session; setBusy(true); setStatus('Проверяем синтаксис Python…');
    try {
      const result = await session.run(pythonSyntaxSource(Object.keys(files).filter(path => path.endsWith('.py'))), () => {}, { files });
      if (current !== generation.current) return;
      if (result.status !== 'success') throw new Error(result.error ?? 'Диагностика не завершена.');
      const found = decodeDiagnostics(result.stdout, files); setDiagnostics(found); setStatus(found.length ? 'Найдены ошибки синтаксиса: ' + found.length : 'Ошибок синтаксиса нет. Это не проверка правильности решения.');
    } catch (error) { if (current === generation.current) setStatus((error as Error).message); }
    finally { session.dispose(); if (current === generation.current) { active.current = null; setBusy(false); } }
  }
  return { diagnostics, status, busy, check };
}

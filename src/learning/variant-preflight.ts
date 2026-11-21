import { buildVariantExercise, variantFingerprint } from '../content/exercise-templates.mjs';
import { variantContentFingerprint, variantPreflightCases, validatePreflightReceipt } from '../content/variant-cases.mjs';
import { PythonSession } from '../runtime/python/session';
import { pythonGradingSource, decodeGradingExecution } from './python-grading';
import { assessExercise } from './exercise-feedback';
import type { PythonExercise } from '../domain/python';
import type { PreflightReceipt, VariantSpec } from '../domain/variants';
import type { ConsoleExecution, ExecutionPhase } from '../runtime/contracts';

interface PreflightSession { run: (code: string, onPhase: (phase: ExecutionPhase) => void) => Promise<ConsoleExecution>; dispose: () => void }
export async function preflightVariant(spec: VariantSpec, options: { signal: AbortSignal; onProgress?: (done: number, total: number) => void; createSession?: () => PreflightSession }): Promise<PreflightReceipt> {
  const signal = AbortSignal.any([options.signal, AbortSignal.timeout(90000)]);
  const exercise = buildVariantExercise(spec, 'preflight') as PythonExercise;
  const cases = variantPreflightCases(spec) as { id: string; code: string; expected: boolean }[];
  const results: PreflightReceipt['cases'] = [];
  for (const [index, test] of cases.entries()) {
    signal.throwIfAborted();
    options.onProgress?.(index + 1, cases.length);
    const session = options.createSession?.() ?? new PythonSession();
    let abort: (() => void) | undefined;
    try {
      const execution = await Promise.race([
        session.run(pythonGradingSource(test.code), () => {}, {internalAsync:true}),
        new Promise<never>((_, reject) => {
          abort = () => { session.dispose(); reject(new DOMException('Проверка задания отменена', 'AbortError')); };
          signal.addEventListener('abort', abort, { once: true });
          if (signal.aborted) abort();
        }),
      ]);
      signal.throwIfAborted();
      const decoded = decodeGradingExecution(execution);
      if (!decoded.valid || !['success','error'].includes(decoded.execution.status)) throw new Error('Python не смог проверить новое задание. Оно не опубликовано, прежняя работа сохранена.');
      const assessment = assessExercise(exercise, { lessonId: 'preflight', exerciseId: exercise.id, practiceVersion: 1, code: test.code, goal: exercise.prompt,
        expected: { kind: exercise.rule.kind, printCalls: exercise.printCalls }, execution: decoded.execution, features: decoded.features, printCalls: decoded.printCalls, problem: decoded.problem, help: { hintLevel: 0 } });
      const passed = decoded.execution.status === 'success' && assessment.results.every(check => check.passed);
      if (passed !== test.expected) throw new Error('Новое задание не прошло проверку эталона и ошибочного решения. Оно не опубликовано, прежняя работа сохранена.');
      results.push({ id: test.id, code: test.code, expected: test.expected, actualPassed: passed, protocolValid: true, executionStatus: decoded.execution.status as 'success' | 'error',
        checks: assessment.results.map(check => ({ id: check.id, passed: check.passed })) });
    } finally {
      if (abort) signal.removeEventListener('abort', abort);
      session.dispose();
    }
  }
  signal.throwIfAborted();
  return validatePreflightReceipt(spec, { version: 1, graderVersion: 2, runtime: 'pyodide', checkedAt: new Date().toISOString(),
    specFingerprint: variantFingerprint(spec), contentFingerprint: variantContentFingerprint(spec), cases: results }) as PreflightReceipt;
}

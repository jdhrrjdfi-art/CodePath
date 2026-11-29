import { formulaCases } from '../content/dynamic-contract.mjs';
import { outputCases } from '../content/output-practice.mjs';
import { codeActivity } from '../content/dynamic-activities.mjs';
import { PythonSession } from '../runtime/python/session';
import { preflightServerMaterial } from './server-practice';
import type { DynamicMaterial, FormulaCheck, FormulaPractice, OutputPractice, PythonPractice, GeneratedMaterial } from '../domain/dynamic';
import type { ConsoleExecution, ExecutionPhase } from '../runtime/contracts';

interface FormulaSession { run: (code: string, phase: (phase: ExecutionPhase) => void) => Promise<ConsoleExecution>; dispose: () => void }
interface RuntimeOptions { signal: AbortSignal; createSession?: () => FormulaSession; phase?: (phase: ExecutionPhase) => void }
const pythonString = (value: string) => JSON.stringify(value).replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029');
export function formulaSource(code: string, spec: FormulaPractice, marker: string) {
  return [
    'import json as __cp_json',
    '__cp_namespace = {}',
    'exec(compile(' + pythonString(code) + ', "main.py", "exec"), __cp_namespace)',
    '__cp_solve = __cp_namespace.get("solve")',
    'if not callable(__cp_solve):',
    '    raise ValueError("Define a function named solve.")',
    '__cp_values = []',
    'for __cp_args in ' + JSON.stringify(formulaCases(spec).map(test => test.input)) + ':',
    '    __cp_value = __cp_solve(*__cp_args)',
    '    if type(__cp_value) not in (int, float) or not (-1000000000 <= __cp_value <= 1000000000) or int(__cp_value) != __cp_value:',
    '        raise ValueError("solve must return a finite whole number, not print it.")',
    '    __cp_values.append(int(__cp_value))',
    'print(' + pythonString(marker) + ' + __cp_json.dumps(__cp_values))',
  ].join('\n');
}
export function decodeFormula(spec: FormulaPractice, execution: ConsoleExecution, marker: string): FormulaCheck {
  if (execution.status !== 'success') return { passed: false, rows: [], error: execution.error ?? execution.stderr ?? 'Python не завершил проверку.' };
  const lines = execution.stdout.split('\n').filter(line => line.startsWith(marker));
  try {
    if (lines.length !== 1) throw new Error('Invalid protocol');
    const values: unknown = JSON.parse(lines[0].slice(marker.length));
    const cases = formulaCases(spec);
    if (!Array.isArray(values) || values.length !== cases.length || values.some(value => !Number.isSafeInteger(value))) throw new Error('Invalid values');
    const rows = cases.map((test, index) => ({ ...test, actual: values[index] as number, passed: values[index] === test.expected }));
    return { passed: rows.every(row => row.passed), rows, error: null };
  } catch { return { passed: false, rows: [], error: 'Не удалось прочитать результат Python. Ничего не засчитано; проверь, что solve возвращает число.' }; }
}
async function execute(code: string, options: RuntimeOptions) {
  options.signal.throwIfAborted();
  const session = options.createSession?.() ?? new PythonSession();
  let abort: (() => void) | undefined;
  try {
    return await Promise.race([
      session.run(code, options.phase ?? (() => {})),
      new Promise<never>((_, reject) => {
        abort = () => { session.dispose(); reject(new DOMException('Выполнение отменено', 'AbortError')); };
        options.signal.addEventListener('abort', abort, { once: true });
        if (options.signal.aborted) abort();
      }),
    ]);
  } finally {
    if (abort) options.signal.removeEventListener('abort', abort);
    session.dispose();
  }
}
export async function checkFormula(code: string, spec: FormulaPractice, options: RuntimeOptions): Promise<FormulaCheck> {
  const marker = 'CODEPATH_' + crypto.randomUUID() + ':';
  const execution = await execute(formulaSource(code, spec, marker), options);
  options.signal.throwIfAborted();
  return decodeFormula(spec, execution, marker);
}
export function decodeOutput(spec: OutputPractice, execution: ConsoleExecution): FormulaCheck {
  if (execution.status !== 'success') return { passed: false, rows: [], error: execution.error || execution.stderr || 'Python не завершил проверку вывода.' };
  if (execution.stdout.length > 12000) return { passed: false, rows: [], error: 'Вывод слишком длинный. Ничего не засчитано.' };
  const rows = outputCases(spec).map(test => ({ ...test, actual: execution.stdout, passed: execution.stdout === test.expected }));
  return { passed: rows.every(row => row.passed), rows, error: null };
}
export async function checkPractice(code: string, spec: PythonPractice, options: RuntimeOptions): Promise<FormulaCheck> {
  if (spec.kind === 'python-formula-v1') return checkFormula(code, spec, options);
  const execution = await execute(code, options);
  options.signal.throwIfAborted();
  return decodeOutput(spec, execution);
}
export async function preflightMaterial(content: DynamicMaterial, python: boolean, options: RuntimeOptions): Promise<GeneratedMaterial['validation']> {
  if (!python) {
    if (content.practice.kind === 'model-review-v1' && content.practice.verification) return preflightServerMaterial(content,AbortSignal.any([options.signal,AbortSignal.timeout(240000)]));
    return undefined;
  }
  const signal = AbortSignal.any([options.signal, AbortSignal.timeout(120000)]);
  const bounded = { ...options, signal };
  for (const section of content.sections) {
    if (section.example !== null) {
      const result = await execute(section.example, bounded);
      signal.throwIfAborted();
      if (result.status !== 'success') throw new Error('Python-пример модели не выполнился. Материал не опубликован; текущие занятия не изменены.');
    }
  }
  if (content.practice.kind === 'model-review-v1' && content.practice.verification) return preflightServerMaterial(content,AbortSignal.any([options.signal,AbortSignal.timeout(240000)]));
  if (content.practice.kind === 'unavailable' || content.practice.kind === 'model-review-v1') return undefined;
  const spec = content.practice;
  const reference = await checkPractice(spec.reference, spec, bounded);
  if (!reference.passed) throw new Error(spec.kind === 'python-output-v1' ? 'Проверка эталонного вывода не завершилась. Материал не опубликован.' : 'Эталон модели не соответствует формуле. Материал не опубликован.');
  const firstExpected = spec.kind === 'python-formula-v1' ? formulaCases(spec)[0].expected : 0;
  const incorrect = spec.kind === 'python-output-v1' ? 'print()' : 'def solve(' + spec.parameters.join(', ') + '):\n    return ' + (firstExpected >= 1000000000 ? firstExpected - 1 : firstExpected + 1);
  const negative = await checkPractice(incorrect, spec, bounded);
  signal.throwIfAborted();
  if (negative.error !== null || negative.passed) throw new Error('Отрицательный пример не проверен. Материал не опубликован.');
  for (const activity of content.activitySet?.items ?? []) {
    if (!codeActivity(activity) || activity.starter === null) continue;
    const initial = await checkPractice(activity.starter, spec, bounded);
    if (initial.passed) throw new Error('Начальный код уже решает задание. Материал не опубликован.');
    if (activity.kind === 'remove-line') {
      const lines = activity.starter.split('\n');
      let repaired = false;
      for (let index = 0; index < lines.length; index++) {
        const result = await checkPractice(lines.filter((_, line) => line !== index).join('\n'), spec, bounded);
        if (result.passed) { repaired = true; break; }
      }
      if (!repaired) throw new Error('Удалением одной строки это задание не решается. Материал не опубликован.');
    }
  }
  return { version: 1, at: new Date().toISOString(), referencePassed: true, negativeRejected: true, ...(content.activitySet ? { activitySetVersion: 1 as const } : {}) };
}

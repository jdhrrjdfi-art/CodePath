import type { ConsoleExecution } from '../runtime/contracts';
import type { ScreenSpec } from '../domain/ui-screen';
import { PythonSession } from '../runtime/python/session';
import { validateScreen } from '../content/ui-screen-contract.mjs';
import { compileInterfaceCss } from '../content/interface-css.mjs';

export const expectedScreenOutput = (lines: string[]) => lines.join('\n') + '\n';
export const screenOutputPassed = (execution: ConsoleExecution, lines: string[]) => execution.status === 'success' && execution.stdout === expectedScreenOutput(lines);

export async function preflightScreen(spec: ScreenSpec, signal: AbortSignal) {
  validateScreen(spec);
  const tests = spec.blocks.filter(block => block.type === 'tests');
  const sessions = new Set<PythonSession>();
  const stop = () => { for (const session of sessions) session.dispose(); };
  signal.addEventListener('abort', stop, { once: true });
  try {
    for (const block of tests) {
      signal.throwIfAborted();
      const session = new PythonSession(); sessions.add(session);
      try {
        const reference = await session.run(block.code, () => {});
        signal.throwIfAborted();
        if (!screenOutputPassed(reference, block.items)) throw new Error('Эталон блока «' + block.title + '» не прошёл настоящий Python. Экран не принят; прежняя версия сохранена.');
      } finally { session.dispose(); sessions.delete(session); }
    }
    if (tests.length) {
      signal.throwIfAborted();
      const session = new PythonSession(); sessions.add(session);
      try {
        const negative = await session.run('pass', () => {}); signal.throwIfAborted();
        if (negative.status !== 'success' || tests.some(block => screenOutputPassed(negative, block.items))) throw new Error('Не удалось подтвердить независимую проверку вывода. Экран не принят.');
      } finally { session.dispose(); sessions.delete(session); }
    }
    return { checked: tests.length };
  } finally { signal.removeEventListener('abort', stop); stop(); }
}

export interface TraceVariable { name: string; type: string; value: string; objectId: string; children: { label: string; value: string; objectId: string }[] }
export interface TraceStep { line: number; event: 'line' | 'return'; variables: TraceVariable[] }
export interface PythonTrace { steps: TraceStep[]; truncated: boolean; error: string | null; stdout: string }

export function pythonTraceSource(source: string, marker: string, filename = 'main.py') {
  return `import sys as __cp_sys, json as __cp_json
__cp_source = ${JSON.stringify(source)}
__cp_filename = "<codepath-lesson>"
__cp_steps = []
__cp_budget = 0
__cp_truncated = False
__cp_problem = None
def __cp_repr(value):
    kind = type(value)
    if kind in (str, int, float, bool, type(None), bytes):
        rendered = repr(value)
        return rendered if len(rendered) <= 100 else rendered[:97] + "…"
    if kind in (list, tuple, set, dict):
        return kind.__name__ + "(" + str(len(value)) + ")"
    return "<" + kind.__name__[:40] + ">"
def __cp_variable(name, value):
    children = []
    kind = type(value)
    if kind in (list, tuple):
        children = [{"label": str(index), "value": __cp_repr(item), "objectId": str(id(item))} for index, item in enumerate(value[:6])]
    elif kind is dict:
        children = [{"label": __cp_repr(key), "value": __cp_repr(item), "objectId": str(id(item))} for key, item in list(value.items())[:6]]
    return {"name": name[:60], "type": kind.__name__[:40], "value": __cp_repr(value), "objectId": str(id(value)), "children": children}
def __cp_trace(frame, event, arg):
    global __cp_budget, __cp_truncated
    if frame.f_code.co_filename == __cp_filename and event in ("line", "return"):
        variables = [__cp_variable(name, value) for name, value in list(frame.f_locals.items()) if not name.startswith("__")][:8]
        step = {"line": frame.f_lineno, "event": event, "variables": variables}
        size = len(__cp_json.dumps(step, ensure_ascii=True))
        if len(__cp_steps) >= 120 or __cp_budget + size > 44000:
            __cp_truncated = True
            __cp_sys.settrace(None)
            return None
        __cp_steps.append(step)
        __cp_budget += size
    return __cp_trace
__cp_namespace = {"__name__": "__main__", "__file__": ${JSON.stringify(filename)}}
try:
    __cp_sys.settrace(__cp_trace)
    exec(compile(__cp_source, __cp_filename, "exec"), __cp_namespace, __cp_namespace)
except BaseException as __cp_error:
    __cp_problem = type(__cp_error).__name__ + ": " + str(__cp_error)[:500]
finally:
    __cp_sys.settrace(None)
print(${JSON.stringify(marker)} + __cp_json.dumps({"steps": __cp_steps, "truncated": __cp_truncated, "error": __cp_problem}, ensure_ascii=True, separators=(",", ":")))
`;
}

export function decodePythonTrace(execution: ConsoleExecution, marker: string, lineCount: number): PythonTrace {
  if (execution.status !== 'success') throw new Error(execution.error || 'Python не завершил пошаговое выполнение.');
  const start = execution.stdout.lastIndexOf(marker);
  if (start < 0 || execution.stdout.indexOf(marker) !== start) throw new Error('Не удалось прочитать состояния Python. Повтори запуск.');
  const value = JSON.parse(execution.stdout.slice(start + marker.length).trim());
  const text = (input: unknown, max: number) => typeof input === 'string' && input.length <= max;
  if (!value || !Array.isArray(value.steps) || !value.steps.length || value.steps.length > 120 || typeof value.truncated !== 'boolean' || (value.error !== null && !text(value.error, 1000))) throw new Error('Python вернул неполную запись состояний.');
  for (const step of value.steps) {
    if (!Number.isInteger(step.line) || step.line < 1 || step.line > lineCount || !['line','return'].includes(step.event) || !Array.isArray(step.variables) || step.variables.length > 8) throw new Error('Недопустимый шаг Python.');
    for (const item of step.variables) {
      if (!text(item.name, 60) || !text(item.type, 40) || !text(item.value, 100) || !text(item.objectId, 30) || !Array.isArray(item.children) || item.children.length > 6 || item.children.some((child: TraceVariable['children'][number]) => !text(child.label,100) || !text(child.value,100) || !text(child.objectId,30))) throw new Error('Недопустимое состояние переменной.');
    }
  }
  return { steps: value.steps, error: value.error, truncated: value.truncated, stdout: execution.stdout.slice(0, start) };
}

export const scopedInterfaceCss = compileInterfaceCss;

export function checkInterfaceStyles(root: HTMLElement, checks: {selector: string; property: string; value: string}[]) {
  return checks.map(check => {
    const element = root.querySelector<HTMLElement>(check.selector);
    if (!element) return { ...check, passed: false, actual: '—', expected: check.value };
    const style = getComputedStyle(element);
    if (check.property === 'columns') {
      const actual = style.display === 'grid' && style.gridTemplateColumns !== 'none' ? String(style.gridTemplateColumns.trim().split(/\s+/).length) : '0';
      return { ...check, passed: actual === check.value, actual, expected: check.value };
    }
    const reference = document.createElement('span');
    reference.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;border-style:solid';
    reference.style.setProperty(check.property, check.value);
    root.append(reference);
    try {
      const expected = getComputedStyle(reference).getPropertyValue(check.property).trim(), actual = style.getPropertyValue(check.property).trim();
      return { ...check, passed: actual === expected, actual, expected };
    } finally { reference.remove(); }
  });
}

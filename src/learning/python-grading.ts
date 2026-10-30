import { variableAnalysisSource } from './variable-analysis';
import { validVariableTrace } from '../content/variable-contracts.mjs';
import { arithmeticAnalysisSource } from './python-analysis';
import { validArithmeticTrace } from '../content/calculation-contracts.mjs';
import type { ArithmeticTrace, VariableTrace } from '../domain/exercise-contract';
import type { ConsoleExecution } from '../runtime/contracts';
import type { PythonProblem } from '../domain/practice';

const gradingProgram = String.raw`
async def __codepath_check__():
    import ast
    import builtins
    import contextlib
    import inspect
    import io
    import json
    import sys
    import traceback
    source = json.loads(__SOURCE_JSON__)
    original_print = builtins.print
    original_stdout = sys.stdout
    budget = {"bytes": 0, "overflow": False}
    class BoundedOutput(io.StringIO):
        def write(self, text):
            size = len(text.encode("utf-8", errors="replace"))
            if budget["bytes"] + size > 8192:
                budget["overflow"] = True
                raise OverflowError("Для этого упражнения вывод должен быть короче 8 КиБ.")
            budget["bytes"] += size
            return super().write(text)
    stdout = BoundedOutput()
    stderr = BoundedOutput()
    print_calls = 0
    problem = None
    variable_output = False
    calculation_output = False
    numeric_output = False
    namespace = {"__name__": "__main__"}
    tree = None
    arithmetic_trace = None
    variable_trace = None
__ARITHMETIC_ANALYSIS__
__VARIABLE_ANALYSIS__
    def tracked_print(*values, **options):
        nonlocal print_calls, numeric_output
        destination = options.get("file")
        if destination is None or destination is sys.stdout:
            print_calls += 1
            numeric_output = numeric_output or any(type(value) in (int, float) for value in values)
        return original_print(*values, **options)
    try:
        with contextlib.redirect_stdout(stdout), contextlib.redirect_stderr(stderr):
            builtins.print = tracked_print
            tree = ast.parse(source, filename="main.py")
            arithmetic_trace = analyze_arithmetic(tree)
            variable_trace = analyze_variables(tree)
            compiled = compile(tree, "main.py", "exec", flags=ast.PyCF_ALLOW_TOP_LEVEL_AWAIT)
            result = eval(compiled, namespace)
            if inspect.isawaitable(result):
                await result
    except BaseException as error:
        frames = [frame for frame in traceback.extract_tb(error.__traceback__) if frame.filename == "main.py"]
        problem = {
            "type": type(error).__name__,
            "message": str(error)[:2000],
            "line": getattr(error, "lineno", None) or (frames[-1].lineno if frames else None),
            "column": getattr(error, "offset", None),
            "traceback": "".join(traceback.format_exception(type(error), error, error.__traceback__))[-8000:],
        }
    finally:
        builtins.print = original_print
    if budget["overflow"] and problem is None:
        problem = {"type": "OutputLimit", "message": "Вывод превысил 8 КиБ. Для упражнения достаточно коротких строк.", "traceback": ""}
    variable_output = bool(variable_trace and variable_trace["supported"] and any(item["reference"] for item in variable_trace["printed"]))
    calculation_output = bool(arithmetic_trace and arithmetic_trace["supported"] and any(item["kind"] == "operation" for item in arithmetic_trace["printed"]))
    variable_updates = []
    if variable_trace and variable_trace["supported"]:
        for item in variable_trace["printed"]:
            for binding in item["bindings"]:
                history = binding["values"]
                for initial in history[:-1]:
                    if len(variable_updates) < 100 and type(initial) in (int, float) and type(history[-1]) in (int, float):
                        variable_updates.append({"initial": initial, "final": history[-1]})
    original_print(json.dumps({
        "protocol": "codepath-exercise-1", "stdout": stdout.getvalue(), "stderr": stderr.getvalue(),
        "printCalls": print_calls, "problem": problem,
        "features": {"variableTrace": variable_trace, "arithmeticTrace": arithmetic_trace, "variableOutput": variable_output, "calculationOutput": calculation_output, "numericOutput": numeric_output, "variableUpdates": variable_updates},
    }, ensure_ascii=False), file=original_stdout)
`;

export function pythonGradingSource(source: string) {
  const program = gradingProgram.replace('__ARITHMETIC_ANALYSIS__', () => arithmeticAnalysisSource).replace('__VARIABLE_ANALYSIS__', () => variableAnalysisSource).replace('__SOURCE_JSON__', () => JSON.stringify(JSON.stringify(source)));
  return 'exec(compile(' + JSON.stringify(program) + ', "__codepath_check__.py", "exec"))\nawait __codepath_check__()';
}

export interface GradingExecution {
  execution: ConsoleExecution;
  printCalls?: number;
  features?: { variableTrace?: VariableTrace; arithmeticTrace?: ArithmeticTrace; variableOutput: boolean; calculationOutput: boolean; numericOutput?: boolean; variableUpdates?: {initial:number;final:number}[] };
  problem?: PythonProblem;
  valid: boolean;
}

export function decodeGradingExecution(raw: ConsoleExecution): GradingExecution {
  if (raw.status !== 'success') return { execution: {...raw,stdout:'',stderr:'',error:'Служебная проверка CodePath не завершилась; это не ошибка твоего кода. Запусти программу отдельно и повтори проверку'}, valid: false };
  try {
    const payload = JSON.parse(raw.stdout);
    if (payload.protocol !== 'codepath-exercise-1' || typeof payload.stdout !== 'string' || typeof payload.stderr !== 'string' ||
      !Number.isSafeInteger(payload.printCalls) || payload.printCalls < 0 || payload.stdout.length > 8192 || payload.stderr.length > 8192) throw new Error('Invalid exercise result');
    const problem = payload.problem;
    if (problem !== null && (!problem || typeof problem.type !== 'string' || typeof problem.message !== 'string' || typeof problem.traceback !== 'string' ||
      (problem.line != null && (!Number.isInteger(problem.line) || problem.line < 1)))) throw new Error('Invalid Python error');
    return {
      valid: true, printCalls: payload.printCalls,
      features: payload.features && typeof payload.features.variableOutput === "boolean" && typeof payload.features.calculationOutput === "boolean" ? { ...payload.features, variableTrace: validVariableTrace(payload.features.variableTrace) ? payload.features.variableTrace : undefined, arithmeticTrace: validArithmeticTrace(payload.features.arithmeticTrace) ? payload.features.arithmeticTrace : undefined, variableUpdates: Array.isArray(payload.features.variableUpdates) && payload.features.variableUpdates.length <= 1000 && payload.features.variableUpdates.every((item: {initial?:unknown;final?:unknown}) => Number.isFinite(item?.initial) && Number.isFinite(item?.final)) ? payload.features.variableUpdates : undefined } : undefined, problem: problem ?? undefined,
      execution: { ...raw, stdout: payload.stdout, stderr: payload.stderr, status: problem ? 'error' : 'success', error: problem ? problem.traceback || problem.message : undefined },
    };
  } catch {
    return { valid: false, execution: { ...raw, status: 'error', stdout: '', error: 'Не удалось прочитать результат проверки. Запусти код обычной кнопкой и попробуй проверить ещё раз.' } };
  }
}

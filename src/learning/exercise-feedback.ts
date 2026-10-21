import { assessSequence } from './sequence-assessment';
import { textDifference } from './text-feedback';
export { textDifference } from './text-feedback';
import { assessVariable } from './variable-assessment';
import { assessCalculation } from './calculation-assessment';
import type { PythonExercise } from '../domain/python';
import type { ExerciseAssessment, ExerciseContext, ExerciseDiagnosis, PythonProblem } from '../domain/practice';
import type { ConsoleExecution } from '../runtime/contracts';

export function rawPythonProblem(execution: ConsoleExecution): PythonProblem | undefined {
  if (!execution.error || execution.status !== 'error') return undefined;
  const match = [...execution.error.matchAll(/(?:^|\n)([A-Za-z]+Error): ([^\n]+)/g)].at(-1);
  if (!match) return undefined;
  const locations = [...execution.error.matchAll(/File "main.py", line (\d+)/g)];
  return { type: match[1], message: match[2], line: locations.length ? Number(locations.at(-1)![1]) : undefined, traceback: execution.error };
}

export function diagnosePythonProblem(problem: PythonProblem): ExerciseDiagnosis {
  let message = 'Python не смог выполнить эту запись. Посмотри на строку и сообщение ниже. Если причина непонятна, можно попросить подсказку.';
  let id = 'python-error';
  if (problem.type === 'SyntaxError') {
    if (/unterminated string literal|unterminated triple-quoted string/.test(problem.message)) {
      id = 'unclosed-quote'; message = 'Текст начался с кавычки, но Python не нашёл парную. Закрой текст такой же кавычкой. Если хотел перенести вывод, используй отдельный print().';
    } else if (problem.message.includes("'(' was never closed")) {
      id = 'unclosed-parenthesis'; message = 'Открылась круглая скобка, но закрывающей нет. Проверь пары круглых скобок в этой строке.';
    } else if (/invalid character.*[“”‘’]/u.test(problem.message)) {
      id = 'curly-quotes'; message = 'Здесь типографская кавычка. В коде нужны обычные прямые кавычки: " или \'.';
    } else { id = 'syntax'; message = 'В этой записи нарушены правила Python. Сверь строку с примером print() в теории. Точную причину по этому сообщению я не определяю.'; }
  } else if (problem.type === 'IndentationError' || problem.type === 'TabError') {
    id = 'indentation'; message = 'Python сообщает о проблеме с отступами. Для простых команд print() пробелы в начале строки не нужны.';
  } else if (problem.type === 'ZeroDivisionError') {
    id = 'division-by-zero'; message = 'В этом действии делитель оказался нулём. Делить на ноль нельзя: проверь число справа от / или выражение, которое его вычисляет. Остальной код можно оставить.';
  } else if (problem.type === 'NameError') {
    id = 'unknown-name'; message = 'Python не знает одно из имён в этой строке. Если это обычный текст, возьми его в кавычки. Если переменная, сначала задай её значение.';
  } else if (problem.type === 'OutputLimit' || (problem.type === 'OverflowError' && problem.message === 'Для этого упражнения вывод должен быть короче 8 КиБ.')) {
    id = 'output-limit'; message = 'Для упражнения хватит коротких строк. Сократи вывод и проверь программу ещё раз.';
  }
  return { id, title: problem.line ? 'Посмотрим на строку ' + problem.line : 'Посмотрим на ошибку', message, line: problem.line };
}


function outputLines(stdout: string) {
  return stdout.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n');
}

export function assessExercise(exercise: PythonExercise, context: ExerciseContext): ExerciseAssessment {
  const prefix = exercise.id;
  if (context.execution.status !== 'success') {
    const diagnosis = context.problem ? diagnosePythonProblem(context.problem) : { id: 'execution', title: 'Проверка пока не завершена', message: context.execution.error ?? 'Попробуй запустить программу ещё раз.' };
    return { context, diagnosis, results: [{ id: prefix + ':output', passed: false, message: 'Программа должна завершиться без ошибки.' }, { id: prefix + ':print', passed: false, message: 'После исправления проверим вызовы print().' }] };
  }
  if (exercise.rule.kind === 'line-sequence' || exercise.rule.kind === 'state-sequence') return assessSequence(exercise, context);
  if (exercise.rule.kind === 'variable') return assessVariable(exercise as PythonExercise & { rule: Extract<PythonExercise['rule'], { kind: 'variable' }> }, context);
  if (exercise.rule.kind === 'calculation') {
    const text = context.execution.stdout.trim();
    const number = Number(text);
    const outputPassed = Boolean(text && !text.includes('\n') && Number.isFinite(number) && (exercise.rule.expected === undefined || number === exercise.rule.expected));
    return assessCalculation(exercise.rule.contract ?? { version: 1, supportedSyntax: 'straight-line-numeric-v1' }, context, outputPassed);
  }
  const lines = outputLines(context.execution.stdout);
  const nonempty = lines.filter((line) => line.trim().length > 0);
  const count = exercise.rule.kind === 'two-lines' ? 2 : 1;
  let diagnosis: ExerciseDiagnosis | undefined;
  if (lines.length !== count || nonempty.length !== count) diagnosis = {
    id: 'line-count', title: nonempty.length ? 'Посмотрим на строки' : 'Пока ничего не выведено',
    message: 'Нужно ' + (count === 1 ? 'одну непустую строку' : 'две непустые строки') + '. Сейчас непустых строк: ' + nonempty.length + (lines.length !== nonempty.length && context.execution.stdout ? '. Есть и пустые строки.' : '.'),
  };
  else if (exercise.rule.kind === 'fixed' && lines[0] !== exercise.rule.expected) diagnosis = textDifference(lines[0], exercise.rule.expected);
  if (diagnosis && exercise.rule.kind === 'fixed' && diagnosis.actual === undefined) diagnosis = { ...diagnosis, actual: context.execution.stdout, expected: exercise.rule.expected };
  const outputPassed = !diagnosis;
  const printPassed = context.printCalls !== undefined && (exercise.rule.kind === 'two-lines' ? context.printCalls === 2 : context.printCalls >= 1);
  if (!diagnosis && !printPassed) diagnosis = { id: 'print-count', title: 'Вывод есть, проверим команды', message: exercise.rule.kind === 'two-lines'
    ? 'Нужны два вызова print(), по одному для каждой строки. Сейчас вызовов: ' + (context.printCalls ?? 'не удалось определить') + '. Один print() с переносом внутри строки пока не закрепляет две команды.'
    : 'В этом упражнении попробуй вывести текст через print(). Результат сам по себе не показывает, что эта функция была вызвана.' };
  return { context, diagnosis, contract: { version: 1, checks: [{ kind: 'result', passed: outputPassed, message: outputPassed ? 'Вывод подходит к цели упражнения.' : diagnosis?.message ?? 'Сверь вывод с целью.' }, { kind: 'construct', passed: printPassed, message: printPassed ? 'Нужные вызовы print() выполнены.' : 'Попробуй нужное число вызовов print().' }] }, results: [
    { id: prefix + ':output', passed: outputPassed, message: outputPassed ? 'Вывод подходит к цели упражнения.' : diagnosis?.message ?? 'Сверь вывод с целью.' },
    { id: prefix + ':print', passed: printPassed, message: printPassed ? 'Нужные вызовы print() выполнены.' : 'Попробуй нужное число вызовов print().' },
  ] };
}

export function exerciseHint(exercise: PythonExercise, level: number, diagnosis?: ExerciseDiagnosis, source?: string) {
  if (exercise.hints) return level === 1 && diagnosis ? diagnosis.message : exercise.hints[Math.min(level - 1, exercise.hints.length - 1)];
  if (level === 1) {
    if (source !== undefined && source.split('\n').every((line) => !line.trim() || line.trim().startsWith('#'))) return 'В файле пока только пустое место или комментарий с #. Python его пропускает. Вспомни, какая команда показывает текст.';
    if (diagnosis?.id === 'unclosed-quote' || diagnosis?.id === 'curly-quotes') return 'Найди начало текста. Какая кавычка его открывает и где должна стоять такая же закрывающая?';
    if (diagnosis?.id === 'unclosed-parenthesis') return 'Посмотри, у каждой ли открывающей скобки есть закрывающая.';
    if (diagnosis?.id === 'unknown-name') return 'Сверь название команды с print из примера. Если Python пытается прочитать твой текст как имя, где должны быть кавычки?';
    if (diagnosis?.id === 'indentation') return 'Посмотри на начало строки с ошибкой. Для простого print() не нужны пробелы перед командой.';
    if (diagnosis?.id === 'syntax') return 'Сравни порядок частей с примером в теории: имя функции, скобки и текст в кавычках. Какая часть отличается?';
    if (diagnosis?.id === 'missing-character' || diagnosis?.id === 'different-text') return 'Сравни свой вывод с целью по символам. Проверь не только слова, но и знаки между ними.';
    if (diagnosis?.id === 'print-count') return 'Каждый вызов print() делает отдельное действие. Сколько таких действий просит упражнение?';
    return exercise.rule.kind === 'two-lines' ? 'Что будет, если поставить две команды одну под другой?' : exercise.rule.kind === 'name' ? 'Твоё имя для Python просто текст. Вспомни, как мы обозначали текст в примере.' : 'Найди слово, которое нужно изменить. Остальные символы в примере уже на месте.';
  }
  if (level === 2) return 'Похожий пример: print("Доброе утро!") показывает текст без кавычек. Ещё один print("До встречи!") на следующей строке выведет вторую фразу.';
  if (diagnosis?.id === 'unclosed-quote') return 'В строке с ошибкой оставь текст между двумя одинаковыми прямыми кавычками. После закрывающей кавычки должна быть скобка ). Затем запусти код ещё раз.';
  if (diagnosis?.id === 'unclosed-parenthesis') return 'В строке с ошибкой найди открывающую скобку. Проверь, что после текста и кавычки есть закрывающая ). Если скобок несколько, каждой нужна пара. Затем запусти код ещё раз.';
  if (diagnosis?.id === 'unknown-name') return 'Команда пишется print маленькими буквами. Если внутри скобок твоё имя или фраза, возьми этот текст в кавычки. Если используешь переменную, сначала ей нужно задать значение.';
  if (diagnosis?.id === 'indentation') return 'Если пишешь только простые команды print(), поставь их у начала строки, без пробелов слева. Если добавил условие или цикл, у вложенного кода свои правила отступов: вернись пока к простому примеру.';
  if (diagnosis?.id === 'syntax') return 'Открой пример с print() в теории и сравни строку с ошибкой: название, открывающая скобка, текст между одинаковыми кавычками, закрывающая скобка. Исправляй по одной части и запускай снова.';
  return exercise.rule.kind === 'fixed' ? exercise.starter.trim() ? 'В готовой команде меняется только слово внутри кавычек. Сверь запятую и пробел после приветствия, затем запусти и проверь.' : 'Напиши вызов print() с текстом цели внутри кавычек. Сверь символы в выводе, затем проверь результат.'
    : exercise.rule.kind === 'name' ? 'Напиши print, добавь скобки и помести между ними своё имя в кавычках. Имя можешь выбрать любое. После запуска должна быть одна строка.'
    : 'Напиши две отдельные команды print(). В каждой помести свою фразу в кавычках. Сначала запусти код и убедись, что обе строки видны.';
}

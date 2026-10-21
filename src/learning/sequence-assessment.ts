import { validVariableTrace } from '../content/variable-contracts.mjs';
import { textDifference } from './text-feedback';
import type { PythonExercise } from '../domain/python';
import type { ExerciseAssessment, ExerciseContext, ExerciseDiagnosis } from '../domain/practice';
import type { ContractAssessment } from '../domain/exercise-contract';

export function assessSequence(exercise: PythonExercise, context: ExerciseContext): ExerciseAssessment {
  const rule = exercise.rule;
  if (rule.kind !== 'line-sequence' && rule.kind !== 'state-sequence') throw new Error('Unsupported sequence rule');
  const lines = context.execution.stdout.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n');
  const count = rule.kind === 'state-sequence' ? 2 : rule.lines.length;
  let outputPassed = lines.length === count && lines.every(line => line.trim().length > 0);
  let diagnosis: ExerciseDiagnosis | undefined;
  if (!outputPassed) diagnosis = { id: 'sequence-lines', title: 'Проверим строки', message: 'По условию нужно непустых строк: ' + count + '. Сейчас строк: ' + lines.length + '. Каждое действие вывода занимает своё место в последовательности.' };
  if (outputPassed && rule.kind === 'line-sequence') {
    for (const [index, expected] of rule.lines.entries()) {
      if (expected.kind === 'fixed' && lines[index] !== expected.text) {
        const difference = textDifference(lines[index], expected.text);
        diagnosis = { ...difference, message: 'В строке вывода ' + (index + 1) + ': ' + difference.message };
        outputPassed = false;
        break;
      }
    }
  }
  if (outputPassed && rule.kind === 'state-sequence' && (Number(lines[0]) !== rule.initial || Number(lines[1]) !== rule.final)) {
    outputPassed = false;
    diagnosis = { id: 'sequence-order', title: 'Проверь порядок состояний', message: 'Вывод не соответствует двум состояниям из условия. Первый print должен читать исходное значение, второй — значение после изменения. Сверь присваивания и порядок команд.' };
  }
  const printed = context.features?.variableTrace?.printed;
  const supported = rule.kind === 'line-sequence' || Boolean(validVariableTrace(context.features?.variableTrace) && context.features?.variableTrace?.supported);
  const references = rule.kind === 'line-sequence' || Boolean(printed?.length === 2 && printed.every(item => item.reference && item.bindings.length > 0));
  const typed = rule.kind === 'line-sequence' || Boolean(printed?.length === 2 && printed.every(item => typeof item.value === 'number'));
  const updated = rule.kind === 'line-sequence' || Boolean(printed?.length === 2 && printed[0].value === rule.initial && printed[1].value === rule.final &&
    printed[1].bindings.some(binding => binding.values.at(-1) === rule.final && binding.values.slice(0, -1).includes(rule.initial) &&
      printed[0].bindings.some(first => first.name === binding.name && first.values.at(-1) === rule.initial)));
  const calls = context.printCalls === exercise.printCalls;
  if (!diagnosis && !supported) diagnosis = { id: 'sequence-unsupported', title: 'Этот способ пока не проверяется', line: context.features?.variableTrace?.line, message: 'Для этого упражнения проверяются прямые присваивания и вывод имён. Свои функции, циклы и другие способы пока не дают надёжной истории состояний. Это ограничение проверки, не доказательство ошибки программы.' };
  else if (!diagnosis && !typed) diagnosis = { id: 'sequence-type', title: 'Проверь тип значений', line: printed?.find(item => typeof item.value === 'string')?.line, message: 'В вывод попали текстовые значения, хотя эта задача про числа. Кавычки превращают запись в текст. Сохрани числа без кавычек и прочитай имена переменных в print.' };
  else if (!diagnosis && !references) diagnosis = { id: 'sequence-reference', title: 'Свяжи вывод с переменной', line: printed?.find(item => !item.reference)?.line, message: 'Два готовых числа в print выглядят так же, но не показывают изменение переменной. В обоих вызовах прочитай сохранённое значение через имя, без кавычек.' };
  else if (!diagnosis && !updated) diagnosis = { id: 'sequence-update', title: 'Нужно изменить одно состояние', line: printed?.[1]?.line, message: 'В двух строках должен быть виден путь одной переменной от исходного значения к новому. Две отдельные переменные с готовыми числами не показывают такое изменение. Найди, какое имя действительно меняется между выводами.' };
  else if (!diagnosis && !calls) diagnosis = { id: 'sequence-calls', title: 'Строки есть, проверим команды', message: 'Каждой строке нужен отдельный print(). В условии вызовов: ' + exercise.printCalls + ', выполнено: ' + (context.printCalls ?? 'неизвестно') + '. Один текст с переносами не заменяет эти отдельные действия.' };
  const checks: ContractAssessment['checks'] = [
    { kind: 'result', passed: outputPassed, message: outputPassed ? 'Строки и их порядок соответствуют условию.' : diagnosis?.message ?? 'Сверь строки с условием.' },
    { kind: 'construct', passed: calls && references && typed, message: calls && references && typed ? 'Нужные действия вывода выполнены.' : 'Нужные отдельные действия вывода пока не подтверждены.' },
    { kind: 'supported', passed: supported, message: supported ? 'Способ входит в проверяемый контракт.' : 'История состояний для этого способа не подтверждена.' },
    { kind: 'inputs', passed: updated, message: updated ? rule.kind === 'state-sequence' ? 'Оба вывода связаны с историей одной изменённой переменной.' : 'Тексты в заданных позициях проверены отдельно от свободной фразы.' : 'Выводы пока не связаны с одной изменённой переменной.' },
  ];
  return { context, diagnosis, contract: { version: 1, checks }, results: [
    { id: context.exerciseId + ':output', passed: outputPassed, message: checks[0].message },
    { id: context.exerciseId + ':print', passed: supported && calls && references && typed && updated, message: diagnosis?.message ?? 'Способ вывода подтверждён.' },
  ] };
}

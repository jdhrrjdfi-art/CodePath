import { t } from "../i18n/locale";
import { validVariableTrace } from '../content/variable-contracts.mjs';
import type { PythonExercise } from '../domain/python';
import type { ExerciseAssessment, ExerciseContext, ExerciseDiagnosis } from '../domain/practice';
import type { ContractAssessment } from '../domain/exercise-contract';

export function assessVariable(exercise: PythonExercise & { rule: { kind: 'variable'; expected?: string | number; initial?: number } }, context: ExerciseContext): ExerciseAssessment {
  const trace = context.features?.variableTrace;
  const supported = Boolean(validVariableTrace(trace) && trace?.supported);
  const printed = supported && trace?.printed.length === 1 ? trace.printed[0] : undefined;
  const text = context.execution.stdout.trim();
  const expected = exercise.rule.expected;
  const outputPassed = Boolean(text && !text.includes('\n') && (typeof expected === 'number' ? Number.isFinite(Number(text)) && Number(text) === expected : expected === undefined || text === expected));
  const typed = typeof expected !== 'number' || typeof printed?.value === 'number';
  const reference = Boolean(printed?.reference && printed.bindings.length && typed && (context.printCalls ?? 0) >= 1);
  const initial = exercise.rule.initial;
  const updated = initial === undefined || Boolean(printed?.bindings.some(binding => binding.values.at(-1) === expected && binding.values.slice(0, -1).includes(initial)));
  let diagnosis: ExerciseDiagnosis | undefined;
  if (!supported) diagnosis = { id: 'variable-unsupported', title: t("Этот способ пока не проверяется"), line: trace?.line,
    message: t("Программу можно запускать, но эта проверка подтверждает присваивания и прямой вывод имени через print(). Вычисления можно сначала сохранить в переменной. Условия, циклы, свои функции и преобразования здесь пока не разбираются. Это ограничение проверки, не доказательство ошибки в твоём способе.") };
  else if (!outputPassed) diagnosis = { id: 'skill-output', title: t("Сверим результат"), line: printed?.line,
    message: expected === undefined ? t("Нужна одна непустая строка со значением переменной. Посмотри, какое имя передано в print и что в нём хранится.") : t("Программа выполнилась, но выведенное значение не подходит к условию. Сверь исходные данные, тип значения и порядок действий."),
    actual: text, expected: typeof expected === 'string' ? expected : undefined };
  else if (!typed) diagnosis = { id: 'variable-type', title: t("Число или текст?"), line: printed?.line,
    message: t("В переменной хранится текст, хотя условие просит число. Кавычки делают запись текстом. Проверь присваивание и тип значения, не только то, как оно выглядит в выводе.") };
  else if (!reference) diagnosis = { id: 'skill-structure', title: t("Результат есть, посмотрим на способ"), line: printed?.line,
    message: t("Сохрани значение под именем и передай это имя в print без кавычек. Отдельное чтение переменной выше не подтверждает, что выведено её значение: готовый текст или число в print с ним не связаны.") };
  else if (!updated) diagnosis = { id: 'variable-update', title: t("Изменение пока не подтверждено"), line: printed?.line,
    message: t("Нужны два присваивания одной переменной: сначала исходное число, затем новое. В вывод должно попасть значение именно этой изменённой переменной, напрямую или через другое имя. Отдельное совпавшее число не подтверждает изменение.") };
  const checks: ContractAssessment['checks'] = [
    { kind: 'result', passed: outputPassed, message: outputPassed ? t("Вывод соответствует условию.") : t("Сверь выведенное значение с условием.") },
    { kind: 'supported', passed: supported, message: supported ? t("Способ решения входит в проверяемый контракт.") : t("Для этого способа источник вывода не подтверждён.") },
    { kind: 'construct', passed: reference, message: reference ? t("В print действительно передано имя с сохранённым значением.") : t("Прямой вывод сохранённого значения нужного типа пока не подтверждён.") },
    { kind: 'inputs', passed: supported && updated, message: !supported ? t("Источник исходных данных пока не подтверждён.") : initial === undefined ? t("Обновление значения в этом упражнении не требуется.") : updated ? t("В вывод попало значение переменной с нужной историей изменения.") : t("История изменённой переменной не связана с выводом.") },
  ];
  return { context, diagnosis, contract: { version: 1, checks }, results: [
    { id: context.exerciseId + ':output', passed: outputPassed, message: checks[0].message },
    { id: context.exerciseId + ':print', passed: supported && reference && updated, message: diagnosis?.message ?? t("Источник вывода и нужная конструкция подтверждены.") },
  ] };
}

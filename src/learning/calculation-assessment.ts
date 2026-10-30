import { t } from "../i18n/locale";
import { expressionInputs, expressionOperations, sameExpression, validArithmeticTrace } from '../content/calculation-contracts.mjs';
import type { CalculationContract, ContractAssessment, NumericExpression } from '../domain/exercise-contract';
import type { ExerciseAssessment, ExerciseContext, ExerciseDiagnosis } from '../domain/practice';
const sameItems = (first: (number | string)[], second: (number | string)[]) => JSON.stringify([...first].sort()) === JSON.stringify([...second].sort());
export function assessCalculation(contract: CalculationContract, context: ExerciseContext, outputPassed: boolean): ExerciseAssessment {
  const trace = context.features?.arithmeticTrace;
  const supported = Boolean(validArithmeticTrace(trace) && trace?.supported);
  const printed = supported && trace?.printed.length === 1 ? trace.printed[0] : undefined;
  const constructed = Boolean(printed?.kind === 'operation' && (context.printCalls ?? 0) >= 1);
  const expected = contract.expression;
  const inputs = Boolean(printed && (!expected || sameItems(expressionInputs(expected), expressionInputs(printed))));
  const operations = Boolean(printed && (expected ? sameItems(expressionOperations(expected), expressionOperations(printed)) && sameExpression(expected, printed) : constructed));
  const checks: ContractAssessment['checks'] = [
    { kind: 'result', passed: outputPassed, message: outputPassed ? t("Получен подходящий числовой результат.") : t("Вывод должен соответствовать условию, одной числовой строкой.") },
    { kind: 'supported', passed: supported, message: supported ? t("Способ решения входит в проверяемый контракт.") : t("Для этого способа проверка не может подтвердить исходные данные и действия.") },
    { kind: 'construct', passed: constructed, message: constructed ? t("В print передано вычисляемое выражение, напрямую или через переменную.") : supported ? t("Готовое число в print не подтверждает выполнение нужного вычисления.") : t("Проверка не подтвердила, какое вычисление передано в print.") },
    { kind: 'inputs', passed: inputs, message: inputs ? t("В выведенном расчёте использованы исходные числа условия.") : supported && printed ? t("Исходные числа выведенного расчёта отличаются от условия.") : t("Исходные данные пока не удалось подтвердить.") },
    { kind: 'operations', passed: operations, message: operations ? t("Операции и их порядок соответствуют условию.") : supported && printed ? t("Набор действий или их порядок отличается от условия.") : t("Действия и их порядок пока не удалось подтвердить.") },
  ];
  let diagnosis: ExerciseDiagnosis | undefined;
  if (!supported && trace?.reason === 'literal-text-output') diagnosis = { id: 'contract-text', title: t("Текст вместо вычисления"), line: trace.line, message: t("В print передан текст с готовым ответом в кавычках. Такая строка сама по себе не выполняет арифметику. Для этой задачи передай числовой расчёт, напрямую или через переменную.") };
  else if (!supported) diagnosis = { id: 'contract-unsupported', title: t("Этот способ пока не проверяется"), line: trace?.line, message: t("Код можно запускать, но эта учебная проверка подтверждает только прямые числовые команды, переменные, sum и operator. Условия, циклы, свои функции и преобразования текста здесь не разбираются. Это ограничение проверки, не доказательство ошибки в твоём способе. Попробуй прямой расчёт или продолжи эксперимент в песочнице.") };
  else if (printed && expected && divisionCount(printed) > divisionCount(expected) && divisionCount(expected) === 1) {
    const count = divisionCount(printed);
    const leftDivision = count === 2 && printed.kind === 'operation' && printed.operator === '/' && printed.operands[0]?.kind === 'operation' && printed.operands[0].operator === '/';
    const rightDivision = count === 2 && printed.kind === 'operation' && printed.operator === '/' && printed.operands[1]?.kind === 'operation' && printed.operands[1].operator === '/';
    const explanation = leftDivision ? t("Сначала Python делит первые значения, затем получившееся число делит ещё раз.") : rightDivision ? t("Число справа от внешнего / само получено делением. Внешнее деление использует этот результат как делитель.") : t("Порядок этих действий зависит от скобок и промежуточных значений. Два деления не заменяют одно действие из условия.");
    diagnosis = { id: 'extra-division', title: t("Появилось лишнее деление"), line: printed.line, message: t("В выведенном выражении ") + count + t(" деления. ") + explanation + t(" Поэтому результат изменился. По условию нужно одно деление. Найди дополнительный знак / в этом расчёте и проверь, нужен ли он.") };
  } else if (!constructed) diagnosis = { id: 'contract-construct', title: t("Вывод есть, расчёт не подтверждён"), line: printed?.line, message: t("В print попало готовое число. Запись с готовым ответом сама по себе не подтверждает расчёт. Даже если отдельное выражение выше даёт такой же результат, это не показывает, что выведен именно его результат. Свяжи нужное вычисление с выводом: напрямую или через переменную.") };
  else if (!inputs) diagnosis = { id: 'contract-inputs', title: t("Проверь исходные данные"), line: printed?.line, message: t("Программа посчитала выражение, но в нём другие исходные числа. Совпадение результата само по себе не решает эту задачу. Сверь значения в расчёте и переменных с условием. Используй именно данные задачи, без дополнительных чисел.") };
  else if (!operations) diagnosis = { id: 'contract-operations', title: t("Проверь действия и скобки"), line: printed?.line, message: t("Исходные числа подходят, но действия или их порядок отличаются от условия. Посмотри на знаки и скобки в выведенном выражении. Перечитай, что должно произойти первым и что затем.") };
  else if (!outputPassed) diagnosis = { id: 'contract-output', title: t("Проверим вывод"), line: printed?.line, message: t("Программа завершилась, но вывод не соответствует условию. Нужна одна строка с числом без подписей. Проверь, какое значение передаёшь в print и нет ли дополнительного вывода.") };
  if (diagnosis && context.execution.stdout.trim()) diagnosis = { ...diagnosis, message: t("Сейчас выведено «") + context.execution.stdout.trim().slice(0, 100) + '». ' + diagnosis.message };
  const structurePassed = checks.filter(check => check.kind !== 'result').every(check => check.passed);
  return { context, diagnosis, contract: { version: 1, checks }, results: [
    { id: context.exerciseId + ':output', passed: outputPassed, message: checks[0].message },
    { id: context.exerciseId + ':print', passed: structurePassed, message: structurePassed ? t("Конструкция, исходные данные и вычисления подтверждены.") : diagnosis!.message },
  ] };
}
function divisionCount(expression: NumericExpression): number {
  return expression.kind === 'number' ? 0 : Number(expression.operator === '/') + expression.operands.reduce((total, item) => total + divisionCount(item), 0);
}

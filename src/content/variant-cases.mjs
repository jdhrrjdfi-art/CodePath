import { buildVariantExercise, variantFingerprint } from './exercise-templates.mjs';

export function variantContentFingerprint(spec) {
  const exercise = buildVariantExercise(spec, 'preflight');
  return JSON.stringify({ title: exercise.title, prompt: exercise.prompt, objectives: exercise.objectives, starter: exercise.starter, rule: exercise.rule, printCalls: exercise.printCalls });
}
export function variantPreflightCases(spec) {
  const exercise = buildVariantExercise(spec, 'preflight'), rule = exercise.rule;
  let alternative, negative;
  if (rule.kind === 'fixed') {
    alternative = 'show = print\nshow(' + JSON.stringify(rule.expected) + ')';
    negative = spec.templateId === 'print.repair' ? exercise.starter : 'print(' + JSON.stringify(rule.expected + '?') + ')';
  } else if (rule.kind === 'two-lines') {
    alternative = 'show = print\nshow("Нашёл идею")\nshow("Записал её")';
    negative = 'print("Нашёл идею\\nЗаписал её")';
  } else if (rule.kind === 'line-sequence') {
    const lines = rule.lines.map(line => line.kind === 'fixed' ? line.text : 'Моя собственная мысль');
    alternative = 'show = print\n' + lines.map(line => 'show(' + JSON.stringify(line) + ')').join('\n');
    negative = 'print(' + JSON.stringify(lines.join('\n')) + ')';
  } else if (rule.kind === 'variable') {
    alternative = (rule.initial === undefined ? '' : 'saved = ' + rule.initial + '\n') + 'saved = ' + JSON.stringify(rule.expected) + '\ncopy = saved\nprint(copy)';
    negative = rule.initial === undefined ? 'saved = ' + JSON.stringify(rule.expected) + '\nunused = saved\nprint(' + JSON.stringify(rule.expected) + ')' :
      'saved = ' + rule.initial + '\nsaved = ' + rule.expected + '\nunused = saved\nother = ' + rule.expected + '\nprint(other)';
  } else if (rule.kind === 'state-sequence') {
    alternative = 'state = ' + rule.initial + '\nshow = print\nshow(state)\nstate = ' + rule.final + '\ncopy = state\nshow(copy)';
    negative = 'first = ' + rule.initial + '\nsecond = ' + rule.final + '\nprint(first)\nprint(second)';
  } else if (rule.kind === 'calculation') {
    alternative = 'result = ' + exercise.example.slice(6, -1) + '\nprint(result)';
    negative = spec.templateId === 'arithmetic.repair-order' ? exercise.starter : spec.templateId === 'arithmetic.change'
      ? 'print(' + spec.parameters.c + ' - ' + spec.parameters.a + ' - ' + spec.parameters.b + ')' : 'print(' + rule.expected + ')';
  } else throw new Error('Для задания нет проверенных эталонных случаев');
  return [{ id: 'reference', code: exercise.example, expected: true }, { id: 'alternative', code: alternative, expected: true }, { id: 'negative', code: negative, expected: false }];
}
export function validatePreflightReceipt(spec, receipt) {
  const cases = variantPreflightCases(spec);
  if (!receipt || receipt.version !== 1 || receipt.graderVersion !== 2 || receipt.runtime !== 'pyodide' ||
    receipt.specFingerprint !== variantFingerprint(spec) || receipt.contentFingerprint !== variantContentFingerprint(spec) ||
    typeof receipt.checkedAt !== 'string' || Number.isNaN(Date.parse(receipt.checkedAt)) ||
    !Array.isArray(receipt.cases) || receipt.cases.length !== cases.length ||
    !receipt.cases.every((entry, index) => entry.id === cases[index].id && entry.code === cases[index].code && entry.expected === cases[index].expected &&
      entry.actualPassed === entry.expected && entry.protocolValid === true && ['success','error'].includes(entry.executionStatus) &&
      (!entry.expected || entry.executionStatus === 'success') && Array.isArray(entry.checks) && entry.checks.length === 2 &&
      entry.checks.every((check, position) => check.id === 'preflight:' + (position === 0 ? 'output' : 'print') && typeof check.passed === 'boolean') &&
      entry.checks.every(check => check.passed) === entry.actualPassed)) throw new Error('Задание не прошло проверку эталонных случаев. Текущая работа не изменена.');
  return receipt;
}

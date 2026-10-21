const operators = new Set(['+', '-', '*', '/']);
export const numeric = value => ({ kind: 'number', value });
export const operation = (operator, ...operands) => ({ kind: 'operation', operator, operands });
export function validExpression(input, depth = 0, budget = { nodes: 0 }) {
  if (!input || typeof input !== 'object' || depth > 24 || ++budget.nodes > 500) return false;
  if (input.line !== undefined && (!Number.isInteger(input.line) || input.line < 1 || input.line > 100000)) return false;
  if (input.kind === 'number') return typeof input.value === 'number' && Number.isFinite(input.value) && Math.abs(input.value) <= 1e9;
  return input.kind === 'operation' && operators.has(input.operator) && Array.isArray(input.operands) && input.operands.length === 2 &&
    input.operands.every(item => validExpression(item, depth + 1, budget));
}
export function expressionValue(expression) {
  if (!validExpression(expression)) throw new Error('Недопустимое числовое выражение');
  if (expression.kind === 'number') return expression.value;
  const [left, right] = expression.operands.map(expressionValue);
  const value = expression.operator === '+' ? left + right : expression.operator === '-' ? left - right : expression.operator === '*' ? left * right : left / right;
  if (!Number.isFinite(value)) throw new Error('Выражение должно давать конечное число');
  return value;
}
export function calculationRule(expression) {
  return { kind: 'calculation', expected: expressionValue(expression), contract: { version: 1, expression, supportedSyntax: 'straight-line-numeric-v1' } };
}
export function freeCalculationRule() {
  return { kind: 'calculation', contract: { version: 1, supportedSyntax: 'straight-line-numeric-v1' } };
}
export function expressionInputs(expression) {
  return expression.kind === 'number' ? [expression.value] : expression.operands.flatMap(expressionInputs);
}
export function expressionOperations(expression) {
  return expression.kind === 'number' ? [] : [expression.operator, ...expression.operands.flatMap(expressionOperations)];
}
function canonical(expression) {
  if (expression.kind === 'number') return JSON.stringify(['number', expression.value]);
  const operator = expression.operator;
  if (operator === '+' || operator === '*') {
    const flatten = item => item.kind === 'operation' && item.operator === operator ? item.operands.flatMap(flatten) : [canonical(item)];
    return JSON.stringify([operator, expression.operands.flatMap(flatten).sort()]);
  }
  return JSON.stringify([operator, expression.operands.map(canonical)]);
}
export const sameExpression = (first, second) => validExpression(first) && validExpression(second) && canonical(first) === canonical(second);
export function validArithmeticTrace(value) {
  return value && value.version === 1 && typeof value.supported === 'boolean' && Array.isArray(value.printed) &&
    value.printed.length <= 10 && value.printed.every(item => validExpression(item)) &&
    (value.reason === undefined || typeof value.reason === 'string' && value.reason.length <= 200) &&
    (value.line === undefined || Number.isInteger(value.line) && value.line > 0 && value.line <= 100000);
}
export const calculationSyntaxNote = 'Для этой проверки подходят прямые команды: числа, переменные, +, -, *, /, sum и operator. Без условий, циклов, своих функций и преобразования текста в числа.';

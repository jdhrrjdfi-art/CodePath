import { expect, it } from 'vitest';
import { parseFormulaExpression } from '../content/formula-expression.mjs';
import { validateModelMaterial, evaluateFormula, formulaQuestion, isComputedQuestion } from '../content/dynamic-contract.mjs';
import { material, learningRequest } from '../../tests/dynamic-fixtures.mjs';

it('normalizes genuine model arithmetic into the existing canonical contract without changing persisted versions', () => {
  const wire = { ...material, practice: { kind: 'python-function', parameters: material.practice.parameters, hints: material.practice.hints, expression: 'height * width' } };
  const content = validateModelMaterial(wire, learningRequest);
  expect(content.practice.kind).toBe('python-formula-v1');
  expect(evaluateFormula(content.practice.expression, [4, 7])).toBe(28);
  expect(content.practice.reference).toBe('def solve(width, height):\n    return (height * width)');
  expect(wire.practice.expression).toBe('height * width');
  expect(validateModelMaterial(material, learningRequest)).toEqual(material);
});
it('never uses a model-selected wrong numerical answer as the assessment authority', () => {
  const wire = { ...material, question: { prompt: '5 * 3?', options: ['10', '12', '24'], answer: 2, explanation: '5 * 3 = 15.' }, practice: { kind: 'python-function', parameters: ['length', 'width'], hints: material.practice.hints, expression: 'length * width' } };
  const content = validateModelMaterial(wire, learningRequest);
  expect(content.question).toEqual(formulaQuestion(content.practice));
  expect(content.question.options[content.question.answer]).toBe('2');
  expect(content.question.prompt).toContain('length = 1, width = 2');
  expect(isComputedQuestion(content)).toBe(true); expect(isComputedQuestion(material)).toBe(false);
});
it('parses precedence, parentheses, negative constants and bounded min/max without evaluating code', () => {
  expect(evaluateFormula(parseFormulaExpression('(length + 2) * width - 1', ['length', 'width']), [3, 4])).toBe(19);
  expect(evaluateFormula(parseFormulaExpression('max(-2, min(length, width))', ['length', 'width']), [-4, 8])).toBe(-2);
  expect(evaluateFormula(parseFormulaExpression('-length + width', ['length', 'width']), [3, 4])).toBe(1);
});
it('keeps the independently computed question in the requested material language', () => {
  const wire = { ...material, practice: { kind: 'python-function', parameters: ['width', 'height'], expression: 'width * height', hints: material.practice.hints } };
  const content = validateModelMaterial(wire, { ...learningRequest, locale: 'en' });
  expect(content.question.prompt).toContain('The function computes'); expect(isComputedQuestion(content)).toBe(true);
  expect(content.question.options[content.question.answer]).toBe('2');
});
it('refuses arbitrary Python, unknown parameters, syntax and resource limit bypasses', () => {
  for (const expression of ['eval(length)', 'length.__class__', 'length / width', 'length ** width', 'input()', 'length[0]', 'unknown + width', 'min(length, width, 2)', '(length', 'length + 101', '('.repeat(14) + 'length' + ')'.repeat(14)]) expect(() => parseFormulaExpression(expression, ['length', 'width'])).toThrow();
  for (const expression of ['width * width', 'height + width + 1 + 1 + 1 + 1 + 1']) expect(() => validateModelMaterial({ ...material, practice: { kind: 'python-function', parameters: material.practice.parameters, hints: material.practice.hints, expression } }, learningRequest)).toThrow();
  expect(() => validateModelMaterial({ ...material, practice: { ...material.practice, kind: 'python-function', expression: 'height * width', passed: true } }, learningRequest)).toThrow();
  expect(() => validateModelMaterial({ ...material, practice: { kind: 'python-function', parameters: material.practice.parameters, hints: material.practice.hints, expression: 'height * width' } }, { ...learningRequest, subject: { kind: 'language', key: 'rust', title: 'Rust' } })).toThrow();
});

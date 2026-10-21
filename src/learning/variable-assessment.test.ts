import type { PythonExercise } from '../domain/python';
import { describe, expect, it } from 'vitest';
import { assessExercise } from './exercise-feedback';
import { validVariableTrace } from '../content/variable-contracts.mjs';
import { getPythonLesson } from '../content/catalog';
import { buildVariantExercise, preparedSpecs } from '../content/exercise-templates.mjs';
import type { ExerciseContext } from '../domain/practice';
import type { VariableTrace } from '../domain/exercise-contract';

function context(value: string | number, reference: boolean, bindings: VariableTrace['printed'][number]['bindings']): ExerciseContext {
  return { lessonId: 'python-variables', exerciseId: 'variable-number', practiceVersion: 1, code: 'source in browser regression',
    goal: 'Сохранить число', expected: { kind: 'variable', printCalls: 1 }, help: { hintLevel: 0 }, printCalls: 1,
    execution: { status: 'success', stdout: String(value) + '\n', stderr: '', durationMs: 1 },
    features: { variableOutput: true, calculationOutput: false, numericOutput: typeof value === 'number',
      variableTrace: { version: 1, supported: true, printed: [{ value, reference, bindings, line: 3 }] } } };
}
describe('closed variable contract is about the printed binding, not equal values read elsewhere', () => {
  const exercise = getPythonLesson('python-variables')!.exercises[2];
  it('rejects ready literals despite historical reads and accepts a direct binding or its alias', () => {
    const direct = context(9, true, [{ name: 'score', values: [9] }]);
    expect(assessExercise(exercise, direct).results.every(check => check.passed)).toBe(true);
    expect(assessExercise(exercise, context(9, false, [])).results.every(check => check.passed)).toBe(false);
    expect(assessExercise(exercise, context(9, true, [{ name: 'score', values: [9] }, { name: 'copy', values: [9] }])).results.every(check => check.passed)).toBe(true);
    expect(assessExercise(exercise, direct).contract!.checks.map(check => check.kind)).toEqual(['result','supported','construct','inputs']);
  });
  it('requires a numeric value, not a text with the same console representation', () => {
    const result = assessExercise(exercise, context('9', true, [{ name: 'score', values: ['9'] }]));
    expect(result.results.every(check => check.passed)).toBe(false);
    expect(result.diagnosis!.id).toBe('variable-type');
  });
  it('requires update history in the actual printed provenance, not another variable of equal value', () => {
    const update = buildVariantExercise(preparedSpecs('python.variables').find(spec => spec.templateId === 'variable.update')!, 'update') as PythonExercise;
    const unrelated = assessExercise(update, context(8, true, [{ name: 'other', values: [8] }]));
    expect(unrelated.diagnosis!.id).toBe('variable-update');
    expect(unrelated.results.every(check => check.passed)).toBe(false);
    expect(assessExercise(update, context(8, true, [{ name: 'changed', values: [3, 8] }, { name: 'alias', values: [8] }])).results.every(check => check.passed)).toBe(true);
  });
  it('does not invent a source or expose the numeric answer when the trace is missing or unsupported', () => {
    const unsupported = context(12, false, []);
    unsupported.features!.variableTrace = { version: 1, supported: false, printed: [], reason: 'printed-expression', line: 2 };
    const result = assessExercise(exercise, unsupported);
    expect(result.diagnosis!.id).toBe('variable-unsupported');
    expect(result.diagnosis!.message).toContain('не доказательство ошибки');
    expect(result.diagnosis!.expected).toBeUndefined();
    expect(assessExercise(exercise, { ...unsupported, features: undefined }).results.every(check => check.passed)).toBe(false);
  });
  it('validates bounded protocol fields instead of trusting malformed observations', () => {
    const trace = context(9, true, [{ name: 'score', values: [9] }]).features!.variableTrace!;
    expect(validVariableTrace(trace)).toBe(true);
    for (const invalid of [{ ...trace, printed: null }, { ...trace, printed: [{ ...trace.printed[0], value: false }] },
      { ...trace, printed: [{ ...trace.printed[0], bindings: [{ name: 'score', values: [] }] }] },
      { ...trace, line: 0 }, { ...trace, printed: Array.from({ length: 11 }, () => trace.printed[0]) }]) expect(validVariableTrace(invalid)).toBe(false);
  });
});

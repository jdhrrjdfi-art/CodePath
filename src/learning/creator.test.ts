import { describe, expect, it, vi } from 'vitest';
import { creatorPreparedSpecs, creatorTemplateIds } from '../content/creator-templates.mjs';
import { buildVariantExercise, validateVariantSpec, variantSchema } from '../content/exercise-templates.mjs';
import { validatePreflightReceipt, variantPreflightCases, variantContentFingerprint } from '../content/variant-cases.mjs';
import { preflightVariant } from './variant-preflight';
import { assessExercise } from './exercise-feedback';
import { createVariant } from './variants';
import { createProfile } from '../storage/database';
import { getPythonLesson } from '../content/catalog';
import type { VariantSpec, PreflightReceipt } from '../domain/variants';
import type { PythonExercise } from '../domain/python';
import type { ExerciseContext } from '../domain/practice';

const all = ['python.print','python.variables','python.arithmetic'].flatMap(skill => creatorPreparedSpecs(skill)) as VariantSpec[];
const fakeReceipt = (spec: VariantSpec): PreflightReceipt => ({
  version: 1, graderVersion: 2, runtime: 'pyodide', checkedAt: '2026-10-20T12:00:00Z', specFingerprint: JSON.stringify(validateVariantSpec(spec, spec.skillId)), contentFingerprint: variantContentFingerprint(spec),
  cases: variantPreflightCases(spec).map(test => ({ ...test, actualPassed: test.expected, protocolValid: true, executionStatus: 'success', checks: [{ id: 'preflight:output', passed: test.expected }, { id: 'preflight:print', passed: test.expected }] })) as PreflightReceipt['cases'],
});
describe('creator blueprints differ in required actions, not just numbers', () => {
  it('has repair, free composition, state timeline and multi-step calculation without new syntax/runtime', () => {
    expect(all).toHaveLength(6);
    expect(new Set(all.map(spec => spec.templateId))).toEqual(new Set(creatorTemplateIds));
    expect(new Set(all.map(spec => buildVariantExercise(spec, 'test').rule?.kind))).toEqual(new Set(['fixed','line-sequence','variable','state-sequence','calculation']));
    for (const spec of all) {
      expect(validateVariantSpec(spec, spec.skillId)).toEqual(spec);
      const exercise = buildVariantExercise(spec, 'test');
      expect(exercise.hints).toHaveLength(3);
      if (spec.templateId === 'arithmetic.change') expect(exercise.prompt).toContain('умножением');
      expect(exercise.prompt).not.toContain(exercise.example);
      expect(Boolean(exercise.starter)).toBe(spec.templateId.includes('repair'));
      expect(variantPreflightCases(spec).map(test => test.expected)).toEqual([true,true,false]);
    }
  });
  it('rejects inconsistent data, unknown versions, arbitrary criteria and foreign IDs', () => {
    const spec = all.find(item => item.templateId === 'arithmetic.change')!;
    for (const invalid of [{ ...spec, templateVersion: 1 }, { ...spec, templateVersion: 9 }, { ...spec, passed: true },
      { ...spec, parameters: { ...spec.parameters, c: 1 } }, { ...spec, parameters: { ...spec.parameters, a: -3 } },
      { ...spec, parameters: { ...spec.parameters, operation: '+' } }, { ...spec, skillId: 'javascript.arithmetic' }]) expect(() => validateVariantSpec(invalid, spec.skillId)).toThrow();
    expect(variantSchema('python.print', ['print.postcard']).properties.templateId.enum).toEqual(['print.postcard']);
  });
  it('does not publish dynamic content without a matching real-case receipt; old authored variants remain compatible', () => {
    const spec = all[0], lesson = getPythonLesson('python-first-program')!;
    const profile = { ...createProfile(), completed: { [lesson.id]: 'historical' } };
    expect(() => createVariant(profile, lesson, lesson.exercises[0].id, spec, 'prepared', 'alternate', 'creator-0001', '2026-10-20')).toThrow(/проверку эталонных/);
    const receipt = fakeReceipt(spec);
    const published = createVariant(profile, lesson, lesson.exercises[0].id, spec, 'ai', 'alternate', 'creator-0001', '2026-10-20', { preflight: receipt, providerKind: 'local' });
    expect(published.exerciseVariants!.items['creator-0001'].preflight).toEqual(receipt);
    expect(published.exerciseVariants!.items['creator-0001'].providerKind).toBe('local');
    expect(published.attempts).toEqual([]);
    expect(published.completed).toBe(profile.completed);
    receipt.cases[0].code = 'changed after publication';
    expect(published.exerciseVariants!.items['creator-0001'].preflight!.cases[0].code).not.toBe(receipt.cases[0].code);
  });
  it('rejects receipts for other conditions, altered test programs, mismatched pass flags and unexecuted positives', () => {
    const spec = all[0], receipt = fakeReceipt(spec);
    expect(validatePreflightReceipt(spec, receipt)).toBe(receipt);
    for (const change of [ { contentFingerprint: 'different condition' }, { graderVersion: 1 }, { cases: receipt.cases.slice(0, 2) },
      { cases: receipt.cases.map((entry, index) => index ? entry : { ...entry, code: 'print("different")' }) },
      { cases: receipt.cases.map((entry, index) => index ? entry : { ...entry, actualPassed: false }) },
      { cases: receipt.cases.map((entry, index) => index ? entry : { ...entry, executionStatus: 'stopped' }) } ]) expect(() => validatePreflightReceipt(spec, { ...receipt, ...change })).toThrow();
  });
});

describe('preflight orchestration with a controlled session double, actual Python covered separately in browser tests', () => {
  const spec = all[0], exercise = buildVariantExercise(spec, 'preflight') as PythonExercise;
  const expected = exercise.rule.kind === 'fixed' ? exercise.rule.expected : '';
  const execution = (stdout: string) => ({ status: 'success' as const, stderr: '', durationMs: 1, stdout: JSON.stringify({
    protocol: 'codepath-exercise-1', stdout, stderr: '', printCalls: 1, problem: null,
    features: { variableOutput: false, calculationOutput: false },
  }) });
  it('runs separate positive, alternative and negative cases without recording learning events', async () => {
    let index = 0;
    const dispose = vi.fn(), sources: string[] = [], progress = vi.fn();
    const receipt = await preflightVariant(spec, { signal: new AbortController().signal, onProgress: progress,
      createSession: () => ({ dispose, run: async source => { sources.push(source); return execution((index++ === 2 ? expected + '?' : expected) + '\n'); } }) });
    expect(sources).toHaveLength(3); expect(sources.every(source => source.includes('__codepath_check__'))).toBe(true);
    expect(dispose).toHaveBeenCalledTimes(3); expect(progress).toHaveBeenCalledTimes(3);
    expect(receipt.cases.map(test => test.actualPassed)).toEqual([true,true,false]);
  });
  it('stops at the first mismatch or malformed protocol rather than publishing a fallback', async () => {
    const dispose = vi.fn(), run = vi.fn(async () => execution('wrong\n'));
    await expect(preflightVariant(spec, { signal: new AbortController().signal, createSession: () => ({ dispose, run }) })).rejects.toThrow(/не прошло проверку/);
    expect(run).toHaveBeenCalledTimes(1); expect(dispose).toHaveBeenCalledTimes(1);
  });
  it('cancels a pending execution and refuses to begin after cancellation', async () => {
    const controller = new AbortController(), dispose = vi.fn(), run = vi.fn(() => new Promise<never>(() => {}));
    const pending = preflightVariant(spec, { signal: controller.signal, createSession: () => ({ dispose, run }) });
    controller.abort();
    await expect(pending).rejects.toThrow(/отменена/); expect(dispose).toHaveBeenCalled();
    run.mockClear();
    await expect(preflightVariant(spec, { signal: controller.signal, createSession: () => ({ dispose, run }) })).rejects.toThrow();
    expect(run).not.toHaveBeenCalled();
  });
});

describe('state-sequence contract checks the same variable across time', () => {
  const exercise = buildVariantExercise(all.find(spec => spec.templateId === 'variable.timeline')!, 'timeline') as PythonExercise;
  const context: ExerciseContext = { lessonId: 'python-variables', exerciseId: 'timeline', practiceVersion: 1, code: '', goal: '', expected: { kind: 'state-sequence', printCalls: 2 }, help: { hintLevel: 0 }, printCalls: 2,
    execution: { status: 'success', stdout: '4\n11\n', stderr: '', durationMs: 1 }, features: { variableOutput: true, calculationOutput: false,
      variableTrace: { version: 1, supported: true, printed: [
        { value: 4, reference: true, bindings: [{ name: 'count', values: [4] }] },
        { value: 11, reference: true, bindings: [{ name: 'count', values: [4,11] }] },
      ] } } };
  it('accepts actual updates but not two independent values that produce the same output', () => {
    expect(assessExercise(exercise, context).results.every(check => check.passed)).toBe(true);
    const changed = structuredClone(context);
    changed.features!.variableTrace!.printed[1].bindings = [{ name: 'other', values: [11] }];
    expect(assessExercise(exercise, changed).diagnosis!.id).toBe('sequence-update');
    expect(assessExercise(exercise, changed).results.every(check => check.passed)).toBe(false);
  });
  it('explains text values as a type mismatch, not an invented missing assignment', () => {
    const changed = structuredClone(context);
    changed.features!.variableTrace!.printed = changed.features!.variableTrace!.printed.map(item => ({ ...item, value: String(item.value), bindings: item.bindings.map(binding => ({ ...binding, values: binding.values.map(String) })) }));
    const result = assessExercise(exercise, changed);
    expect(result.diagnosis!.id).toBe('sequence-type');
    expect(result.results.every(check => check.passed)).toBe(false);
  });
  it('rejects ready numbers and one print with newlines despite the correct stdout', () => {
    const changed = structuredClone(context);
    changed.features!.variableTrace!.printed = changed.features!.variableTrace!.printed.map(item => ({ ...item, reference: false, bindings: [] }));
    expect(assessExercise(exercise, changed).diagnosis!.id).toBe('sequence-reference');
    expect(assessExercise(exercise, { ...context, printCalls: 1 }).results.every(check => check.passed)).toBe(false);
  });
});

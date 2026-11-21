import { expect, it } from 'vitest';
import { normalizeOutputPractice, validateOutputPractice, outputReference, outputPracticeSchemaFor } from '../content/output-practice.mjs';
import { validateModelMaterial } from '../content/dynamic-contract.mjs';
import { isPracticeCheck } from '../content/practice-check.mjs';
import { validateNovelMaterial } from '../content/dynamic-guidance.mjs';
import { decodeOutput } from './dynamic-runtime';
import { applyDynamic } from './dynamic';
import { studyFacts } from './dynamic-memory';
import { isRestorableDynamic } from '../storage/dynamic-format';
import { createProfile } from '../storage/database';
import type { DynamicMaterial, LearningRequest, OutputPractice } from '../domain/dynamic';
import type { ConsoleExecution } from '../runtime/contracts';
import { material, curriculum, learningRequest } from '../../tests/dynamic-fixtures.mjs';

const at = '2026-10-26T10:00:00.000Z';
const spec = normalizeOutputPractice({ kind: 'python-output', lines: ['Привет, "мир"!', 'C:\\tmp', ''], hints: ['Сначала выбери print.', 'Каждая строка выводится отдельно.', 'Проверь кавычки и переводы строк.'] }) as OutputPractice;
const execution = (stdout: string): ConsoleExecution => ({ status: 'success', stdout, stderr: '', durationMs: 1 });
it('builds fresh topic-specific output conditions without changing the first lesson or admitting prior output lines', () => {
  const context = { node: curriculum.nodes[1], curriculum, learningRequest, recentMaterials: [{ outputLines: ['Привет, мир!'] }] };
  const schema = outputPracticeSchemaFor(context);
  const candidates = schema.properties.lines.items.enum;
  expect(candidates).toHaveLength(4);
  expect(candidates.every((line: string) => line.includes(curriculum.nodes[1].title) && !context.recentMaterials[0].outputLines.includes(line))).toBe(true);
  expect(outputPracticeSchemaFor({ ...context, recentMaterials: [{ outputLines: [candidates[0]] }] }).properties.lines.items.enum).not.toContain(candidates[0]);
  expect(outputPracticeSchemaFor({}).properties.lines.items).not.toHaveProperty('enum');
});
function content() {
  return validateModelMaterial({ ...material, practice: { kind: 'python-output', lines: spec.lines, hints: spec.hints },
    question: { prompt: 'Wrong model answer', options: ['duplicate', 'duplicate'], answer: 99, explanation: 'Untrusted' }, activitySet: { version: 1, items: [] } }, learningRequest, 'activities-v1') as DynamicMaterial;
}
it('compiles paired declarative examples without changing saved Python source or accepting malformed wrapper/source fields', () => {
  const lines = ['Пример с "кавычками"', 'C:\\tmp', 'Первая\nВторая', ''];
  const lesson = { ...material, sections: material.sections.map(section => ({ ...section, example: { lines } })), practice: { kind: 'python-output', lines: ['Результат'] } };
  const saved = validateModelMaterial({ lesson }, learningRequest, 'activities-v1');
  expect(saved.sections.every((section: any) => section.example === outputReference(lines))).toBe(true);
  expect(saved).not.toHaveProperty('lesson');
  expect(validateModelMaterial({ ...material, practice: { kind: 'python-output', lines: ['Результат'] } }, learningRequest, 'activities-v1').sections).toEqual(material.sections);
  for (const example of ['print("broken', null, { lines: ['a\rb'] }, { lines: ['ok'], execute: 'unexpected' }]) {
    const bad = { ...lesson, sections: lesson.sections.map(section => ({ ...section, example })) };
    expect(() => validateModelMaterial({ lesson: bad }, learningRequest, 'activities-v1')).toThrow();
  }
  expect(() => validateModelMaterial({ lesson, extra: true }, learningRequest, 'activities-v1')).toThrow();
});
it('allows compiled instructions for genuinely different output, while rejecting the same condition, copied prose and altered model questions', () => {
  const first = content(), recent = [{ title: first.title, examples: [], prompts: first.activitySet!.items.map(item => item.prompt), outputLines: spec.lines }];
  const second = validateModelMaterial({ ...material, practice: { kind: 'python-output', lines: ['Новый результат'] } }, learningRequest, 'activities-v1');
  expect(validateNovelMaterial(second, recent)).toBe(second);
  expect(() => validateNovelMaterial(first, recent)).toThrow();
  expect(() => validateNovelMaterial(second, [{ ...recent[0], explanations: second.sections.map((section: any) => section.body.slice(0, 500)) }])).toThrow();
  const altered = structuredClone(second); altered.activitySet.items[0].title = 'Model-edited question';
  expect(() => validateNovelMaterial(altered, recent)).toThrow();
  expect(() => validateNovelMaterial(second, [{ ...recent[0], outputLines: [123] }])).toThrow();
});
it('compiles escaped literal output and independent questions instead of trusting model reference code or quiz answers', () => {
  const result = content();
  expect(result.practice).toEqual(spec);
  expect(result.activitySet!.items).toHaveLength(5);
  expect(result.activitySet!.items.map(item => item.kind)).toEqual(['single-choice', 'multiple-choice', 'find-error', 'repair-code', 'write-code']);
  expect(JSON.stringify(result)).not.toContain('duplicate');
  expect(spec.reference).not.toContain('def solve');
  expect(() => validateOutputPractice({ ...spec, reference: 'print("forged")' })).toThrow();
  for (const altered of [{ ...spec, reference: 'print("forged")' }, { kind: 'python-output', lines: ['a\nb'], hints: spec.hints }, { kind: 'python-output', lines: ['\ud800'], hints: spec.hints }]) {
    expect(() => normalizeOutputPractice(altered)).toThrow();
  }
  expect(() => validateModelMaterial({ ...material, practice: { kind: 'python-output', lines: ['Text'], hints: spec.hints } }, { ...learningRequest, subject: { kind: 'language', key: 'cpp', title: 'C++' } }, 'activities-v1')).toThrow();
});
it('requires exact real stdout, including the last newline, and rejects crashes, long output and forged pass flags', () => {
  const expected = spec.lines.join('\n') + '\n';
  const correct = decodeOutput(spec, execution(expected));
  expect(correct.passed).toBe(true); expect(isPracticeCheck(correct, spec)).toBe(true);
  for (const output of ['', expected.trimEnd(), expected + '\n', 'wrong\n']) expect(decodeOutput(spec, execution(output)).passed).toBe(false);
  expect(decodeOutput(spec, execution('x'.repeat(12001))).error).toBeTruthy();
  expect(decodeOutput(spec, { ...execution(expected), status: 'error', error: 'SyntaxError' }).passed).toBe(false);
  expect(isPracticeCheck({ ...correct, rows: [{ ...correct.rows[0], actual: 'wrong\n' }] }, spec)).toBe(false);
  expect(isPracticeCheck({ ...correct, passed: false }, spec)).toBe(false);
});
it('persists actual attempts, blocks fabricated completion/answers and keeps private printed text out of adaptive statistics', () => {
  let profile = createProfile();
  const dispatch = (action: Parameters<typeof applyDynamic>[1]) => profile = applyDynamic(profile, action, at, crypto.randomUUID());
  const programId = 'output-program', nodeId = curriculum.nodes[0].id;
  dispatch({ kind: 'propose', program: { id: programId, createdAt: at, providerKind: 'local', request: learningRequest as LearningRequest, proposal: curriculum, materials: {}, progress: {} } });
  dispatch({ kind: 'accept', programId, curriculum });
  dispatch({ kind: 'material', programId, nodeId, material: { id: 'output-material', content: content(), createdAt: at, providerKind: 'local', validation: { version: 1, at, referencePassed: true, negativeRejected: true, activitySetVersion: 1 } } });
  dispatch({ kind: 'personalization', programId, enabled: true });
  const check = decodeOutput(spec, execution('private-console-message\n'));
  dispatch({ kind: 'activity-attempt', programId, nodeId, activityId: 'write-output', code: 'print("private-console-message")', check });
  expect(isRestorableDynamic(profile.dynamicLearning)).toBe(true);
  expect(JSON.stringify(studyFacts(profile.dynamicLearning!.programs[programId]))).not.toContain('private-console-message');
  const invalid = structuredClone(profile.dynamicLearning!);
  invalid.programs[programId].progress[nodeId].activities!.completedAt = at;
  expect(isRestorableDynamic(invalid)).toBe(false);
  const answer = structuredClone(profile.dynamicLearning!);
  answer.programs[programId].progress[nodeId].activities!.entries['read-output'] = { hintLevel: 0, attempts: [{ id: 'forged', at, passed: true, assisted: false, answers: [99] }] };
  expect(isRestorableDynamic(answer)).toBe(false);
  const forged = { ...check, passed: true };
  expect(() => dispatch({ kind: 'activity-attempt', programId, nodeId, activityId: 'write-output', code: 'print()', check: forged })).toThrow();
});

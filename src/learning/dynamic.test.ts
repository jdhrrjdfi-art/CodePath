import { describe, expect, it } from 'vitest';
import { validateLearningRequest, validateCurriculum, validateFormula, validateMaterial, formulaCases, dynamicContext, dynamicSpecification } from '../content/dynamic-contract.mjs';
import { applyDynamic, dynamicReady, emptyDynamic } from './dynamic';
import { decodeFormula, formulaSource } from './dynamic-runtime';
import { createProfile } from '../storage/database';
import { curriculum, material, learningRequest } from '../../tests/dynamic-fixtures.mjs';
import type { Curriculum, DynamicAction, DynamicMaterial, DynamicProgram, FormulaPractice, LearningRequest } from '../domain/dynamic';

const request = learningRequest as LearningRequest;
const content = material as DynamicMaterial;
const proposal = curriculum as Curriculum;
const at = '2026-10-20T09:00:00.000Z';
const program = (id = 'program-one'): DynamicProgram => ({ id, createdAt: at, providerKind: 'local', request, proposal, materials: {}, progress: {} });
function setup() {
  let profile = createProfile();
  const dispatch = (action: DynamicAction) => profile = applyDynamic(profile, action, at, crypto.randomUUID());
  dispatch({ kind: 'propose', program: program() });
  dispatch({ kind: 'accept', programId: 'program-one', curriculum: proposal });
  return { dispatch, profile: () => profile };
}
describe('universal dynamic programs, not a static lesson registry', () => {
  it('accepts an unregistered topic, custom subject and nested specializations without adding interests', () => {
    const profile = createProfile();
    const own = { ...request, subject: { kind: 'topic', key: 'own', title: 'Шейдеры освещения' } };
    expect(validateLearningRequest(own)).toEqual(own);
    expect(validateCurriculum(proposal).nodes[0].id).toBe('rectangle-area');
    const next = applyDynamic(profile, { kind: 'propose', program: program() }, at, 'event');
    expect(next.learningPreferences).toBe(profile.learningPreferences);
    expect(next.completed).toBe(profile.completed); expect(next.attempts).toBe(profile.attempts);
    expect(profile.dynamicLearning).toBeUndefined();
  });
  it('rejects cycles, unknown references, duplicate IDs and hidden executable fields', () => {
    for (const mutate of [
      (plan: Curriculum) => plan.modules[0].parentId = 'rectangles',
      (plan: Curriculum) => plan.modules[0].parentId = 'root',
      (plan: Curriculum) => plan.nodes[0].prerequisites = ['compound-area'],
      (plan: Curriculum) => plan.nodes[0].prerequisites = ['missing'],
      (plan: Curriculum) => plan.nodes[1].id = plan.nodes[0].id,
      (plan: Curriculum) => plan.nodes[1].moduleId = 'missing',
      (plan: Curriculum) => plan.nodes[1].id = 'invalid_identifier',
    ]) { const invalid = structuredClone(proposal); mutate(invalid); expect(() => validateCurriculum(invalid)).toThrow(); }
    expect(() => validateCurriculum({ ...proposal, passed: true })).toThrow();
  });
  it('freezes an accepted edited version and retains old history on an explicit revision', () => {
    const state = setup();
    expect(() => state.dispatch({ kind: 'accept', programId: 'program-one', curriculum: proposal })).toThrow();
    const old = state.profile().dynamicLearning!.programs['program-one'];
    state.dispatch({ kind: 'propose', program: { ...program('program-two'), parentId: old.id } });
    expect(state.profile().dynamicLearning!.programs['program-one']).toBe(old);
    expect(state.profile().dynamicLearning!.programs['program-two'].accepted).toBeUndefined();
    expect(() => state.dispatch({ kind: 'propose', program: { ...program('foreign'), parentId: old.id, request: { ...request, subject: { kind: 'language', key: 'javascript', title: 'JavaScript' } } } })).toThrow();
  });
  it('requires preflight, does not confuse understanding with practice, deduplicates exact materials and retains assistance', () => {
    const state = setup();
    const publish = (nodeId: string, id: string, validated = true): DynamicAction => ({ kind: 'material', programId: 'program-one', nodeId, material: { id, content, createdAt: at, providerKind: 'local', validation: validated ? { version: 1, at, referencePassed: true, negativeRejected: true } : undefined } });
    expect(() => state.dispatch(publish('rectangle-area', 'material-one', false))).toThrow();
    state.dispatch(publish('rectangle-area', 'material-one'));
    expect(dynamicReady(state.profile().dynamicLearning!.programs['program-one'], 'compound-area')).toBe(false);
    state.dispatch({ kind: 'quiz', programId: 'program-one', nodeId: 'rectangle-area', answer: 0 });
    expect(dynamicReady(state.profile().dynamicLearning!.programs['program-one'], 'compound-area')).toBe(true);
    state.dispatch(publish('compound-area', 'material-two'));
    expect(Object.keys(state.profile().dynamicLearning!.materials)).toHaveLength(1);
    expect(state.profile().completed).toEqual({});
    const check = { passed: true, rows: formulaCases(content.practice).map(test => ({ ...test, actual: test.expected, passed: true })), error: null };
    state.dispatch({ kind: 'hint', programId: 'program-one', nodeId: 'rectangle-area' });
    state.dispatch({ kind: 'solution', programId: 'program-one', nodeId: 'rectangle-area' });
    state.dispatch({ kind: 'attempt', programId: 'program-one', nodeId: 'rectangle-area', code: 'original code', check });
    const progress = state.profile().dynamicLearning!.programs['program-one'].progress['rectangle-area'];
    expect(progress.attempts[0].assisted).toBe(true); expect(progress.attempts[0].code).toBe('original code');
    expect(() => state.dispatch({ kind: 'attempt', programId: 'program-one', nodeId: 'rectangle-area', code: 'fake', check: { ...check, rows: [] } })).toThrow();
    expect(state.profile().attempts).toEqual([]);
  });
  it('does not grant code credit or fabricate a runtime for unsupported languages or disciplines', () => {
    expect(() => validateMaterial({ ...content, question: { ...content.question, answer: 24 } }, request)).toThrow();
    const noRuntime = { ...content, practice: { kind: 'unavailable', reason: 'Нет проверяющего механизма этой темы.' } };
    const own = { ...request, subject: { kind: 'language', key: 'rust', title: 'Rust' } };
    expect(validateMaterial(noRuntime, own).practice.kind).toBe('unavailable');
    expect(() => validateMaterial(content, own)).toThrow();
    expect(() => validateMaterial({ ...content, practice: { kind: 'shell', command: 'arbitrary' } }, request)).toThrow();
  });
  it('rejects arbitrary eval, unsupported operations, missing parameters, large formulas and unsafe URLs', () => {
    expect(validateFormula((({kind, ...spec}) => spec)(material.practice)).parameters).toEqual(['width', 'height']);
    expect(() => validateFormula({ ...material.practice, expression: { op: 'eval', code: '1+2' } })).toThrow();
    expect(() => validateFormula({ parameters: ['return'], expression: material.practice.expression, reference: 'pass', hints: ['a', 'b', 'c'] })).toThrow();
    for (const url of ['javascript:alert(1)', 'file:///private', 'https://127.0.0.1/private', 'https://localhost/private']) expect(() => validateMaterial({ ...content, sources: [{ title: 'Fake', url }] }, request)).toThrow();
  });
  it('minimizes model context and chooses an actual generated-content schema', () => {
    const input = { intent: 'curriculum-material', consent: true, question: 'Explain', languageId: 'dynamic', completedLessonIds: [], learningRequest: request, curriculum: proposal, nodeId: 'rectangle-area', revisionNote: '' };
    const context = dynamicContext(input);
    expect(context.node.id).toBe('rectangle-area'); expect(context.validationCapability).toBe('python-browser-v1');
    expect(context).not.toHaveProperty('profile'); expect(context).not.toHaveProperty('previousCurriculum.nodes');
    expect(dynamicSpecification(context).schema).toHaveProperty('properties.practice.anyOf.0.properties.expression.type', 'string');
    expect(() => dynamicContext({ ...input, consent: false })).toThrow();
    expect(() => dynamicContext({ ...input, profile: createProfile() })).toThrow();
  });
  it('computes expected values independently and rejects malformed, failed and coincidental runtime output', () => {
    const spec = content.practice as FormulaPractice, marker = 'test-marker:';
    expect(formulaCases(spec)[1]).toEqual({ input: [1, 2], expected: 2 });
    const execution = (stdout: string) => ({ status: 'success' as const, stdout, stderr: '', durationMs: 1 });
    expect(decodeFormula(spec, execution(marker + JSON.stringify(formulaCases(spec).map(test => test.expected))), marker).passed).toBe(true);
    expect(decodeFormula(spec, execution(marker + '[12,12,12,12,12,12,12,12]'), marker).passed).toBe(false);
    expect(decodeFormula(spec, execution(marker + '[true]'), marker).passed).toBe(false);
    expect(decodeFormula(spec, execution('unrelated output'), marker).passed).toBe(false);
    expect(decodeFormula(spec, { ...execution(''), status: 'timeout', error: 'Timeout' }, marker).passed).toBe(false);
    expect(formulaSource('def solve(width, height):\n    return width * height', spec, marker)).toContain('exec(compile(');
    expect(emptyDynamic().programs).toEqual({});
  });
});

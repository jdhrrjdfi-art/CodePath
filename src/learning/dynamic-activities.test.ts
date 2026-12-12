import { describe, expect, it } from 'vitest';
import { activityMaterial, curriculum, learningRequest, material } from '../../tests/dynamic-fixtures.mjs';
import { activityAnswer, activitySetSchema, validateActivitySet } from '../content/dynamic-activities.mjs';
import { dynamicContext, dynamicSpecification, formulaCases, validateMaterial, validateModelMaterial } from '../content/dynamic-contract.mjs';
import { applyDynamic, dynamicReady } from './dynamic';
import { studyFacts } from './dynamic-memory';
import { createProfile } from '../storage/database';
import type { DynamicAction, DynamicMaterial, DynamicProgram, LearningRequest } from '../domain/dynamic';
const at = '2026-10-22T10:00:00.000Z';
const request = learningRequest as LearningRequest;
const content = activityMaterial() as DynamicMaterial;
function setup() {
  let profile = createProfile();
  const dispatch = (action: DynamicAction) => profile = applyDynamic(profile, action, at, crypto.randomUUID());
  const program: DynamicProgram = { id: 'original', createdAt: at, providerKind: 'cloud', request, proposal: curriculum, materials: {}, progress: {} };
  dispatch({ kind: 'propose', program }); dispatch({ kind: 'accept', programId: 'original', curriculum });
  dispatch({ kind: 'material', programId: 'original', nodeId: 'rectangle-area', material: { id: 'set-one', createdAt: at, providerKind: 'cloud', content, validation: { version: 1, at, referencePassed: true, negativeRejected: true, activitySetVersion: 1 } } });
  return { dispatch, profile: () => profile, program: () => profile.dynamicLearning!.programs.original };
}
describe('versioned model-generated activity sets and factual adaptive memory', () => {
  it('constrains choice and code wire shapes while independently enforcing each activity kind', () => {
    const item = activitySetSchema.properties.items.items;
    expect(item.anyOf).toHaveLength(4);
    expect(item.anyOf.flatMap(branch=>branch.properties.kind.enum).sort()).toEqual(['single-choice', 'multiple-choice', 'find-error', 'write-code', 'repair-code', 'remove-line'].sort());
    for(const branch of item.anyOf)expect(branch.required).toHaveLength(8);
    const repair=item.anyOf.find(branch=>branch.properties.kind.enum.includes('repair-code'))!;
    expect(repair.properties.options.maxItems).toBe(0);
    expect(repair.properties.answers.maxItems).toBe(0);
    const invalidRepair=structuredClone(content);
    const repairItem=invalidRepair.activitySet!.items.find(item=>item.kind==='repair-code')!;
    repairItem.options=['incorrect choice-style repair'];repairItem.answers=[0];
    expect(()=>validateMaterial(invalidRepair,request)).toThrow('Для кодового задания');
    const invalid = structuredClone(content);
    invalid.activitySet!.items[0].answers = [0, 1];
    expect(() => validateMaterial(invalid, request)).toThrow();
    const repeated = structuredClone(content);
    repeated.activitySet!.items = repeated.activitySet!.items.map((item, index) => ({ ...item, id: 'same-kind-' + index, kind: 'single-choice', options: ['Yes', 'No'], answers: [0], starter: null }));
    expect(() => validateMaterial(repeated, request)).toThrow('Нужны разные формы заданий');
    expect(validateMaterial(content, request)).toEqual(content);
  });
  it('excludes observed unsupported model formulas from the requested schema and real parser', () => {
    const schema = dynamicSpecification({ intent: 'curriculum-material', validationCapability: 'python-formula-v1' }).schema;
    const fields = schema.properties.practice.anyOf[0].properties;
    const expressionPattern = new RegExp(fields.expression.pattern);
    expect(fields.parameters).toMatchObject({ minItems: 1, maxItems: 3, uniqueItems: true });
    expect(fields.hints).toMatchObject({ minItems: 3, maxItems: 3 });
    expect(expressionPattern.test('height * width')).toBe(true);
    for (const expression of ['height ** width', '"Привет, " + name', 'height / width']) {
      expect(expressionPattern.test(expression)).toBe(false);
      expect(() => validateModelMaterial({ ...content, practice: { kind: 'python-function', parameters: ['height', 'width'], expression, hints: ['a', 'b', 'c'] } }, request, 'activities-v1')).toThrow();
    }
  });
  it('accepts six diverse generated activities without changing legacy materials', () => {
    expect(validateMaterial(content, request)).toEqual(content);
    expect(validateMaterial(material, request)).toEqual(material);
    expect(() => validateModelMaterial(material, request, 'activities-v1')).toThrow();
    expect(content.activitySet!.items.map(item => item.kind)).toHaveLength(6);
  });
  it('rejects duplicate ids, bad keys, false credits, unsupported code and empty varieties', () => {
    for (const mutate of [
      (value: DynamicMaterial) => value.activitySet!.items[1].id = value.activitySet!.items[0].id,
      (value: DynamicMaterial) => value.activitySet!.items[0].answers = [99],
      (value: DynamicMaterial) => value.activitySet!.items[1].answers = [0, 0],
      (value: DynamicMaterial) => value.activitySet!.items[1].answers = [0],
      (value: DynamicMaterial) => value.activitySet!.items.pop(),
      (value: DynamicMaterial) => value.practice = { kind: 'unavailable', reason: 'No runtime' },
    ]) { const bad = structuredClone(content); mutate(bad); expect(() => validateMaterial(bad, request)).toThrow(); }
    expect(() => validateActivitySet({ ...content.activitySet, passed: true }, content.practice)).toThrow();
    const multiple = content.activitySet!.items[1];
    expect(activityAnswer(multiple, [1, 0])).toBe(true); expect(activityAnswer(multiple, [0])).toBe(false);
    expect(activityAnswer(multiple, [0, 1, 2])).toBe(false); expect(() => activityAnswer(multiple, [0, 0])).toThrow();
  });
  it('requires all activities rather than one quiz, records every attempt and retains assistance', () => {
    const state = setup();
    state.dispatch({ kind: 'quiz', programId: 'original', nodeId: 'rectangle-area', answer: content.question.answer });
    expect(dynamicReady(state.program(), 'compound-area')).toBe(false);
    const spec = content.practice;
    if (spec.kind !== 'python-formula-v1') throw new Error('Expected Python fixture');
    const check = { passed: true, error: null, rows: formulaCases(spec).map(row => ({ ...row, actual: row.expected, passed: true })) };
    for (const activity of content.activitySet!.items) {
      if (activity.kind === 'repair-code') state.dispatch({ kind: 'activity-solution', programId: 'original', nodeId: 'rectangle-area', activityId: activity.id });
      state.dispatch(activity.options.length ? { kind: 'activity-answer', programId: 'original', nodeId: 'rectangle-area', activityId: activity.id, answers: activity.answers } : { kind: 'activity-attempt', programId: 'original', nodeId: 'rectangle-area', activityId: activity.id, code: spec.reference, check });
    }
    expect(dynamicReady(state.program(), 'compound-area')).toBe(true);
    expect(state.program().progress['rectangle-area'].activities!.entries['repair-area'].attempts[0].assisted).toBe(true);
    expect(state.profile().completed).toEqual({}); expect(state.profile().attempts).toEqual([]);
    expect(studyFacts(state.program()).topics).toEqual([]);
    state.dispatch({ kind: 'personalization', programId: 'original', enabled: true });
    const facts = studyFacts(state.program());
    expect(facts.topics[0]).toMatchObject({ attempts: 3, passed: 3, independent: 0, assisted: 3 });
    expect(JSON.stringify(facts)).not.toContain('def solve');
  });
  it('keeps a recently revisited early topic in the personalization window', () => {
    const program = structuredClone(setup().program());
    program.personalization = { enabled: true, at: new Date().toISOString() };
    const nodes = program.accepted!.curriculum.nodes;
    program.progress = {};
    for (let i = 0; i <= 12; i++) {
      const id = 'topic-' + i;
      nodes.push({ ...nodes[0], id });
      program.progress[id] = { hintLevel: 0, attempts: [], quizPassedAt: new Date(1000 + i).toISOString() };
    }
    program.progress['topic-0'].attempts.push({ id: 'retry', at: new Date(5000).toISOString(),
      assisted: false, code: 'private', check: { passed: false, rows: [], error: 'SyntaxError' } });
    const topics = studyFacts(program).topics;
    expect(topics).toHaveLength(12);
    expect(topics.at(-1)).toMatchObject({nodeId: 'topic-0', attempts: 1, errors: ['SyntaxError']});
    expect(topics.some(topic => topic.nodeId === 'topic-1')).toBe(false);
    expect(JSON.stringify(topics)).not.toContain('private');
  });
  it('rejects a forged result and a code submission on a conceptual question', () => {
    const state = setup();
    expect(() => state.dispatch({ kind: 'activity-attempt', programId: 'original', nodeId: 'rectangle-area', activityId: 'read-return', code: '', check: { passed: true, rows: [], error: null } })).toThrow();
    expect(() => state.dispatch({ kind: 'activity-attempt', programId: 'original', nodeId: 'rectangle-area', activityId: 'write-area', code: 'def solve(): return 12', check: { passed: true, rows: [], error: null } })).toThrow();
  });
  it('uses opt-in bounded context and a new schema without sending code or a full profile', () => {
    const context = dynamicContext({ intent: 'curriculum-material', consent: true, question: 'Generate', languageId: 'dynamic', completedLessonIds: [], learningRequest: request, curriculum, nodeId: 'rectangle-area', revisionNote: '', lessonFormat: 'activities-v1', studyFacts: { version: 1, topics: [] } });
    const spec = dynamicSpecification(context);
    expect(context.validationCapability).toBe('python-browser-v1');
    expect(spec.schema.type).toBe('object');
    const lesson=spec.schema.properties.lesson;
    expect(Object.keys(lesson.properties)[0]).toBe('practice');
    expect(lesson.required[0]).toBe('practice');
    expect(lesson.properties.sections).toMatchObject({minItems:2,maxItems:3});
    expect(lesson.properties.sources.maxItems).toBe(4);
    expect(lesson.properties).not.toHaveProperty('question');
    expect(lesson.properties.practice.properties.kind.enum).toEqual(['model-review-v1']);
    expect(lesson.properties.practice.required).toContain('activitySet');
    expect(spec.instructions).toContain('10–15'); expect(context).not.toHaveProperty('profile');
    expect(() => dynamicContext({ ...context, profile: {} })).toThrow();
  });
});

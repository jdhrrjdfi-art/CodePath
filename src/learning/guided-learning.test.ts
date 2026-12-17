import { describe, expect, it } from 'vitest';
import { activityMaterial, curriculum, learningRequest } from '../../tests/dynamic-fixtures.mjs';
import { dynamicContext, formulaCases, validateMaterial } from '../content/dynamic-contract.mjs';
import { activityComparisonKey, validateGuidance, validateNovelMaterial, guidanceSpecification } from '../content/dynamic-guidance.mjs';
import { generationEnvelope } from '../ai/generation-jobs';
import { createProfile } from '../storage/database';
import { applyDynamic } from './dynamic';
import { guidedWork, guidanceContext } from './guided-learning';
import type { DynamicAction, DynamicMaterial, LearningRequest } from '../domain/dynamic';

const at = '2026-10-22T15:00:00Z';
const content = activityMaterial() as DynamicMaterial;
function setup(lesson = content) {
  let profile = createProfile();
  const dispatch = (action: DynamicAction) => { profile = applyDynamic(profile, action, at, crypto.randomUUID()); };
  dispatch({ kind: 'propose', program: { id: 'guided', createdAt: at, providerKind: 'cloud', request: learningRequest as LearningRequest, proposal: curriculum, materials: {}, progress: {}, guide: { version: 1, enabled: true, currentNodeId: 'rectangle-area', requested: [], decisions: [] } } });
  const program = () => profile.dynamicLearning!.programs.guided;
  const state = () => profile.dynamicLearning!;
  const save = () => dispatch({ kind: 'material', programId: 'guided', nodeId: 'rectangle-area', material: { id: 'first-material', content: lesson, createdAt: at, providerKind: 'cloud', validation: { version: 1, at, referencePassed: true, negativeRejected: true, activitySetVersion: 1 } } });
  const complete = () => {
    for (const activity of lesson.activitySet!.items) {
      if (['write-code', 'repair-code', 'remove-line'].includes(activity.kind) && lesson.practice.kind === 'python-formula-v1') dispatch({ kind: 'activity-attempt', programId: 'guided', nodeId: 'rectangle-area', activityId: activity.id, code: lesson.practice.reference, check: { passed: true, error: null, rows: formulaCases(lesson.practice).map(row => ({ ...row, actual: row.expected, passed: true })) } });
      else dispatch({ kind: 'activity-answer', programId: 'guided', nodeId: 'rectangle-area', activityId: activity.id, answers: activity.answers });
    }
  };
  return { profile: () => profile, state, program, dispatch, save, complete };
}

describe('guided AI learning with actual event facts, not model grades', () => {
  it('offers only actual available next steps and paired decision fields, without allowing premature finish or repeated reinforcement', () => {
    const context = { curriculum, node: curriculum.nodes[0], guidance: { completedNodeIds: ['rectangle-area'], reinforcedNodeIds: [] } };
    const options = guidanceSpecification(context).schema.properties.decision.anyOf;
    expect(options.find((option: any) => option.properties.kind.enum[0] === 'continue').properties.nextNodeId.enum).toEqual(['compound-area']);
    expect(options.some((option: any) => option.properties.kind.enum[0] === 'finish')).toBe(false);
    const decision = { kind: 'continue', nextNodeId: 'compound-area', reinforcement: null, reason: 'The first topic is completed.' };
    expect(validateGuidance({ decision }, context)).toEqual(decision);
    expect(() => validateGuidance({ decision, extra: true }, context)).toThrow();
    expect(() => validateGuidance({ decision: { ...decision, nextNodeId: 'unknown' } }, context)).toThrow();
    const repeated = { ...context, guidance: { ...context.guidance, reinforcedNodeIds: ['rectangle-area'] } };
    expect(guidanceSpecification(repeated).schema.properties.decision.anyOf.map((option: any) => option.properties.kind.enum[0])).toEqual(['continue']);
    const finished = { ...context, node: curriculum.nodes[1], guidance: { completedNodeIds: curriculum.nodes.map(node => node.id), reinforcedNodeIds: [] } };
    expect(guidanceSpecification(finished).schema.properties.decision.anyOf.some((option: any) => option.properties.kind.enum[0] === 'finish')).toBe(true);
  });
  it('requires a distinct reinforcement that can run in the selected Node.js environment', () => {
    const node = curriculum.nodes[0];
    const context = {
      curriculum, node,
      learningRequest: { ...learningRequest, subject: { kind: 'language', title: 'JavaScript' } },
      guidance: { completedNodeIds: [node.id], reinforcedNodeIds: [] },
    };
    const decision = {
      kind: 'reinforce', nextNodeId: node.id, reason: 'Нужно ещё одно короткое упражнение.',
      reinforcement: { title: 'Тип события', outcome: 'Передать функции обычный объект события и вывести его тип.' },
    };
    expect(() => validateGuidance({ decision: { ...decision, reinforcement: { ...decision.reinforcement, title: node.title } } }, context)).toThrow(/повторяет/);
    expect(() => validateGuidance({ decision: { ...decision, reinforcement: { ...decision.reinforcement, outcome: 'Найти кнопку через document.querySelector.' } } }, context)).toThrow(/браузерный API/);
    const click = { ...decision, reinforcement: { ...decision.reinforcement, outcome: 'Обработай клик по элементу и выведи его тип в консоли.' } };
    expect(() => validateGuidance({ decision: click }, context)).toThrow(/браузерный API/);
    click.reinforcement.outcome = 'Имитируй клик по элементу обычным объектом и передай его функции.';
    expect(validateGuidance({ decision: click }, context)).toEqual(click);
    expect(validateGuidance({ decision }, context)).toEqual(decision);
    expect(guidanceSpecification(context).instructions).toContain('Node.js');
  });

  it('accepts the chosen program without mastering anything, reserves generation once and preserves the ledger across reload', () => {
    const fixture = setup();
    expect(fixture.program().accepted?.curriculum).toEqual(curriculum);
    expect(fixture.program().progress).toEqual({});
    expect(fixture.profile().attempts).toEqual([]);
    const work = guidedWork(fixture.program(), fixture.state())!;
    expect(work.input.intent).toBe('curriculum-material');
    fixture.dispatch({ kind: 'guided-reserve', programId: 'guided', key: work.key });
    expect(guidedWork(fixture.program(), fixture.state())).toBeNull();
    const restored = JSON.parse(JSON.stringify(fixture.state()));
    expect(guidedWork(restored.programs.guided, restored)).toBeNull();
    expect(() => fixture.dispatch({ kind: 'guided-reserve', programId: 'guided', key: work.key })).toThrow();
  });

  it('waits for all required activities and uses their factual errors for the next model decision', () => {
    const fixture = setup(); fixture.save();
    expect(guidedWork(fixture.program(), fixture.state())).toBeNull();
    const firstActivity = content.activitySet!.items[0];
    fixture.dispatch({ kind: 'activity-hint', programId: 'guided', nodeId: 'rectangle-area', activityId: firstActivity.id });
    fixture.dispatch({ kind: 'activity-solution', programId: 'guided', nodeId: 'rectangle-area', activityId: firstActivity.id });
    fixture.dispatch({ kind: 'activity-answer', programId: 'guided', nodeId: 'rectangle-area', activityId: content.activitySet!.items[0].id, answers: [1] });
    fixture.complete();
    const work = guidedWork(fixture.program(), fixture.state())!;
    expect(work.input.intent).toBe('curriculum-next');
    expect(work.input.studyFacts!.topics[0].quizMistakes).toBe(1);
    const topic = work.input.studyFacts!.topics[0];
    expect(topic.taskAttempts).toBe(7);
    expect(topic.hintUses).toBe(1);
    expect(topic.solutionViews).toBe(1);
    expect(topic.activityKinds?.find(item => item.kind === firstActivity.kind)).toEqual({ kind: firstActivity.kind, attempts: 2, passed: 1, assistedAttempts: 2 });
    expect(dynamicContext(generationEnvelope(work.input)).guidance.completedNodeIds).toEqual(['rectangle-area']);
    expect(JSON.stringify(work.input.studyFacts)).not.toMatch(/def solve|Вернуть площадь/);
  });

  it('aggregates different exercises of the same kind into valid guidance facts, preserving counters', () => {
    const lesson = structuredClone(content);
    const first = lesson.activitySet!.items[0];
    const extra = { ...first, id: 'extra-choice', prompt: 'В другом примере что возвращается вызывающему коду?' };
    lesson.activitySet!.items.push(extra);
    const fixture = setup(lesson); fixture.save();
    fixture.dispatch({ kind: 'activity-answer', programId: 'guided', nodeId: 'rectangle-area', activityId: first.id, answers: [1] });
    fixture.dispatch({ kind: 'activity-hint', programId: 'guided', nodeId: 'rectangle-area', activityId: extra.id });
    fixture.complete();
    const work = guidedWork(fixture.program(), fixture.state())!;
    const topic = work.input.studyFacts!.topics[0];
    expect(topic.taskAttempts).toBe(8);
    expect(topic.activityKinds?.filter(row => row.kind === 'single-choice')).toEqual([
      { kind: 'single-choice', attempts: 3, passed: 2, assistedAttempts: 1 },
    ]);
    expect(dynamicContext(generationEnvelope(work.input)).guidance.completedNodeIds).toEqual(['rectangle-area']);
    expect(JSON.stringify(work.input.studyFacts)).not.toContain(extra.prompt);
  });

  it('inserts a real model-authored reinforcement into the same program without changing old content, evidence or language', () => {
    const fixture = setup(); fixture.save(); fixture.complete();
    const before = structuredClone(fixture.program());
    const oldMaterial = structuredClone(fixture.state().materials);
    const id = crypto.randomUUID();
    fixture.dispatch({ kind: 'guided-decision', programId: 'guided', nodeId: 'rectangle-area', id, decision: { kind: 'reinforce', nextNodeId: 'rectangle-area', reinforcement: { title: 'Другой расчёт размеров', outcome: 'Объяснить возвращаемое значение без подсказки.' }, reason: 'В фактической истории есть ошибка в вопросе про return.' } });
    const nodeId = 'review-' + id;
    expect(fixture.program().guide?.currentNodeId).toBe(nodeId);
    expect(fixture.program().accepted!.curriculum.nodes[1]).toMatchObject({ id: nodeId, prerequisites: ['rectangle-area'] });
    expect(fixture.program().materials).toEqual(before.materials);
    expect(fixture.program().progress).toEqual(before.progress);
    expect(fixture.state().materials).toEqual(oldMaterial);
    expect(fixture.program().request).toEqual(before.request);
    expect(guidedWork(fixture.program(), fixture.state())?.input.nodeId).toBe(nodeId);
  });

  it('rejects unknown, premature and repeated reinforcement decisions and honours pause', () => {
    const fixture = setup(); fixture.save(); fixture.complete();
    const context = dynamicContext(generationEnvelope(guidedWork(fixture.program(), fixture.state())!.input));
    for (const decision of [
      { kind: 'continue', nextNodeId: 'javascript-other', reinforcement: null, reason: 'Unknown' },
      { kind: 'finish', nextNodeId: null, reinforcement: null, reason: 'Too early' },
      { kind: 'continue', nextNodeId: 'rectangle-area', reinforcement: null, reason: 'Already completed' },
    ]) expect(() => validateGuidance(decision, context)).toThrow();
    expect(validateGuidance({ kind: 'continue', nextNodeId: 'compound-area', reinforcement: null, reason: 'Следующая доступная тема.' }, context).nextNodeId).toBe('compound-area');
    expect(() => validateGuidance({ kind: 'reinforce', nextNodeId: 'rectangle-area', reinforcement: { title: 'Повтор', outcome: 'Повторить' }, reason: 'Again' }, { ...context, guidance: { ...guidanceContext(fixture.program()), reinforcedNodeIds: ['rectangle-area'] } })).toThrow();
    fixture.dispatch({ kind: 'guided-enable', programId: 'guided', enabled: false });
    expect(guidedWork(fixture.program(), fixture.state())).toBeNull();
    fixture.dispatch({ kind: 'guided-enable', programId: 'guided', enabled: true });
    expect(guidedWork(fixture.program(), fixture.state())?.input.intent).toBe('curriculum-next');
    fixture.dispatch({ kind: 'personalization', programId: 'guided', enabled: false });
    expect(guidedWork(fixture.program(), fixture.state())).toBeNull();
  });

  it('rejects copied prompts/examples without pretending to prove semantic uniqueness', () => {
    const recent = [{ title: content.title, examples: content.sections.flatMap(section => section.example ? [section.example] : []), prompts: content.activitySet!.items.map(item => item.prompt) }];
    expect(() => validateNovelMaterial(content, recent)).toThrow();
    const novel = structuredClone(content);
    novel.sections.forEach(section => { if (section.example) section.example += '\nprint(23)'; });
    novel.activitySet!.items.forEach(item => { item.prompt += ' Используй другой сюжет.'; });
    expect(validateNovelMaterial(novel, recent)).toBe(novel);
    expect(() => validateNovelMaterial(novel, [{ ...recent[0], prompts: [], examples: [], explanations: novel.sections.map(section => section.body.slice(0, 500)) }])).toThrow();
    novel.activitySet!.items[1].prompt = novel.activitySet!.items[0].prompt;
    expect(() => validateNovelMaterial(novel)).toThrow();
  });
  it('keeps old saved materials readable even when their prompts repeat, while rejecting the same text as a new generation', () => {
    const legacy = structuredClone(content);
    legacy.activitySet!.items[1].prompt = legacy.activitySet!.items[0].prompt;
    expect(validateMaterial(legacy, learningRequest)).toEqual(legacy);
    expect(() => validateNovelMaterial(legacy)).toThrow();
  });
  it('accepts an existing question stem for new choices but rejects the same choices reordered', () => {
    const prior = content.activitySet!.items[0];
    const recent = [{ title: content.title, examples: [], prompts: [prior.prompt], activityKeys: [activityComparisonKey(prior)] }];
    const next = structuredClone(content);
    const question = next.activitySet!.items[0];
    question.options.reverse();
    question.answers = question.answers.map(index => question.options.length - index - 1);
    expect(() => validateNovelMaterial(next, recent)).toThrow('повторила условие');
    question.options[0] = 'Другой вариант ответа';
    expect(validateNovelMaterial(next, recent)).toBe(next);
  });
});

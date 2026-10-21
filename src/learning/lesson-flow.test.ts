import { describe, expect, it } from 'vitest';
import { firstWebFlow, getLessonFlow } from '../content/lesson-flows';
import { createProfile } from '../storage/database';
import { applyLearningEvent, canPractice, getLearningProgress, shouldShowPractice } from './lesson-flow';
import type { Profile } from '../domain/types';

const at = '2026-10-18T18:00:00.000Z';
const flow = firstWebFlow;

function readTheory(initial: Profile = createProfile()) {
  return flow.steps.reduce((profile, step) => applyLearningEvent(profile, flow, { type: 'read', stepId: step.id }, at), initial);
}

describe('independent lesson preparation', () => {
  it('resumes started Python practice without treating the optional editor guide as a prerequisite', () => {
    const python = getLessonFlow('python-variables')!;
    let profile = python.steps.reduce((previous, step) => applyLearningEvent(previous, python, { type: 'read', stepId: step.id }, at), createProfile());
    profile = applyLearningEvent(profile, python, { type: 'answer', optionId: python.question.correctOptionId }, at);
    expect(shouldShowPractice(profile, python)).toBe(false);
    profile = applyLearningEvent(profile, python, { type: 'practice' }, at);
    expect(getLearningProgress(profile, python).practiceOpenedAt).toBe(at);
    expect(profile.lessonPractice).toBeUndefined();
    expect(getLearningProgress(profile, python).editorGuide).toBeUndefined();
    expect(shouldShowPractice(profile, python)).toBe(true);
    expect(shouldShowPractice(profile, python, 'theory')).toBe(false);
  });

  it('does not bypass the understanding check because an old practice record exists', () => {
    const python = getLessonFlow('python-variables')!;
    const profile = createProfile();
    expect(applyLearningEvent(profile, python, { type: 'practice' }, at)).toBe(profile);
    profile.lessonPractice = { [python.lessonId]: { schemaVersion: 1, versions: { '1': { version: 1, currentExerciseId: 'variable-change', exercises: {} } } } };
    expect(shouldShowPractice(profile, python)).toBe(false);
    expect(shouldShowPractice(profile, python, 'practice')).toBe(false);
  });
  it('registers preparation for exactly one existing lesson', () => {
    expect(flow.lessonId).toBe('hello-web');
    expect(getLessonFlow('make-space')).toBeUndefined();
    expect(new Set(flow.steps.map((step) => step.id)).size).toBe(flow.steps.length);
    expect(flow.question.options.some((option) => option.id === flow.question.correctOptionId)).toBe(true);
  });

  it('does not unlock practice or count an attempt after reading alone', () => {
    const profile = readTheory();
    expect(getLearningProgress(profile, flow).phase).toBe('understanding');
    expect(canPractice(profile, flow)).toBe(false);
    expect(profile.completed).toEqual({});
    expect(profile.attempts).toEqual([]);
  });

  it('rejects jumping ahead, unknown steps and answers before theory', () => {
    const profile = createProfile();
    expect(applyLearningEvent(profile, flow, { type: 'read', stepId: flow.steps[2].id }, at)).toBe(profile);
    expect(applyLearningEvent(profile, flow, { type: 'visit', stepId: flow.steps[1].id }, at)).toBe(profile);
    expect(applyLearningEvent(profile, flow, { type: 'read', stepId: 'unknown' }, at)).toBe(profile);
    expect(applyLearningEvent(profile, flow, { type: 'answer', optionId: flow.question.correctOptionId }, at)).toBe(profile);
    expect(applyLearningEvent(profile, flow, { type: 'guide', status: 'completed' }, at)).toBe(profile);
  });

  it('remembers read steps without duplicates and permits revisiting', () => {
    let profile = readTheory();
    profile = applyLearningEvent(profile, flow, { type: 'visit', stepId: flow.steps[0].id }, at);
    profile = applyLearningEvent(profile, flow, { type: 'read', stepId: flow.steps[0].id }, at);
    expect(getLearningProgress(profile, flow).completedStepIds).toEqual(flow.steps.map((step) => step.id));
    expect(getLearningProgress(profile, flow).currentStepId).toBe(flow.steps[1].id);
    expect(getLearningProgress(profile, flow).phase).toBe('theory');
  });

  it('wrong answers remain locked and correct answers unlock only preparation', () => {
    let profile = readTheory();
    expect(applyLearningEvent(profile, flow, { type: 'answer', optionId: 'unknown' }, at)).toBe(profile);
    profile = applyLearningEvent(profile, flow, { type: 'answer', optionId: 'link' }, at);
    expect(canPractice(profile, flow)).toBe(false);
    expect(getLearningProgress(profile, flow).lastAnswer).toBe('link');
    profile = applyLearningEvent(profile, flow, { type: 'answer', optionId: flow.question.correctOptionId }, at);
    expect(canPractice(profile, flow)).toBe(true);
    expect(getLearningProgress(profile, flow).understandingPassedAt).toBe(at);
    expect(profile.completed).toEqual({});
    expect(profile.attempts).toEqual([]);
    profile = applyLearningEvent(profile, flow, { type: 'answer', optionId: 'literal' }, at);
    expect(canPractice(profile, flow)).toBe(true);
  });

  it('preserves the legacy profile, independent entries, drafts keys and completed access', () => {
    const legacy: Profile = {
      version: 1, completed: { 'hello-web': at, unknown: at },
      attempts: [{ lessonId: 'hello-web', at, passed: true, failedTests: [] }],
      settings: { theme: 'light', fontSize: 16, wordWrap: false },
    };
    expect(canPractice(legacy, flow)).toBe(true);
    expect(getLearningProgress(legacy, flow).completedStepIds).toEqual([]);
    const next = applyLearningEvent(legacy, flow, { type: 'read', stepId: flow.steps[0].id }, at);
    expect(next.completed).toBe(legacy.completed);
    expect(next.attempts).toBe(legacy.attempts);
    expect(next.settings).toBe(legacy.settings);
    expect(next.version).toBe(1);
    expect(canPractice(next, flow)).toBe(true);
    const anotherCourse = { ...flow, lessonId: 'future-independent' };
    expect(canPractice(next, anotherCourse)).toBe(false);
  });

  it('versions new preparation without destroying stored completion or unrelated entries', () => {
    const profile = readTheory();
    const updatedFlow = { ...flow, version: 2 };
    expect(getLearningProgress(profile, updatedFlow).completedStepIds).toEqual([]);
    expect(profile.lessonLearning?.['hello-web'].completedStepIds).toHaveLength(4);
    expect(canPractice({ ...profile, completed: { 'hello-web': at } }, updatedFlow)).toBe(true);
  });

  it('persists guide completion and skipping distinctly without affecting practice results', () => {
    const prepared = applyLearningEvent(readTheory(), flow, { type: 'answer', optionId: flow.question.correctOptionId }, at);
    const skipped = applyLearningEvent(prepared, flow, { type: 'guide', status: 'skipped' }, at);
    expect(getLearningProgress(skipped, flow).editorGuide).toEqual({ status: 'skipped', at });
    const completed = applyLearningEvent(skipped, flow, { type: 'guide', status: 'completed' }, at);
    expect(getLearningProgress(completed, flow).editorGuide).toEqual({ status: 'completed', at });
    expect(completed.completed).toEqual({});
    expect(completed.attempts).toEqual([]);
  });
});

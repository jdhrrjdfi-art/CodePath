import { describe, expect, it } from 'vitest';
import { accountProgress, mergeAccountProgress, mergeAccountProgressWithLocal } from './progress.js';
import { firstWebFlow } from '../content/lesson-flows';
import { applyLearningEvent } from '../learning/lesson-flow';
import { createProfile } from '../storage/database';

const lesson = firstWebFlow.lessonId;
const earlier = '2026-12-17T12:00:00.000Z';
const later = '2026-12-17T12:10:00.000Z';
const first = firstWebFlow.steps[0].id;
const last = firstWebFlow.steps.at(-1)!.id;
const correct = firstWebFlow.question.correctOptionId;
const wrong = firstWebFlow.question.options.find(option => option.id !== correct)!.id;

function readAll() {
  return firstWebFlow.steps.reduce((profile, step) =>
    applyLearningEvent(profile, firstWebFlow, { type: 'read', stepId: step.id }, earlier), createProfile());
}

describe('account lesson progress merge', () => {
  it('does not send a passed checkpoint back to a stale device’s theory and answer', () => {
    const beforeAnswer = readAll();
    const passed = applyLearningEvent(beforeAnswer, firstWebFlow, { type: 'answer', optionId: correct }, later);
    const wrongAnswer = applyLearningEvent(beforeAnswer, firstWebFlow, { type: 'answer', optionId: wrong }, earlier);
    const stale = applyLearningEvent(wrongAnswer, firstWebFlow, { type: 'visit', stepId: first }, earlier);
    const result = mergeAccountProgress(accountProgress(passed), accountProgress(stale));
    expect(result.lessonLearning[lesson]).toMatchObject({
      phase: 'understanding', currentStepId: last, lastAnswer: correct, understandingPassedAt: later,
      completedStepIds: firstWebFlow.steps.map(step => step.id),
    });
    expect(mergeAccountProgressWithLocal(passed, accountProgress(stale)).lessonLearning?.[lesson]).toEqual(result.lessonLearning[lesson]);
  });

  it('does not undo a deliberate return to theory on a device that already knows it passed', () => {
    const passed = applyLearningEvent(readAll(), firstWebFlow, { type: 'answer', optionId: correct }, earlier);
    const review = applyLearningEvent(passed, firstWebFlow, { type: 'visit', stepId: first }, later);
    const result = mergeAccountProgress(accountProgress(passed), accountProgress(review));
    expect(result.lessonLearning[lesson]).toMatchObject({
      phase: 'theory', currentStepId: first, lastAnswer: correct, understandingPassedAt: earlier,
    });
  });

  it('retains ordinary navigation without an earned checkpoint and respects a higher content version', () => {
    const before = readAll();
    const review = applyLearningEvent(before, firstWebFlow, { type: 'visit', stepId: first }, later);
    expect(mergeAccountProgress(accountProgress(before), accountProgress(review)).lessonLearning[lesson])
      .toMatchObject({ phase: 'theory', currentStepId: first });
    const passed = applyLearningEvent(before, firstWebFlow, { type: 'answer', optionId: correct }, earlier);
    const revised = applyLearningEvent(createProfile(), { ...firstWebFlow, version: firstWebFlow.version + 1 }, { type: 'visit', stepId: first }, later);
    const next = mergeAccountProgress(accountProgress(passed), accountProgress(revised)).lessonLearning[lesson];
    expect(next).toMatchObject({ contentVersion: firstWebFlow.version + 1, phase: 'theory', currentStepId: first });
    expect(next.understandingPassedAt).toBeUndefined();
  });
});

it('does not count a legacy timestamp and the same normalized result as separate attempts', () => {
  const local = createProfile();
  const attempt = { lessonId: lesson, at: '2026-12-17T12:00:00Z', passed: true, failedTests: [] };
  local.attempts.push(attempt);
  const remote = accountProgress({ ...local, attempts: [
    { ...attempt, at: '2026-12-17T15:00:00+03:00' },
    { ...attempt, at: later },
  ] });
  const merged = mergeAccountProgressWithLocal(local, remote);
  expect(merged.attempts).toEqual([attempt, { ...attempt, at: later }]);
});
import { describe, expect, it } from 'vitest';
import { firstPythonLesson as lesson } from '../content/python-course';
import { getLessonFeedback } from '../content/catalog';
import { createProfile } from '../storage/database';
import { assessExercise } from './exercise-feedback';
import { exerciseDraftId, practiceProgress, recordExerciseCheck, reinforcementDraftId, startReinforcement, updateExerciseHelp, visitExercise } from './practice-progress';
import type { ExerciseContext } from '../domain/practice';

const at = '2026-10-19T00:00:00Z';
const originalId = lesson.exercises[0].id;
const variant = lesson.reinforcements![originalId];
function withSolution() { return updateExerciseHelp(createProfile(), lesson, originalId, 'solution', at); }
function assessment() {
  const context: ExerciseContext = { lessonId: lesson.id, exerciseId: variant.id, reinforcementOf: originalId, practiceVersion: 2,
    code: 'print("До встречи!")', goal: variant.prompt, expected: { kind: 'fixed', text: 'До встречи!', printCalls: 1 },
    execution: { status: 'success', stdout: 'До встречи!\n', stderr: '', durationMs: 1 }, printCalls: 1, help: { hintLevel: 0 } };
  return assessExercise(variant, context);
}

describe('separate reinforcement attempts', () => {
  it('has one prepared variant for each original exercise without changing lesson length', () => {
    expect(lesson.exercises).toHaveLength(3);
    expect(Object.keys(lesson.reinforcements!)).toEqual(lesson.exercises.map((exercise) => exercise.id));
    for (const exercise of Object.values(lesson.reinforcements!)) { expect(exercise.starter).toBe(''); expect(exercise.solutionExplanation).toBeTruthy(); }
    expect(getLessonFeedback(lesson.id, variant.id + ':output')).toContain('До встречи');
  });
  it('requires explicit solution disclosure and does not bypass locked exercises', () => {
    const profile = createProfile();
    expect(startReinforcement(profile, lesson, originalId, at)).toBe(profile);
    expect(startReinforcement(withSolution(), lesson, lesson.exercises[2].id, at)).toEqual(withSolution());
  });
  it('preserves the original result, history and helper flags on start and return', () => {
    const profile = withSolution();
    profile.completed[lesson.id] = 'historical';
    const started = startReinforcement(profile, lesson, originalId, at);
    const progress = practiceProgress(started, lesson);
    expect(progress.currentReinforcementOf).toBe(originalId);
    expect(progress.exercises[originalId].help).toEqual(practiceProgress(profile, lesson).exercises[originalId].help);
    expect(started.completed).toEqual(profile.completed);
    const returned = visitExercise(started, lesson, originalId);
    expect(practiceProgress(returned, lesson).currentReinforcementOf).toBeUndefined();
    expect(practiceProgress(returned, lesson).exercises[originalId].reinforcement).toEqual(progress.exercises[originalId].reinforcement);
    expect(exerciseDraftId(lesson, originalId)).not.toBe(reinforcementDraftId(lesson, originalId));
  });
  it('records a genuine variant check separately, never completing the main exercise or lesson', () => {
    const started = startReinforcement(withSolution(), lesson, originalId, at);
    const checked = recordExerciseCheck(started, lesson, assessment(), at);
    const progress = practiceProgress(checked, lesson);
    expect(progress.exercises[originalId].reinforcement?.passedAt).toBe(at);
    expect(progress.exercises[originalId].passedAt).toBeUndefined();
    expect(checked.completed).toEqual({});
    expect(progress.completed).toHaveLength(0);
    expect(checked.attempts[0]).toMatchObject({ passed: true, reinforcementOf: originalId, assistance: { hintLevel: 0, relatedSolutionViewedAt: at } });
    expect(recordExerciseCheck(withSolution(), lesson, assessment(), at).attempts).toEqual([]);
  });
  it('keeps variant help independent and never forgets a viewed original solution', () => {
    const started = startReinforcement(withSolution(), lesson, originalId, at);
    const hinted = updateExerciseHelp(started, lesson, originalId, 'similar-example', at, true);
    const progress = practiceProgress(hinted, lesson);
    expect(progress.exercises[originalId].help.hintLevel).toBe(0);
    expect(progress.exercises[originalId].reinforcement?.help).toMatchObject({ hintLevel: 2, similarExampleViewedAt: at, relatedSolutionViewedAt: at });
    expect(startReinforcement(hinted, lesson, originalId, 'later')).toEqual(hinted);
  });
});

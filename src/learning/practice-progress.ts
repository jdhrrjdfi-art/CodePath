import type { PythonLesson } from '../domain/python';
import type { ExerciseAssessment, ExerciseHelpAction, ExerciseHelpState, PracticeVersionProgress } from '../domain/practice';
import type { Profile } from '../domain/types';

export function practiceProgress(profile: Profile, lesson: PythonLesson) {
  const stored = profile.lessonPractice?.[lesson.id]?.versions[String(lesson.practiceVersion)];
  const progress: PracticeVersionProgress = stored ?? { version: lesson.practiceVersion, currentExerciseId: lesson.exercises[0].id, exercises: {} };
  const completed = lesson.exercises.filter((exercise) => progress.exercises[exercise.id]?.passedAt);
  return { ...progress, completed, total: lesson.exercises.length, legacyCompleted: Boolean(profile.completed[lesson.id] && !progress.completedAt) };
}

export function exerciseUnlocked(profile: Profile, lesson: PythonLesson, exerciseId: string) {
  const progress = practiceProgress(profile, lesson);
  const index = lesson.exercises.findIndex((exercise) => exercise.id === exerciseId);
  return index >= 0 && lesson.exercises.slice(0, index).every((exercise) => progress.exercises[exercise.id]?.passedAt);
}

function savePractice(profile: Profile, lesson: PythonLesson, progress: PracticeVersionProgress): Profile {
  const container = profile.lessonPractice?.[lesson.id];
  return { ...profile, lessonPractice: { ...profile.lessonPractice, [lesson.id]: {
    ...container, schemaVersion: 1, versions: { ...container?.versions, [String(lesson.practiceVersion)]: progress },
  } } };
}

export function visitExercise(profile: Profile, lesson: PythonLesson, exerciseId: string): Profile {
  if (!exerciseUnlocked(profile, lesson, exerciseId)) return profile;
  const { completed: _completed, total: _total, legacyCompleted: _legacy, ...progress } = practiceProgress(profile, lesson);
  return savePractice(profile, lesson, { ...progress, currentExerciseId: exerciseId, currentReinforcementOf: undefined });
}

export function startReinforcement(profile: Profile, lesson: PythonLesson, exerciseId: string, at: string): Profile {
  if (!lesson.reinforcements?.[exerciseId] || !exerciseUnlocked(profile, lesson, exerciseId)) return profile;
  const { completed: _completed, total: _total, legacyCompleted: _legacy, ...progress } = practiceProgress(profile, lesson);
  const exercise = progress.exercises[exerciseId];
  if (!exercise?.help.solutionViewedAt) return profile;
  const reinforcement = exercise.reinforcement ?? { version: 1 as const, startedAt: at, help: { hintLevel: 0, relatedSolutionViewedAt: exercise.help.solutionViewedAt } };
  return savePractice(profile, lesson, { ...progress, currentExerciseId: exerciseId, currentReinforcementOf: exerciseId,
    exercises: { ...progress.exercises, [exerciseId]: { ...exercise, reinforcement } } });
}

export function updateExerciseHelp(profile: Profile, lesson: PythonLesson, exerciseId: string, action: ExerciseHelpAction, at: string, reinforcement = false): Profile {
  if (!exerciseUnlocked(profile, lesson, exerciseId)) return profile;
  const { completed: _completed, total: _total, legacyCompleted: _legacy, ...progress } = practiceProgress(profile, lesson);
  const exercise = progress.exercises[exerciseId] ?? { help: { hintLevel: 0 } };
  if (reinforcement && !exercise.reinforcement) return profile;
  const previous = reinforcement ? exercise.reinforcement!.help : exercise.help;
  const help: ExerciseHelpState = action === 'solution' ? { ...previous, solutionViewedAt: previous.solutionViewedAt ?? at }
    : action === 'similar-example' ? { ...previous, hintLevel: Math.max(2, previous.hintLevel), similarExampleViewedAt: previous.similarExampleViewedAt ?? at }
    : { ...previous, hintLevel: Math.min(3, previous.hintLevel + 1) };
  const next = reinforcement ? { ...exercise, reinforcement: { ...exercise.reinforcement!, help } } : { ...exercise, help };
  return savePractice(profile, lesson, { ...progress, exercises: { ...progress.exercises, [exerciseId]: next } });
}

export function recordExerciseCheck(profile: Profile, lesson: PythonLesson, assessment: ExerciseAssessment, at: string): Profile {
  const { context, results } = assessment;
  if (context.lessonId !== lesson.id || context.practiceVersion !== lesson.practiceVersion || !exerciseUnlocked(profile, lesson, context.reinforcementOf ?? context.exerciseId)) return profile;
  if (results.length !== 2 || results[0].id !== context.exerciseId + ':output' || results[1].id !== context.exerciseId + ':print') return profile;
  const passed = context.execution.status === 'success' && results.every((result) => result.passed);
  const { completed: _completed, total: _total, legacyCompleted: _legacy, ...progress } = practiceProgress(profile, lesson);
  if (context.reinforcementOf) {
    const parent = progress.exercises[context.reinforcementOf];
    const variant = lesson.reinforcements?.[context.reinforcementOf];
    if (!parent?.reinforcement || variant?.id !== context.exerciseId) return profile;
    const reinforcement = { ...parent.reinforcement, passedAt: passed ? parent.reinforcement.passedAt ?? at : parent.reinforcement.passedAt };
    const saved = savePractice(profile, lesson, { ...progress, exercises: { ...progress.exercises, [context.reinforcementOf]: { ...parent, reinforcement } } });
    return { ...saved, attempts: [...profile.attempts, {
      contractVersion: assessment.contract?.version, failedCriteria: assessment.contract?.checks.filter(check => !check.passed).map(check => check.kind),
      lessonId: lesson.id, courseId: lesson.courseId, at, passed, exerciseId: context.exerciseId, reinforcementOf: context.reinforcementOf,
      practiceVersion: lesson.practiceVersion, assistance: { ...reinforcement.help }, failedTests: results.filter((result) => !result.passed).map((result) => result.id),
    }] };
  }
  const previous = progress.exercises[context.exerciseId] ?? { help: { hintLevel: 0 } };
  const assistance = { ...previous.help };
  const next: PracticeVersionProgress = {
    ...progress,
    exercises: { ...progress.exercises, [context.exerciseId]: { ...previous, passedAt: passed ? previous.passedAt ?? at : previous.passedAt } },
  };
  const done = lesson.exercises.every((exercise) => next.exercises[exercise.id]?.passedAt);
  if (done) next.completedAt = next.completedAt ?? at;
  const saved = savePractice(profile, lesson, next);
  return { ...saved,
    completed: done && !profile.completed[lesson.id] ? { ...profile.completed, [lesson.id]: at } : profile.completed,
    attempts: [...profile.attempts, { contractVersion: assessment.contract?.version, failedCriteria: assessment.contract?.checks.filter(check => !check.passed).map(check => check.kind), lessonId: lesson.id, courseId: lesson.courseId, at, passed, exerciseId: context.exerciseId, practiceVersion: lesson.practiceVersion, assistance,
      failedTests: results.filter((result) => !result.passed).map((result) => result.id) }],
  };
}

export const exerciseDraftId = (lesson: PythonLesson, exerciseId: string) => lesson.id + ':exercise-v' + lesson.practiceVersion + ':' + exerciseId;

export const reinforcementDraftId = (lesson: PythonLesson, exerciseId: string) => lesson.id + ':reinforcement-v1:' + exerciseId;

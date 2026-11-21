import type { Profile } from '../domain/types';
import type { ExerciseAssessment } from '../domain/practice';
import type { TutorExercise, TutorStatus } from './contracts';
import { automaticHelpEnabled } from '../domain/ai-consent';
export { automaticHelpEnabled, withAiConsent, withAutomaticErrorHelp } from '../domain/ai-consent';

export interface TutorFailure { id: string; exercise: TutorExercise }

export const errorHelpQuestion = 'Объясни эту ошибку по фактическому коду и проверкам: что произошло, где причина и что попробовать изменить. Не давай готовое решение и не объявляй задание пройденным. Если данных недостаточно, скажи об этом.';

export function failureFromAssessment(assessment: ExerciseAssessment, id: string): TutorFailure | null {
  if (!assessment.results.length || assessment.results.every(result => result.passed)) return null;
  const { context } = assessment;
  return { id, exercise: {
    lessonId: context.lessonId, exerciseId: context.exerciseId, task: context.goal,
    code: context.code, stdout: context.execution.stdout, error: context.execution.error ?? '',
    helpLevel: context.help.hintLevel, solutionViewed: Boolean(context.help.solutionViewedAt || context.help.relatedSolutionViewedAt),
    checks: [...assessment.results, ...(assessment.contract?.checks.map(check => ({ id: check.kind, passed: check.passed, message: check.message })) ?? [])].slice(0, 10),
  } };
}

export function boundedTutorExercise(exercise: TutorExercise): TutorExercise {
  return { ...exercise, task: exercise.task.slice(0, 2000), code: exercise.code.slice(0, 6000), stdout: exercise.stdout.slice(0, 2000), error: exercise.error.slice(-2000),
    checks: exercise.checks?.slice(0, 10).map(check => ({ id: check.id.slice(0, 100), passed: check.passed, message: check.message.slice(0, 500) })),
  };
}

export class AutomaticErrorGate {
  private claimed = new Set<string>();
  take(failure: TutorFailure | null | undefined, status: TutorStatus, consent: Profile['aiConsent']) {
    if (!failure || !status.available || !status.session || !automaticHelpEnabled(consent) || this.claimed.has(failure.id)) return false;
    this.claimed.add(failure.id);
    if (this.claimed.size > 100) this.claimed.delete(this.claimed.values().next().value!);
    return true;
  }
}

import type { CourseId, DirectionId, LanguageId } from './learning';

export type LearningInterest =
  | { kind: 'language'; languageId: LanguageId }
  | { kind: 'direction'; directionId: DirectionId }
  | { kind: 'course'; courseId: CourseId }
  | { kind: 'custom'; id: string; title: string; subjectKind: 'language' | 'topic' };

export interface DailyGoalDraft {
  choice: 'none' | 'custom' | 'five' | 'ten-fifteen' | 'twenty-thirty';
  customMinutes: string;
}

export interface OnboardingDraft {
  version: 1;
  step: 'groups' | 'interests' | 'goal';
  groupId?: string;
  interests: LearningInterest[];
  goal: DailyGoalDraft;
}

export type DailyGoal =
  | { kind: 'preset'; id: 'five' | 'ten-fifteen' | 'twenty-thirty' }
  | { kind: 'custom'; minutes: number };

export interface LearningPreferences {
  version: 1;
  interests: LearningInterest[];
  dailyGoal: DailyGoal | null;
  onboarding: { status: 'completed' | 'skipped' | 'legacy'; at: string } | null;
}

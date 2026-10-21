import type { LearningProgramState } from './program';
export type ContentAvailability = 'verified' | 'preparing';
export interface Prerequisite { skillId: string }
export interface Skill {
  id: string; languageId: string; title: string; description: string;
  prerequisites: Prerequisite[]; lessonId: string | null; availability: ContentAvailability;
}
export interface LearningPath { skillIds: string[]; currentSkillId?: string }
export interface LearningGoal { kind: 'language' | 'work' | 'projects' | 'skill' | 'improve' | 'custom' | 'unsure'; description: string }
export interface SkillEvidence {
  skillId: string; lessonId: string; exerciseId?: string; at: string;
  kind: 'historical-completion' | 'theory' | 'assisted' | 'independent' | 'transfer' | 'difficulty';
  source: string; helped?: boolean;
}
export interface Recommendation { skillId: string; lessonId: string; reason: string; evidenceIds: string[] }
export interface ActivityGoal { period: 'day' | 'week' | 'month'; target: number; enabled: boolean }
export interface LanguageLearning { version: 1; program?: LearningProgramState; path: LearningPath; goal?: LearningGoal; activityGoals?: ActivityGoal[] }
export type { ProgrammingLanguage as Language, LearningLesson as Lesson } from './learning';

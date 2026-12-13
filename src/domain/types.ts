import type { EditorPreferences } from '../editor/preferences';
import type { WorkbenchPreferences } from '../learning/workbench';
import type { InterfaceLanguage } from '../i18n/locale';
import type { DynamicLearning } from './dynamic';
import type { LanguageLearning } from './skills';
import type { VariantCollection } from './variants';
import type { AppearanceSettings } from '../appearance/settings';
import type { CourseId, LearningLesson } from './learning';
import type { LessonLearningProgress } from './lesson-flow';
import type { LearningPreferences, OnboardingDraft } from './preferences';
import type { LessonPracticeProgress, ExerciseHelpState } from './practice';

export type FileName = 'html' | 'css' | 'javascript';
export type CodeFiles = Record<FileName, string>;
export type Page = 'home' | 'learn' | 'playground' | 'progress' | 'settings';
export type Theme = 'dark' | 'light' | 'system';
export interface TestAction {
  kind: 'click' | 'input';
  selector: string;
  value?: string;
  times?: number;
}
export interface LessonTest {
  id: string;
  label: string;
  selector: string;
  kind: 'exists' | 'text' | 'style' | 'attribute' | 'count';
  expected?: string;
  property?: string;
  actions?: TestAction[];
  feedback: string;
}
export interface Lesson extends LearningLesson {
  executorId: 'browser-web';
  topic: 'HTML' | 'CSS' | 'JavaScript';
  intro: string;
  theory: string;
  objectives: string[];
  hints: string[];
  starter: CodeFiles;
  tests: LessonTest[];
}
export interface TestResult {
  id: string;
  passed: boolean;
  message: string;
}
export interface Attempt {
  contractVersion?: 1;
  failedCriteria?: string[];
  variantId?: string;
  lessonId: string;
  courseId?: CourseId;
  at: string;
  passed: boolean;
  failedTests: string[];
  exerciseId?: string;
  practiceVersion?: number;
  reinforcementOf?: string;
  assistance?: ExerciseHelpState;
}
export interface Profile {
  version: 1;
  activeLearningSeconds?: Record<string, number>;
  dynamicLearning?: DynamicLearning;
  exerciseVariants?: VariantCollection;
  languageLearning?: Record<string, LanguageLearning>;
  aiConsent?: { enabled: boolean; at: string; automaticErrors?: { enabled: boolean; at: string } };
  selectedCourseId?: CourseId | null;
  learningPreferences?: LearningPreferences;
  onboardingDraft?: OnboardingDraft;
  aiSetupDemo?: import('./preferences').AiSetupChoice;
  aiSetup?: import('./preferences').AiSetupChoice;
  lessonLearning?: Record<string, LessonLearningProgress>;
  lessonPractice?: Record<string, LessonPracticeProgress>;
  completed: Record<string, string>;
  attempts: Attempt[];
  settings: { studyStyle?: 'auto' | 'step-by-step' | 'examples' | 'concise'; lessonMinutes?: 0 | 5 | 15 | 30; workbench?: WorkbenchPreferences; dismissedSuggestions?: string[]; exploredFeatures?: string[]; recommendationHistory?: string[]; dismissedRecommendations?: string[]; forecastAi?: Record<string, { enabled: boolean; revision?: number; analysis?: import('../learning/ai-forecast').ForecastAnalysis }>; syncConflicts?: {path:string;base:unknown;local:unknown;cloud:unknown;basePresent:boolean;localPresent:boolean;cloudPresent:boolean;detectedAt:string}[]; theme: Theme; interfaceLanguage?: InterfaceLanguage; demoAccount?: boolean; demoUsername?: string; cloudSyncAccountId?: string; cloudStateRevision?:number; localMutationVersion?:number; lastSyncedMutationVersion?:number; lastSyncedSnapshot?:string; forecastLanguage?: string; nativeLessonCompletedAt?: string; nativePractice?: { subject: string; topic: string; answered: number; correct?: number; total: number; review: boolean }[]; forecastGoals?: Record<string, { goal: string; daysPerWeek: number; groupId?: string }>; fontSize: number; wordWrap: boolean; editor?: EditorPreferences; appearance?: AppearanceSettings };
}
export interface RuntimeReport {
  channel: 'codepath-runtime';
  runId: string;
  kind: 'ready' | 'console' | 'error' | 'results';
  message?: string;
  level?: 'log' | 'warn' | 'error';
  results?: TestResult[];
}

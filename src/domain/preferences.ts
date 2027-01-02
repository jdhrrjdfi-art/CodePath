import type { CourseId, DirectionId, LanguageId } from './learning';
import type { BrowserModel } from '../ai/browser-model';

export type LearningInterest =
  | { kind: 'language'; languageId: LanguageId }
  | { kind: 'direction'; directionId: DirectionId }
  | { kind: 'course'; courseId: CourseId }
  | { kind: 'custom'; id: string; title: string; subjectKind: 'language' | 'topic' };

export interface DailyGoalDraft {
  choice: 'none' | 'custom' | 'five' | 'ten-fifteen' | 'twenty-thirty';
  customMinutes: string;
}

export interface AiSetupChoice {
  mode: 'local' | 'external' | 'subscription' | 'api' | 'none';
  browserModel?: BrowserModel;
  external?: { engine: 'lmstudio' | 'ollama' | 'llamacpp'; endpoint: string; model: string };
  api?: { provider: 'openrouter' | 'cloudflare' | 'openai' | 'google' | 'anthropic' | 'compatible'; model: string; apiBase: string; accountId: string };
  modelId: 'smollm2-135m-instruct-q3ks' | 'qwen3-4b-q4km' | 'qwen3-1.7b-q4km' | 'qwen3-06b-q8' | 'qwen3-1.7b-q8' | 'qwen3-8b-q4km';
}

export interface OnboardingDraft {
  version: 1;
  step: 'groups' | 'interests' | 'goal' | 'ai' | 'tips';
  ai?: AiSetupChoice;
  groupId?: string;
  interests: LearningInterest[];
  goal: DailyGoalDraft;
  level?: 'beginner' | 'familiar' | 'experienced';
}

export type DailyGoal =
  | { kind: 'preset'; id: 'five' | 'ten-fifteen' | 'twenty-thirty' }
  | { kind: 'custom'; minutes: number };

export interface LearningPreferences {
  version: 1;
  interests: LearningInterest[];
  dailyGoal: DailyGoal | null;
  experience?: 'beginner' | 'familiar' | 'experienced';
  onboarding: { status: 'completed' | 'skipped' | 'legacy'; at: string } | null;
}

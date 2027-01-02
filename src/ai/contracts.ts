import type { Recommendation } from '../domain/skills';
import type { LearningRequest } from '../domain/dynamic';
export interface DynamicStudyContext { subject: LearningRequest['subject']; nodeId: string; title: string }
export interface TutorExercise { lessonId: string; exerciseId: string; task: string; code: string; stdout: string; error: string; helpLevel?: number; solutionViewed?: boolean; checks?: { id: string; passed: boolean; message: string }[] }
export type ModelLocation = 'local' | 'cloud';
export interface TutorStatus { available: boolean; session: string | null; configured?: boolean; providerKind?: ModelLocation | null; engine?: 'lmstudio' | 'ollama' | 'llamacpp' | 'openai' | 'google' | 'anthropic' | 'compatible' | 'openrouter' | 'cloudflare' | 'embedded' | null; busy?: boolean; connectionVerified?: boolean; state?: 'model-idle' | 'bundle-missing' | 'bundle-invalid' | 'platform-unsupported' | 'model-loading' | 'engine-failed' | 'engine-stopped' | 'not-configured' | 'invalid-configuration' | 'configured' | 'model-visible' | 'model-missing' | 'server-unavailable'; model?: string; hourly?: {used:number;limit:number;resetAt:number|null;tier?:'free'|'pro'} }
export interface TutorResponse { source: 'external-model'; providerKind?: ModelLocation | null; text: string; recommendations: Recommendation[] }
export interface TutorProvider {
  status(signal?: AbortSignal): Promise<TutorStatus>;
  ask(request: Record<string, unknown>, session: string, signal: AbortSignal): Promise<TutorResponse>;
}

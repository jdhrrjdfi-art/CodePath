import type { Recommendation } from '../domain/skills';
export interface TutorExercise { lessonId: string; exerciseId: string; task: string; code: string; stdout: string; error: string; helpLevel?: number; solutionViewed?: boolean; checks?: { id: string; passed: boolean; message: string }[] }
export type ModelLocation = 'local' | 'cloud';
export interface TutorStatus { available: boolean; session: string | null; configured?: boolean; providerKind?: ModelLocation | null; engine?: 'lmstudio' | 'openai' | 'embedded' | null; state?: 'bundle-missing' | 'bundle-invalid' | 'platform-unsupported' | 'model-loading' | 'engine-failed' | 'engine-stopped' | 'not-configured' | 'invalid-configuration' | 'configured' | 'model-visible' | 'model-missing' | 'server-unavailable'; model?: string }
export interface TutorResponse { source: 'external-model'; providerKind?: ModelLocation | null; text: string; recommendations: Recommendation[] }
export interface TutorProvider {
  status(signal?: AbortSignal): Promise<TutorStatus>;
  ask(request: Record<string, unknown>, session: string, signal: AbortSignal): Promise<TutorResponse>;
}

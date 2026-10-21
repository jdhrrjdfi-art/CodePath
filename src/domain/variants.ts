import type { ModelLocation } from '../ai/contracts';
import type { PythonExercise } from './python';
import type { ExerciseHelpState } from './practice';
import type { ProgramReference } from './program';
export interface VariantSpec {
  skillId: string; templateId: string; templateVersion: 1 | 2;
  parameters: {text:string|null;a:number|null;b:number|null;c:number|null;operation:string|null;situation:string};
}
export interface PreflightReceipt {
  version: 1; graderVersion: 2; runtime: 'pyodide'; checkedAt: string; specFingerprint: string; contentFingerprint: string;
  cases: { id: string; code: string; expected: boolean; actualPassed: boolean; protocolValid: true; executionStatus: 'success' | 'error'; checks: { id: string; passed: boolean }[] }[];
}
export interface VariantPublication { requestedTemplateId?: string; preflight?: PreflightReceipt; providerKind?: ModelLocation; program?: ProgramReference; relatedVariantId?: string }
export interface ExerciseVariant {
  program?: ProgramReference;
  preflight?: PreflightReceipt; providerKind?: ModelLocation;
  id:string; version:1; spec:VariantSpec; lessonId:string; parentExerciseId:string; origin:'prepared'|'ai';
  purpose:'alternate'|'reinforce'; createdAt:string; exercise:PythonExercise; help:ExerciseHelpState;
  attempts:{contractVersion?:1;failedCriteria?:string[];at:string;code:string;passed:boolean;help:ExerciseHelpState;failedTests:string[]}[];
}
export interface VariantCollection {version:1;items:Record<string,ExerciseVariant>;activeByLesson:Record<string,string|undefined>}

import type { ModelLocation } from '../ai/contracts';

export interface LearningRequest {
  subject: { kind: 'language' | 'discipline' | 'topic'; key: string; title: string };
  goal: string;
  level: 'beginner' | 'familiar' | 'experienced';
  style: 'step-by-step' | 'examples' | 'concise';
  locale: 'ru' | 'en';
}
export interface Curriculum {
  title: string;
  summary: string;
  modules: { id: string; parentId: string | null; title: string }[];
  nodes: { id: string; moduleId: string; title: string; outcome: string; prerequisites: string[] }[];
}
export interface FormulaExpression {
  op: 'arg' | 'constant' | 'add' | 'subtract' | 'multiply' | 'min' | 'max';
  value: number | null;
  left: FormulaExpression | null;
  right: FormulaExpression | null;
}
export interface FormulaPractice {
  kind: 'python-formula-v1';
  parameters: string[];
  expression: FormulaExpression;
  reference: string;
  hints: string[];
}
export interface OutputPractice {
  kind: 'python-output-v1';
  lines: string[];
  reference: string;
  hints: string[];
}
export type PythonPractice = FormulaPractice | OutputPractice;
export type TheoryVisualization =
  | { version: 1; kind: 'numeric-slider'; title: string; label: string; resultLabel: string; min: number; max: number; step: number; value: number; operation: 'add' | 'subtract' | 'multiply'; operand: number }
  | { version: 1; kind: 'code-trace'; title: string; steps: { label: string; detail: string }[] }
  | { version: 1; kind: 'array-explorer'; title: string; label: string; values: number[]; operation: 'sum' | 'max' }
  | { version: 1; kind: 'condition-flow'; title: string; label: string; min: number; max: number; value: number; threshold: number; whenTrue: string; whenFalse: string };
export interface DynamicMaterial {
  title: string;
  sections: { id: string; title: string; body: string; example: string | null; explanation: string; stdin?: string; visualization?: TheoryVisualization }[];
  question: { prompt: string; options: string[]; answer: number; explanation: string };
  sources: { title: string; url: string }[];
  practice: { kind: 'unavailable'; reason: string } | {kind:'model-review-v1';language:string;verification?:RuntimeVerification} | PythonPractice;
  activitySet?: { version: 1; items: DynamicActivity[] };
}
export interface DynamicActivity {
  id: string;
  kind: 'single-choice' | 'multiple-choice' | 'find-error' | 'write-code' | 'repair-code' | 'remove-line';
  title: string;
  prompt: string;
  options: string[];
  answers: number[];
  explanation: string;
  starter: string | null;
}
export interface ActivityProgress {
  hintLevel: number;
  solutionViewedAt?: string;
  attempts: { id: string; at: string; passed: boolean; assisted: boolean; answers?: number[]; code?: string; check?: FormulaCheck }[];
}
export interface StudyFacts {
  version: 1;
  topics: { nodeId: string; title: string; attempts: number; passed: number; independent: number; assisted: number; quizMistakes: number; helpUsed?: boolean; errors: string[];
    taskAttempts?: number; hintUses?: number; solutionViews?: number;
    activityKinds?: { kind: DynamicActivity['kind']; attempts: number; passed: number; assistedAttempts: number }[] }[];
}
export interface FormulaCheck {
  assessment?: 'model' | 'execution';
  activityId?: string;
  feedback?: string;
  passed: boolean;
  rows: { input: number[]; expected: number | string; actual: number | string | null; passed: boolean }[];
  error: string | null;
}
export interface RuntimeVerification {language:string;checks:{activityId:string;reference:string;incorrect:string;tests:{stdin:string;stdout:string}[];requirement?:'python-variable-output-v1'|'node-event-handler-v1'}[]}
export interface MaterialProgress {
  quizPassedAt?: string;
  hintLevel: number;
  solutionViewedAt?: string;
  attempts: { id: string; at: string; code: string; check: FormulaCheck; assisted: boolean }[];
  activities?: { version: 1; currentId: string; entries: Record<string, ActivityProgress>; completedAt?: string };
}
export interface GeneratedMaterial {
  id: string;
  content: DynamicMaterial;
  providerKind: ModelLocation | 'prepared';
  createdAt: string;
  validation?: { version: 1; at: string; referencePassed: true; negativeRejected: true; activitySetVersion?: 1 };
}
export interface DynamicProgram {
  guide?: GuidedLearning;
  id: string;
  parentId?: string;
  createdAt: string;
  providerKind: ModelLocation | 'prepared';
  request: LearningRequest;
  proposal: Curriculum;
  accepted?: { at: string; curriculum: Curriculum };
  materials: Record<string, string>;
  progress: Record<string, MaterialProgress>;
  personalization?: { enabled: boolean; at: string };
}
export interface GuidanceDecision {
  kind: 'continue' | 'reinforce' | 'finish';
  nextNodeId: string | null;
  reinforcement: { title: string; outcome: string } | null;
  reason: string;
}
export interface GuidedLearning {
  version: 1;
  enabled: boolean;
  currentNodeId: string;
  requested: string[];
  decisions: { id: string; sourceNodeId: string; decision: GuidanceDecision; at: string }[];
  finishedAt?: string;
}
export interface DynamicLearning {
  version: 1;
  programs: Record<string, DynamicProgram>;
  materials: Record<string, GeneratedMaterial>;
}
export type DynamicAction =
  | { kind: 'prepared-start'; courseId: string; locale: 'ru' | 'en' }
  | { kind: 'guided-enable'; programId: string; enabled: boolean }
  | { kind: 'guided-reserve'; programId: string; key: string }
  | { kind: 'guided-decision'; programId: string; nodeId: string; id: string; decision: GuidanceDecision }
  | { kind: 'propose'; program: DynamicProgram }
  | { kind: 'accept'; programId: string; curriculum: Curriculum }
  | { kind: 'material'; programId: string; nodeId: string; material: GeneratedMaterial }
  | { kind: 'quiz'; programId: string; nodeId: string; answer: number }
  | { kind: 'hint' | 'solution'; programId: string; nodeId: string }
  | { kind: 'attempt'; programId: string; nodeId: string; code: string; check: FormulaCheck }
  | { kind: 'personalization'; programId: string; enabled: boolean }
  | { kind: 'activity-select' | 'activity-hint' | 'activity-solution'; programId: string; nodeId: string; activityId: string }
  | { kind: 'activity-answer'; programId: string; nodeId: string; activityId: string; answers: number[] }
  | { kind: 'activity-attempt'; programId: string; nodeId: string; activityId: string; code: string; check: FormulaCheck };

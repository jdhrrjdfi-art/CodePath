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
export interface DynamicMaterial {
  title: string;
  sections: { id: string; title: string; body: string; example: string | null; explanation: string }[];
  question: { prompt: string; options: string[]; answer: number; explanation: string };
  sources: { title: string; url: string }[];
  practice: { kind: 'unavailable'; reason: string } | FormulaPractice;
}
export interface FormulaCheck {
  passed: boolean;
  rows: { input: number[]; expected: number; actual: number | null; passed: boolean }[];
  error: string | null;
}
export interface MaterialProgress {
  quizPassedAt?: string;
  hintLevel: number;
  solutionViewedAt?: string;
  attempts: { id: string; at: string; code: string; check: FormulaCheck; assisted: boolean }[];
}
export interface GeneratedMaterial {
  id: string;
  content: DynamicMaterial;
  providerKind: ModelLocation;
  createdAt: string;
  validation?: { version: 1; at: string; referencePassed: true; negativeRejected: true };
}
export interface DynamicProgram {
  id: string;
  parentId?: string;
  createdAt: string;
  providerKind: ModelLocation;
  request: LearningRequest;
  proposal: Curriculum;
  accepted?: { at: string; curriculum: Curriculum };
  materials: Record<string, string>;
  progress: Record<string, MaterialProgress>;
}
export interface DynamicLearning {
  version: 1;
  programs: Record<string, DynamicProgram>;
  materials: Record<string, GeneratedMaterial>;
}
export type DynamicAction =
  | { kind: 'propose'; program: DynamicProgram }
  | { kind: 'accept'; programId: string; curriculum: Curriculum }
  | { kind: 'material'; programId: string; nodeId: string; material: GeneratedMaterial }
  | { kind: 'quiz'; programId: string; nodeId: string; answer: number }
  | { kind: 'hint' | 'solution'; programId: string; nodeId: string }
  | { kind: 'attempt'; programId: string; nodeId: string; code: string; check: FormulaCheck };

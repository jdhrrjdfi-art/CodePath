import type { CalculationContract } from './exercise-contract';
import type { LearningLesson } from './learning';

export interface OutputTest {
  id: string;
  label: string;
  kind: 'stdout-line' | 'stdout-exact';
  expected: string;
  feedback: string;
}

export interface PythonLesson extends LearningLesson {
  executorId: 'pyodide';
  topic: 'Python';
  intro: string;
  theory: string;
  objectives: string[];
  hints: string[];
  starter: string;
  tests: OutputTest[];
  practiceVersion: number;
  exercises: PythonExercise[];
  reinforcements?: Record<string, PythonExercise>;
}

export interface PythonExercise {
  id: string;
  title: string;
  prompt: string;
  objectives: string[];
  starter: string;
  rule: { kind: 'fixed'; expected: string } | { kind: 'name' } | { kind: 'two-lines' } | { kind: 'line-sequence'; lines: ({ kind: 'fixed'; text: string } | { kind: 'free' })[] } | { kind: 'state-sequence'; initial: number; final: number } | { kind: 'variable'; expected?: string | number; initial?: number } | { kind: 'calculation'; expected?: number; contract?: CalculationContract };
  printCalls: number;
  hints?: string[];
  success: string;
  example: string;
  similarExample?: string;
  solutionExplanation?: string;
}

export interface SourceDraft {
  version: 1;
  languageId: string;
  source: string;
}


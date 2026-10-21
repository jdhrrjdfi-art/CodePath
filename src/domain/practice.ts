import type { ArithmeticTrace, ContractAssessment, VariableTrace } from './exercise-contract';
import type { ConsoleExecution } from '../runtime/contracts';
import type { TestResult } from './types';

export interface ExerciseHelpState {
  hintLevel: number;
  solutionViewedAt?: string;
  similarExampleViewedAt?: string;
  relatedSolutionViewedAt?: string;
}

export interface ExerciseProgress {
  passedAt?: string;
  help: ExerciseHelpState;
  reinforcement?: { version: 1; startedAt: string; help: ExerciseHelpState; passedAt?: string };
}

export interface PracticeVersionProgress {
  version: number;
  currentExerciseId: string;
  currentReinforcementOf?: string;
  exercises: Record<string, ExerciseProgress>;
  completedAt?: string;
}

export interface LessonPracticeProgress {
  schemaVersion: 1;
  versions: Record<string, PracticeVersionProgress>;
}

export interface PythonProblem {
  type: string;
  message: string;
  line?: number;
  column?: number;
  traceback: string;
}

export interface ExerciseContext {
  lessonId: string;
  exerciseId: string;
  practiceVersion: number;
  reinforcementOf?: string;
  code: string;
  goal: string;
  expected: { kind: 'fixed' | 'name' | 'two-lines' | 'line-sequence' | 'state-sequence' | 'variable' | 'calculation'; text?: string; printCalls: number };
  execution: ConsoleExecution;
  printCalls?: number;
  features?: { variableTrace?: VariableTrace; arithmeticTrace?: ArithmeticTrace; variableOutput: boolean; calculationOutput: boolean; numericOutput?: boolean; variableUpdates?: {initial:number;final:number}[] };
  problem?: PythonProblem;
  help: ExerciseHelpState;
}

export interface ExerciseDiagnosis {
  id: string;
  title: string;
  message: string;
  line?: number;
  actual?: string;
  expected?: string;
}

export interface ExerciseAssessment {
  contract?: ContractAssessment;
  context: ExerciseContext;
  results: TestResult[];
  diagnosis?: ExerciseDiagnosis;
}

export type ExerciseHelpAction = 'hint' | 'solution' | 'similar-example';

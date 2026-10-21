export type NumericExpression =
  | { kind: 'number'; value: number; line?: number }
  | { kind: 'operation'; operator: '+' | '-' | '*' | '/'; operands: NumericExpression[]; line?: number };

export interface CalculationContract {
  version: 1;
  expression?: NumericExpression;
  supportedSyntax: 'straight-line-numeric-v1';
}
export interface ArithmeticTrace {
  version: 1;
  supported: boolean;
  printed: NumericExpression[];
  reason?: string;
  line?: number;
}
export interface VariableTrace {
  version: 1;
  supported: boolean;
  printed: { value: string | number; reference: boolean; bindings: { name: string; values: (string | number)[] }[]; line?: number }[];
  reason?: string;
  line?: number;
}
export interface ExerciseCriterion {
  kind: 'result' | 'construct' | 'inputs' | 'operations' | 'supported';
  passed: boolean;
  message: string;
}
export interface ContractAssessment { version: 1; checks: ExerciseCriterion[] }

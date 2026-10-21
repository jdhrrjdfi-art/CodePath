import type { OutputTest } from '../domain/python';
import type { TestResult } from '../domain/types';
import type { ConsoleExecution } from '../runtime/contracts';

export function checkOutput(execution: ConsoleExecution, tests: readonly OutputTest[]): TestResult[] {
  const output = execution.stdout.replace(/\r\n/g, '\n');
  return tests.map((test) => {
    const matches = test.kind === 'stdout-line' ? output.split('\n')[0] === test.expected : output === test.expected;
    const passed = execution.status === 'success' && matches;
    return { id: test.id, passed, message: passed ? test.label : execution.status !== 'success' ? 'Сначала исправьте ошибку выполнения. ' + test.feedback : test.feedback };
  });
}

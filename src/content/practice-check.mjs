import { formulaCases } from './dynamic-contract.mjs';
import { outputCases } from './output-practice.mjs';
import { validRuntimeCheck } from './runtime-practice.mjs';
export { isCodePractice } from './output-practice.mjs';
export const practiceCases = spec => spec.kind === 'python-output-v1' ? outputCases(spec) : formulaCases(spec);
export function isPracticeCheck(check, spec) {
  if(spec.kind === 'model-review-v1' && spec.verification) return validRuntimeCheck(check,spec.verification);
  if(spec.kind === 'model-review-v1') return Boolean(check && check.assessment === 'model' && typeof check.passed === 'boolean' && typeof check.feedback === 'string' && check.feedback.trim() && check.feedback.length <= 1500 && check.error === null && Array.isArray(check.rows) && !check.rows.length);
  const cases = practiceCases(spec);
  if (!check || typeof check.passed !== 'boolean' || !Array.isArray(check.rows) || check.rows.length > cases.length ||
    (typeof check.error !== 'string' && check.error !== null)) return false;
  if (check.rows.some((row, index) => !row || JSON.stringify(row.input) !== JSON.stringify(cases[index].input) || row.expected !== cases[index].expected ||
    (row.actual !== null && (typeof row.expected === 'number' ? !Number.isSafeInteger(row.actual) : typeof row.actual !== 'string' || row.actual.length > 12000)) ||
    row.passed !== (row.actual === row.expected))) return false;
  return check.passed === (check.error === null && check.rows.length === cases.length && check.rows.every(row => row.passed));
}

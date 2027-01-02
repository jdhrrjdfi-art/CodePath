import { isRestorableDynamic } from './dynamic-format';
import type { Profile } from '../domain/types';
const record = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);
export function isRestorableProfile(value: unknown): value is Profile {
  return record(value) && (value.dynamicLearning === undefined || isRestorableDynamic(value.dynamicLearning)) && value.version === 1 && record(value.completed) && Object.values(value.completed).every(at => typeof at === 'string') &&
    Array.isArray(value.attempts) && value.attempts.every(attempt => record(attempt) && typeof attempt.lessonId === 'string' && typeof attempt.at === 'string' &&
      typeof attempt.passed === 'boolean' && Array.isArray(attempt.failedTests) && attempt.failedTests.every(id => typeof id === 'string')) &&
    record(value.settings) && ['dark','light','system'].includes(String(value.settings.theme)) && typeof value.settings.fontSize === 'number' && Number.isFinite(value.settings.fontSize) &&
    typeof value.settings.wordWrap === 'boolean' && (value.selectedCourseId === undefined || value.selectedCourseId === null || typeof value.selectedCourseId === 'string');
}

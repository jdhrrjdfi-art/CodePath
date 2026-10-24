import { describe, expect, it } from 'vitest';
import { localizePreparedContent } from '../i18n/prepared-content';
import { firstPythonFlow, firstPythonLesson, PYTHON_COURSE_ID } from '../content/python-course';
import { getCourseLessons, getCourseModules, getLessonFeedback } from '../content/catalog';
import { createProfile } from '../storage/database';
import { applyLearningEvent, canPractice } from './lesson-flow';
import { checkOutput } from './check-output';
import { courseProgress } from './course-progress';
import { recommendLesson } from '../adaptive/recommendation';
import { playgroundOption, selectedPlaygrounds } from './playground';
import { pythonCsp, pythonSandboxDocument } from '../runtime/python/sandbox';
import { explainPythonError } from '../runtime/python/errors';
import type { ConsoleExecution } from '../runtime/contracts';

const execution: ConsoleExecution = { status: 'success', stdout: 'Привет, мир!\nЯ изучаю Python.\n', stderr: '', durationMs: 30 };
const at = '2026-10-18T21:00:00Z';

describe('first Python learning slice', () => {
  it('offers a preserved introduction and two Python branches and keeps recommendations course-scoped', () => {
    const profile = createProfile();
    profile.completed['hello-web'] = at;
    profile.attempts.push({ lessonId: 'hello-web', passed: false, at, failedTests: ['heading'] });
    expect(getCourseLessons(PYTHON_COURSE_ID).map(lesson => lesson.id)).toEqual([firstPythonLesson.id, 'python-variables', 'python-arithmetic']);
    expect(getCourseModules(PYTHON_COURSE_ID)[0].lessonIds).toEqual([firstPythonLesson.id, 'python-variables', 'python-arithmetic']);
    expect(recommendLesson(profile, PYTHON_COURSE_ID)).toEqual(localizePreparedContent(firstPythonLesson));
    expect(courseProgress(profile, PYTHON_COURSE_ID).percent).toBe(0);
    profile.completed[firstPythonLesson.id] = at;
    expect(courseProgress(profile, PYTHON_COURSE_ID).percent).toBe(33);
    expect(courseProgress(profile, 'web-workshop').completed).toHaveLength(1);
  });
  it('requires the Python understanding question and persists it without completing practice', () => {
    let profile = createProfile();
    const legacyCompleted = profile.completed;
    expect(canPractice(profile, firstPythonFlow)).toBe(false);
    profile = applyLearningEvent(profile, firstPythonFlow, { type: 'answer', optionId: 'two-lines' }, at);
    expect(canPractice(profile, firstPythonFlow)).toBe(false);
    for (const step of firstPythonFlow.steps) profile = applyLearningEvent(profile, firstPythonFlow, { type: 'read', stepId: step.id }, at);
    profile = applyLearningEvent(profile, firstPythonFlow, { type: 'answer', optionId: 'source' }, at);
    expect(canPractice(profile, firstPythonFlow)).toBe(false);
    profile = applyLearningEvent(profile, firstPythonFlow, { type: 'answer', optionId: 'two-lines' }, at);
    expect(canPractice(profile, firstPythonFlow)).toBe(true);
    expect(profile.completed).toBe(legacyCompleted);
    expect(profile.attempts).toEqual([]);
    expect(canPractice(JSON.parse(JSON.stringify(profile)), firstPythonFlow)).toBe(true);
  });
  it('checks real output, not code spelling, and never passes an execution error', () => {
    expect(checkOutput(execution, firstPythonLesson.tests).every((test) => test.passed)).toBe(true);
    for (const stdout of ['', 'Привет, мир!\n', 'Я изучаю Python.\nПривет, мир!\n', 'Привет, мир!\nЯ изучаю Python.\nЛишнее\n']) {
      expect(checkOutput({ ...execution, stdout }, firstPythonLesson.tests).every((test) => test.passed)).toBe(false);
    }
    for (const status of ['error', 'timeout', 'stopped'] as const) expect(checkOutput({ ...execution, status }, firstPythonLesson.tests).every((test) => test.passed)).toBe(false);
    expect(getLessonFeedback(firstPythonLesson.id, 'python-output')).toContain('ровно две строки');
  });
  it('resolves selected languages, unsupported languages and the explicit legacy web choice without fallback', () => {
    expect(selectedPlaygrounds([])).toEqual([]);
    expect(selectedPlaygrounds([{ kind: 'course', courseId: 'python-basics' }]).map((option) => option.id)).toEqual(['python']);
    const options = selectedPlaygrounds([{ kind: 'language', languageId: 'python' }, { kind: 'language', languageId: 'javascript' }, { kind: 'language', languageId: 'python' }, { kind: 'direction', directionId: 'computer-science' }]);
    expect(options.map((option) => option.id)).toEqual(['python', 'javascript']);
    expect(options.map((option) => option.executorId)).toEqual(['pyodide', 'browser-web']);
    for (const id of ['cpp', 'typescript', 'unknown']) expect(playgroundOption(id).executorId).toBeUndefined();
    expect(playgroundOption('web').executorId).toBe('browser-web');
  });
  it('keeps the opaque sandbox policy offline and contains no user code interpolation', () => {
    expect(pythonCsp).toContain("default-src 'none'");
    expect(pythonCsp).toContain('connect-src blob:');
    expect(pythonCsp).toContain("frame-src 'none'");
    const document = pythonSandboxDocument('test-nonce');
    expect(document).toContain("script-src 'nonce-test-nonce'");
    expect(document).not.toContain('allow-same-origin');
    expect(document).not.toContain('http://127.0.0.1');
  });
  it('explains common Python errors without pretending to have fixed code', () => {
    expect(explainPythonError('SyntaxError')).toContain('кавычки');
    expect(explainPythonError('NameError')).toContain('имя');
    expect(explainPythonError('ModuleNotFoundError')).toContain('отключены');
  });
});

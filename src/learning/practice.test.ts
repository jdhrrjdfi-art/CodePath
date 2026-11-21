import { describe, expect, it } from 'vitest';
import { firstPythonLesson as lesson } from '../content/python-course';
import { createProfile } from '../storage/database';
import { assessExercise, diagnosePythonProblem, exerciseHint, rawPythonProblem, textDifference } from './exercise-feedback';
import { decodeGradingExecution, pythonGradingSource } from './python-grading';
import { exerciseDraftId, exerciseUnlocked, practiceProgress, recordExerciseCheck, updateExerciseHelp, visitExercise } from './practice-progress';
import type { ExerciseContext } from '../domain/practice';
import type { ConsoleExecution } from '../runtime/contracts';
import { getLessonFeedback } from '../content/catalog';

const at = '2026-10-19T00:00:00Z';
const oldAt = '2026-10-18T20:00:00Z';
const execution: ConsoleExecution = { status: 'success', stdout: '', stderr: '', durationMs: 2 };
function context(index: number, stdout: string, printCalls = 1, status: ConsoleExecution['status'] = 'success'): ExerciseContext {
  return { lessonId: lesson.id, exerciseId: lesson.exercises[index].id, practiceVersion: lesson.practiceVersion, code: 'test source',
    goal: lesson.exercises[index].prompt, expected: { kind: lesson.exercises[index].rule.kind, printCalls },
    execution: { ...execution, stdout, status }, printCalls, help: { hintLevel: 0 } };
}
const outputs = ['Привет, мир!\n', 'Ася\n', 'Люблю читать\nУчусь писать код\n'];
const passed = (index: number) => assessExercise(lesson.exercises[index], context(index, outputs[index], index === 2 ? 2 : 1));

describe('versioned exercises and historical results', () => {
  it('only completes a new lesson after all three required exercises', () => {
    let profile = createProfile();
    for (let index = 0; index < 3; index++) {
      profile = recordExerciseCheck(profile, lesson, passed(index), at);
      expect(practiceProgress(profile, lesson).completed).toHaveLength(index + 1);
      expect(Boolean(profile.completed[lesson.id])).toBe(index === 2);
    }
    expect(profile.attempts).toHaveLength(3);
    expect(profile.attempts.every((attempt) => attempt.practiceVersion === 2 && attempt.exerciseId)).toBe(true);
    expect(practiceProgress(profile, lesson).completedAt).toBe(at);
  });
  it('does not unlock later work, hints or records by skipping requirements', () => {
    const profile = createProfile();
    expect(exerciseUnlocked(profile, lesson, 'two-thoughts')).toBe(false);
    expect(recordExerciseCheck(profile, lesson, passed(2), at)).toBe(profile);
    expect(visitExercise(profile, lesson, 'your-name')).toBe(profile);
    expect(updateExerciseHelp(profile, lesson, 'your-name', 'solution', at)).toBe(profile);
    expect(recordExerciseCheck(profile, lesson, { ...passed(0), results: [] }, at)).toBe(profile);
  });
  it('keeps old completed/attempts/settings/theory and separately records current version', () => {
    let profile = { ...createProfile(), completed: { [lesson.id]: oldAt, 'hello-web': oldAt, unknown: oldAt },
      attempts: [{ lessonId: lesson.id, at: oldAt, passed: true, failedTests: [] }] };
    const oldHistory = profile.attempts[0];
    const settings = profile.settings;
    expect(practiceProgress(profile, lesson)).toMatchObject({ legacyCompleted: true, completed: [] });
    for (let index = 0; index < 3; index++) profile = recordExerciseCheck(profile, lesson, passed(index), at) as typeof profile;
    expect(profile.completed).toEqual({ [lesson.id]: oldAt, 'hello-web': oldAt, unknown: oldAt });
    expect(profile.attempts[0]).toBe(oldHistory);
    expect(profile.settings).toBe(settings);
    expect(practiceProgress(profile, lesson)).toMatchObject({ legacyCompleted: false, completedAt: at });
  });
  it('persists per-exercise help, marks revealed solutions and never creates mastery', () => {
    let profile = createProfile();
    profile = updateExerciseHelp(profile, lesson, 'change-greeting', 'hint', at);
    profile = updateExerciseHelp(profile, lesson, 'change-greeting', 'solution', at);
    profile = recordExerciseCheck(profile, lesson, passed(0), at);
    expect(profile.attempts[0].assistance).toEqual({ hintLevel: 1, solutionViewedAt: at });
    expect(profile).not.toHaveProperty('mastery');
    expect(profile.completed).toEqual({});
    const restored = JSON.parse(JSON.stringify(profile));
    expect(practiceProgress(restored, lesson).exercises['change-greeting'].help.solutionViewedAt).toBe(at);
    expect(practiceProgress(restored, lesson).exercises['your-name']).toBeUndefined();
  });
  it('allows revisits without losing a successful exercise after a failed repeat', () => {
    let profile = recordExerciseCheck(createProfile(), lesson, passed(0), at);
    profile = visitExercise(profile, lesson, 'your-name');
    profile = visitExercise(profile, lesson, 'change-greeting');
    profile = recordExerciseCheck(profile, lesson, assessExercise(lesson.exercises[0], context(0, 'не то')), at);
    expect(practiceProgress(profile, lesson).exercises['change-greeting'].passedAt).toBe(at);
    expect(exerciseUnlocked(profile, lesson, 'your-name')).toBe(true);
  });
  it('uses new independent draft keys, not a renamed old Python/web draft', () => {
    expect(new Set(lesson.exercises.map((exercise) => exerciseDraftId(lesson, exercise.id))).size).toBe(3);
    expect(exerciseDraftId(lesson, 'your-name')).toBe('python-first-program:exercise-v2:your-name');
    expect(getLessonFeedback(lesson.id, 'your-name:output')).toContain('Представься');
    expect(getLessonFeedback(lesson.id, 'python-output')).toContain('две строки');
  });
});

describe('local, factual feedback', () => {
  it('accepts quote styles, missing terminal newline and arbitrary Unicode names', () => {
    expect(assessExercise(lesson.exercises[0], context(0, 'Привет, мир!')).results.every((result) => result.passed)).toBe(true);
    for (const name of ['Лея', '李雷', 'L3x', 'Меня зовут Sam', '007', '🐈']) expect(assessExercise(lesson.exercises[1], context(1, name + '\n')).diagnosis).toBeUndefined();
  });
  it('requires two real print calls and two nonempty lines, not literal source matching', () => {
    expect(passed(2).results.every((result) => result.passed)).toBe(true);
    expect(assessExercise(lesson.exercises[2], context(2, 'a\nb\n', 1)).diagnosis?.id).toBe('print-count');
    for (const output of ['', 'a\n', 'a\n\n', 'a\nb\nc\n']) expect(assessExercise(lesson.exercises[2], context(2, output, 2)).diagnosis?.id).toBe('line-count');
  });
  it('pinpoints a missing comma, whitespace and the first differing character', () => {
    expect(textDifference('Привет мир!', 'Привет, мир!')).toMatchObject({ id: 'missing-character', actual: 'Привет мир!', expected: 'Привет, мир!' });
    expect(textDifference('Привет мир!', 'Привет, мир!').message).toContain('запятой');
    expect(textDifference('Привет,мир!', 'Привет, мир!').message).toContain('пробела');
    expect(textDifference('Привет,  мир!', 'Привет, мир!').message).toContain('позиции 9');
    expect(textDifference('Привет, Мир!', 'Привет, мир!').message).toContain('«М»');
  });
  it('only explains syntax causes supported by the actual Python message', () => {
    expect(diagnosePythonProblem({ type: 'SyntaxError', message: 'unterminated string literal', traceback: '', line: 2 })).toMatchObject({ id: 'unclosed-quote', line: 2 });
    expect(diagnosePythonProblem({ type: 'SyntaxError', message: "'(' was never closed", traceback: '' }).id).toBe('unclosed-parenthesis');
    const unknown = diagnosePythonProblem({ type: 'SyntaxError', message: 'invalid syntax', traceback: '' });
    expect(unknown.id).toBe('syntax');
    expect(unknown.message).toContain('не определяю');
    expect(diagnosePythonProblem({ type: 'OverflowError', message: 'math range error', traceback: '' }).id).toBe('python-error');
  });
  it('does not pass errors or mistake a generic failure for a Python line diagnosis', () => {
    for (const status of ['error', 'stopped', 'timeout'] as const) expect(assessExercise(lesson.exercises[0], context(0, outputs[0], 1, status)).results.every((result) => result.passed)).toBe(false);
    expect(rawPythonProblem({ ...execution, status: 'error', error: 'Загрузка недоступна' })).toBeUndefined();
    expect(rawPythonProblem({ ...execution, status: 'error', error: 'File "main.py", line 2\nNameError: name not defined' })?.line).toBe(2);
    expect(rawPythonProblem({ ...execution, status: 'error', error: 'PythonError: Traceback (most recent call last):\nFile "main.py", line 1\nSyntaxError: invalid syntax' })).toMatchObject({ type: 'SyntaxError', message: 'invalid syntax', line: 1 });
  });
  it('offers context-sensitive hints one level at a time, with a different example', () => {
    const missing = textDifference('Привет мир!', 'Привет, мир!');
    expect(exerciseHint(lesson.exercises[0], 1, missing)).toContain('знаки');
    expect(exerciseHint(lesson.exercises[1], 1, undefined, '# Комментарий')).toContain('комментарий');
    expect(exerciseHint(lesson.exercises[1], 2)).toContain('Доброе утро!');
    expect(exerciseHint(lesson.exercises[1], 2)).not.toContain('Саша');
    expect(exerciseHint(lesson.exercises[2], 3)).toContain('две отдельные');
    expect(exerciseHint(lesson.exercises[0], 3, { id: 'unclosed-parenthesis', title: '', message: '' })).toContain('закрывающая )');
    expect(exerciseHint(lesson.exercises[1], 1, { id: 'unknown-name', title: '', message: '' })).toContain('название команды');
    expect(exerciseHint(lesson.exercises[0], 3, { id: 'syntax', title: '', message: '' })).toContain('строку с ошибкой');
  });
  it('keeps source as data in the grading adapter and rejects incomplete metadata', () => {
    const source = 'print("$& </script> \\" 🐍")\n';
    expect(pythonGradingSource(source)).toContain('__codepath_check__.py');
    expect(pythonGradingSource(source)).toContain('await __codepath_check__()');
    expect(pythonGradingSource(source)).not.toContain('__SOURCE_JSON__');
    const internal=decodeGradingExecution({...execution,status:'error',error:"SyntaxError: 'await' outside function",stderr:'internal stack'});
    expect(internal.valid).toBe(false);expect(internal.problem).toBeUndefined();expect(internal.execution.error).toContain('Служебная проверка CodePath');expect(internal.execution.error).not.toContain('await');expect(internal.execution.stderr).toBe('');
    expect(decodeGradingExecution({ ...execution, stdout: '{}' }).valid).toBe(false);
    expect(decodeGradingExecution({ ...execution, stdout: '{"protocol":"codepath-exercise-1","stdout":"","stderr":"","printCalls":1,"problem":null}' }).valid).toBe(true);
  });
});

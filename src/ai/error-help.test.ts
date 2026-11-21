import { describe, expect, it } from 'vitest';
import { AutomaticErrorGate, automaticHelpEnabled, boundedTutorExercise, failureFromAssessment, withAiConsent, withAutomaticErrorHelp } from './error-help';
import { createProfile } from '../storage/database';
import type { ExerciseAssessment } from '../domain/practice';

const at = '2026-10-21T20:00:00Z';
const exercise = { lessonId: 'python-first-program', exerciseId: 'change-greeting', task: 'Измени приветствие', code: 'print("Привет, друг!")', stdout: 'Привет, друг!\n', error: '' };
const failure = { id: 'synthetic-check-1', exercise };
const status = { available: true, session: 'synthetic-session' };

describe('automatic error help is scoped, opt-in and separate from grading', () => {
  it('does not treat old general consent as permission to send code automatically', () => {
    expect(automaticHelpEnabled(undefined)).toBe(false);
    expect(automaticHelpEnabled({ enabled: true, at })).toBe(false);
    expect(automaticHelpEnabled({ enabled: false, at, automaticErrors: { enabled: true, at } })).toBe(false);
  });
  it('persists explicit permission without mutating progress, drafts or previous records', () => {
    const profile = createProfile();
    profile.completed = { 'hello-web': at };
    const next = withAutomaticErrorHelp(profile, true, at);
    expect(automaticHelpEnabled(next.aiConsent)).toBe(true);
    expect(next.completed).toBe(profile.completed); expect(next.attempts).toBe(profile.attempts);
    expect(profile.aiConsent).toBeUndefined();
    expect(automaticHelpEnabled(withAutomaticErrorHelp(next, false, at).aiConsent)).toBe(false);
    expect(withAutomaticErrorHelp(next, false, at).aiConsent?.enabled).toBe(true);
  });
  it('claims only one request per fresh failed check and never on unavailable or unconsented events', () => {
    const gate = new AutomaticErrorGate();
    const consent = withAutomaticErrorHelp(createProfile(), true, at).aiConsent;
    expect(gate.take(failure, status, undefined)).toBe(false);
    expect(gate.take(failure, { available: false, session: null }, consent)).toBe(false);
    expect(gate.take(null, status, consent)).toBe(false);
    expect(gate.take(failure, status, consent)).toBe(true);
    expect(gate.take({ ...failure }, status, consent)).toBe(false);
    expect(gate.take({ ...failure, id: 'synthetic-check-2' }, status, consent)).toBe(true);
    expect(new AutomaticErrorGate().take(null, status, consent)).toBe(false);
  });
  it('revoking and re-enabling general AI consent does not silently restore automatic code sharing', () => {
    const granted = withAutomaticErrorHelp(createProfile(), true, at);
    const revoked = withAiConsent(granted, false, at);
    expect(automaticHelpEnabled(revoked.aiConsent)).toBe(false);
    expect(automaticHelpEnabled(withAiConsent(revoked, true, at).aiConsent)).toBe(false);
    expect(revoked.completed).toBe(granted.completed);
  });
  it('copies actual failed results and source into the event, never inventing a failure after success', () => {
    const assessment: ExerciseAssessment = { results: [{ id: 'stdout', passed: false, message: 'Выведен другой текст' }], context: {
      lessonId: exercise.lessonId, exerciseId: exercise.exerciseId, practiceVersion: 2, code: exercise.code, goal: exercise.task,
      execution: { status: 'success', stdout: exercise.stdout, stderr: '', error: '', durationMs: 1 }, help: { hintLevel: 0 }, expected: { kind: 'fixed', printCalls: 1 },
    } };
    const snapshot = failureFromAssessment(assessment, failure.id);
    expect(snapshot?.exercise).toMatchObject(exercise);
    assessment.context.code = 'changed later';
    expect(snapshot?.exercise.code).toBe(exercise.code);
    expect(failureFromAssessment({ ...assessment, results: [{ id: 'stdout', passed: true, message: 'OK' }] }, 'success')).toBeNull();
    expect(failureFromAssessment({ ...assessment, results: [] }, 'none')).toBeNull();
  });
  it('enforces the server context size bounds without changing the editor source', () => {
    const original = { ...exercise, code: 'x'.repeat(7000), task: 't'.repeat(2100), stdout: 's'.repeat(2100), error: 'e'.repeat(2100), checks: Array.from({ length: 11 }, () => ({ id: 'i'.repeat(110), passed: false, message: 'm'.repeat(510) })) };
    const bounded = boundedTutorExercise(original);
    expect(bounded.code).toHaveLength(6000); expect(bounded.task).toHaveLength(2000); expect(bounded.stdout).toHaveLength(2000); expect(bounded.error).toHaveLength(2000);
    expect(bounded.checks).toHaveLength(10); expect(bounded.checks![0].id).toHaveLength(100); expect(bounded.checks![0].message).toHaveLength(500);
    expect(original.code).toHaveLength(7000);
  });
});

import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { createProfile, loadDraft, loadProfile, saveDraft, saveProfile, loadSourceDraft, saveSourceDraft } from './database';
import { firstWebFlow } from '../content/lesson-flows';
import { applyLearningEvent } from '../learning/lesson-flow';
import { firstPythonLesson } from '../content/python-course';
import { exerciseDraftId, updateExerciseHelp, visitExercise } from '../learning/practice-progress';

describe('IndexedDB persistence', () => {
  it('round-trips versioned exercises and assistance without replacing legacy completion or drafts', async () => {
    const legacy = createProfile();
    legacy.completed['python-first-program'] = '2026-10-18T10:00:00Z';
    legacy.attempts.push({ lessonId: 'python-first-program', at: '2026-10-18T10:00:00Z', passed: true, failedTests: [] });
    const lesson = firstPythonLesson;
    const profile = updateExerciseHelp(visitExercise(legacy, lesson, lesson.exercises[0].id), lesson, lesson.exercises[0].id, 'solution', '2026-10-19T10:00:00Z');
    await saveSourceDraft('python', lesson.id, 'print("Старое решение")');
    for (const exercise of lesson.exercises) await saveSourceDraft('python', exerciseDraftId(lesson, exercise.id), exercise.starter);
    await saveProfile(profile);
    expect(await loadProfile()).toEqual(profile);
    expect((await loadProfile())?.completed).toEqual(legacy.completed);
    expect((await loadProfile())?.attempts).toEqual(legacy.attempts);
    expect((await loadSourceDraft('python', lesson.id))?.source).toBe('print("Старое решение")');
    for (const exercise of lesson.exercises) expect((await loadSourceDraft('python', exerciseDraftId(lesson, exercise.id)))?.source).toBe(exercise.starter);
  });
  it('keeps independent Python lesson, Python playground, JavaScript and legacy web drafts', async () => {
    const web = { html: '<p>Старый код</p>', css: '', javascript: 'console.log(1)' };
    await saveDraft('playground', web);
    await saveDraft('playground:javascript', { ...web, javascript: 'console.log(2)' });
    await saveSourceDraft('python', 'playground', 'print("Свободный код")');
    await saveSourceDraft('python', 'python-first-program', '');
    expect(await loadDraft('playground')).toEqual(web);
    expect((await loadDraft('playground:javascript'))?.javascript).toBe('console.log(2)');
    expect((await loadSourceDraft('python', 'playground'))?.source).toBe('print("Свободный код")');
    expect((await loadSourceDraft('python', 'python-first-program'))?.source).toBe('');
    expect(await loadSourceDraft('rust', 'playground')).toBeUndefined();
  });
  it('round-trips optional theory progress alongside legacy data without a database migration', async () => {
    const legacy = createProfile();
    legacy.completed['make-space'] = '2026-10-18T10:00:00Z';
    const profile = applyLearningEvent(legacy, firstWebFlow, { type: 'read', stepId: 'page' }, '2026-10-18T10:00:00Z');
    await saveDraft('hello-web', { html: '<p>Существующий черновик</p>', css: '', javascript: '' });
    await saveProfile(profile);
    expect(await loadProfile()).toEqual(profile);
    expect((await loadProfile())?.completed).toEqual(legacy.completed);
    expect((await loadDraft('hello-web'))?.html).toBe('<p>Существующий черновик</p>');
  });
  it('persists settings, completion and history', async () => {
    const profile = createProfile();
    profile.completed['hello-web'] = '2026-10-18T10:00:00Z';
    profile.settings.theme = 'light';
    profile.attempts.push({ lessonId: 'hello-web', at: '2026-10-18T10:00:00Z', passed: true, failedTests: [] });
    await saveProfile(profile);
    expect(await loadProfile()).toEqual(profile);
  });
  it('keeps lesson drafts and playground separate, including empty files', async () => {
    const draft = { html: '<h1>Привет</h1>', css: '', javascript: '' };
    await saveDraft('hello-web', draft);
    await saveDraft('playground', { ...draft, html: '' });
    expect(await loadDraft('hello-web')).toEqual(draft);
    expect((await loadDraft('playground'))?.html).toBe('');
    expect(await loadDraft('missing')).toBeUndefined();
  });
  it('reads an unchanged v0.1 profile without course fields and preserves every draft', async () => {
    const legacy = {
      version: 1 as const,
      completed: { 'hello-web': '2026-10-18T10:00:00Z' },
      attempts: [{ lessonId: 'hello-web', at: '2026-10-18T10:00:00Z', passed: true, failedTests: [] }],
      settings: { theme: 'dark' as const, fontSize: 16, wordWrap: false },
    };
    await saveProfile(legacy);
    await saveDraft('hello-web', { html: '<h1>Мой старый код</h1>', css: '', javascript: '' });
    expect(await loadProfile()).toEqual(legacy);
    expect(await loadDraft('hello-web')).toEqual({ html: '<h1>Мой старый код</h1>', css: '', javascript: '' });
    await saveProfile({ ...legacy, selectedCourseId: 'web-workshop' });
    expect((await loadProfile())?.attempts).toEqual(legacy.attempts);
  });
});

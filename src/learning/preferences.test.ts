import { describe, expect, it } from 'vitest';
import { createProfile, loadDraft, loadProfile, saveDraft, saveProfile } from '../storage/database';
import { describeInterest, getInterestCourses, getInterestOptions } from '../content/interests';
import { getSelectedCourse } from '../content/catalog';
import { createLearningPreferences, dailyGoalLabel, interestKey, needsOnboarding, restoreOnboardingDraft, skipOnboarding, updatePreferences, withLegacyPreferences } from './preferences';
import type { Profile } from '../domain/types';
import type { LearningInterest } from '../domain/preferences';
import 'fake-indexeddb/auto';
it('retains an explicitly selected compatible web workshop while still aligning a changed language',()=>{
  const profile=createProfile();
  profile.selectedCourseId='web-workshop';
  profile.learningPreferences={...createLearningPreferences(),interests:[{kind:'language',languageId:'javascript'}]};
  profile.completed['hello-web']='2026-10-25T00:00:00Z';
  expect(withLegacyPreferences(profile,'2026-10-25T00:00:00Z').selectedCourseId).toBe('web-workshop');
  profile.learningPreferences.interests=[{kind:'language',languageId:'python'}];
  expect(withLegacyPreferences(profile,'2026-10-25T00:00:00Z').selectedCourseId).toBe('python-basics');
  expect(profile.completed['hello-web']).toBeTruthy();
});

const at = '2026-10-18T20:00:00.000Z';
it('restores three-step setup and accepts older drafts without a group, rejecting malformed group values', () => {
  const draft = { version: 1, step: 'groups', groupId: 'games', interests: [{ kind: 'language', languageId: 'cpp' }], goal: { choice: 'none', customMinutes: '' } };
  expect(restoreOnboardingDraft(draft)).toEqual(draft);
  const legacy = { ...draft, step: 'goal', groupId: undefined };
  expect(restoreOnboardingDraft(legacy)).toEqual(legacy);
  expect(restoreOnboardingDraft({ ...draft, groupId: 4 })).toBeUndefined();
  expect(restoreOnboardingDraft({ ...draft, groupId: 'x'.repeat(65) })).toBeUndefined();
});
it('restores the Android local model id in the same existing onboarding draft', () => {
  const draft = { version: 1, step: 'ai', interests: [], goal: { choice: 'none', customMinutes: '' }, ai: { mode: 'local', modelId: 'smollm2-135m-instruct-q3ks' } };
  expect(restoreOnboardingDraft(draft)).toEqual(draft);
});
const interests: LearningInterest[] = [
  { kind: 'language', languageId: 'python' },
  { kind: 'language', languageId: 'typescript' },
  { kind: 'direction', directionId: 'computer-science' },
];

describe('voluntary learning preferences', () => {
  it('does not preselect languages, foundations, an active course or a daily goal', () => {
    const profile = createProfile();
    expect(profile.selectedCourseId).toBeNull();
    expect(profile.learningPreferences).toEqual(createLearningPreferences());
    expect(needsOnboarding(profile)).toBe(true);
    expect(getSelectedCourse(profile.selectedCourseId)).toBeUndefined();
  });

  it('stores selected interests and selects the matching course without marking skills', () => {
    const original = createProfile();
    const profile = updatePreferences(original, [...interests, interests[0]], { kind: 'preset', id: 'ten-fifteen' }, at);
    expect(profile.learningPreferences?.interests).toEqual(interests);
    expect(profile.learningPreferences?.onboarding).toEqual({ status: 'completed', at });
    expect(profile.selectedCourseId).toBe('python-basics');
    expect(profile.completed).toBe(original.completed);
    expect(profile.attempts).toBe(original.attempts);
    expect(original.learningPreferences?.interests).toEqual([]);
    expect(needsOnboarding(profile)).toBe(false);
  });

  it('skip leaves an empty, unassigned profile and does not infer interests from practice', () => {
    const original = { ...createProfile(), completed: { 'hello-web': at } };
    const skipped = skipOnboarding(original, at);
    expect(skipped.learningPreferences?.interests).toEqual([]);
    expect(skipped.learningPreferences?.onboarding?.status).toBe('skipped');
    expect(skipped.selectedCourseId).toBeNull();
    expect(skipped.completed).toEqual(original.completed);
    expect(needsOnboarding(skipped)).toBe(false);
  });

  it('adapts legacy profiles additively without inventing choices or forcing onboarding', () => {
    const old: Profile = {
      version: 1, selectedCourseId: 'web-workshop',
      completed: { 'hello-web': at, unknown: at },
      attempts: [{ lessonId: 'hello-web', at, passed: true, failedTests: [] }],
      lessonLearning: { 'hello-web': { contentVersion: 1, completedStepIds: ['page'], currentStepId: 'tags', phase: 'theory' } },
      settings: { theme: 'light', fontSize: 18, wordWrap: false },
    };
    const restored = withLegacyPreferences(old, at);
    expect(restored.selectedCourseId).toBe(old.selectedCourseId);
    for (const field of ['completed', 'attempts', 'settings', 'lessonLearning'] as const) expect(restored[field]).toBe(old[field]);
    expect(restored.learningPreferences?.interests).toEqual([]);
    expect(restored.learningPreferences?.onboarding?.status).toBe('legacy');
    expect(needsOnboarding(restored)).toBe(false);
    const edited = updatePreferences(restored, interests, null, at);
    expect(edited.selectedCourseId).toBe('python-basics');
    expect(edited.completed).toBe(old.completed);
    expect(withLegacyPreferences(edited, at)).toBe(edited);
    expect(withLegacyPreferences({ ...old, selectedCourseId: undefined }, at).selectedCourseId).toBeUndefined();
  });

  it('keeps planned and unknown active IDs without web substitution', () => {
    const initial = { ...createProfile(), selectedCourseId: 'cs-foundations' };
    const edited = updatePreferences(initial, [{ kind: 'course', courseId: 'web-workshop' }], null, at);
    expect(edited.selectedCourseId).toBe('cs-foundations');
    expect(getSelectedCourse(edited.selectedCourseId)?.status).toBe('planned');
    const unknown = withLegacyPreferences({ ...initial, selectedCourseId: 'future-course' }, at);
    expect(unknown.selectedCourseId).toBe('future-course');
    expect(getSelectedCourse(unknown.selectedCourseId)).toBeUndefined();
  });

  it('lets users remove interests and course selection without clearing existing practice', () => {
    const prepared = updatePreferences({ ...createProfile(), selectedCourseId: 'web-workshop', completed: { 'hello-web': at } }, interests, { kind: 'custom', minutes: 17 }, at);
    const cleared = updatePreferences(prepared, [], null, at);
    expect(cleared.learningPreferences?.interests).toEqual([]);
    expect(cleared.selectedCourseId).toBeNull();
    expect(cleared.completed).toEqual({ 'hello-web': at });
  });

  it('validates custom minutes without interpreting the preference as a timer', () => {
    expect(dailyGoalLabel(null)).toBe('Без ежедневной цели');
    expect(dailyGoalLabel({ kind: 'preset', id: 'ten-fifteen' })).toBe('10-15 минут');
    expect(dailyGoalLabel({ kind: 'custom', minutes: 17 })).toBe('17 минут');
    for (const minutes of [0, -1, 1.5, 1441, NaN, Infinity]) expect(() => updatePreferences(createProfile(), [], { kind: 'custom', minutes }, at)).toThrow();
  });

  it('derives current availability honestly and keeps language metadata separate from courses', () => {
    const options = getInterestOptions();
    expect(options.filter((option) => option.interest.kind === 'language').map((option) => option.title)).toEqual(['Python', 'JavaScript', 'TypeScript', 'C', 'C++', 'C#', 'Java', 'Kotlin', 'Swift', 'Dart', 'Go', 'Rust', 'PHP', 'Ruby', 'R', 'Julia', 'Lua', 'Bash', 'Haskell', 'Elixir']);
    expect(options.find((option) => option.title === 'Python')?.status).toBe('Курс доступен');
    expect(options.find((option) => option.title === 'C++')?.status).toBe('Программа с ИИ');
    expect(options.find((option) => option.title === 'JavaScript')?.status).toBe('Есть веб-практика');
    expect(options.some((option) => option.interest.kind === 'language' && ['HTML', 'CSS'].includes(option.title))).toBe(false);
    expect(getInterestCourses({ kind: 'language', languageId: 'python' }).map((course) => course.id)).toEqual(['python-basics']);
    expect(getInterestCourses({ kind: 'language', languageId: 'typescript' })).toEqual([]);
    expect(new Set(options.map((option) => option.key)).size).toBe(options.length);
    expect(interestKey({ kind: 'language', languageId: 'python' })).not.toBe(interestKey({ kind: 'course', courseId: 'python' }));
    expect(describeInterest({ kind: 'language', languageId: 'future-language' }).title).toBe('future-language');
  });

  it('round-trips preferences, theory and drafts in the existing IndexedDB schema', async () => {
    const profile = updatePreferences({ ...createProfile(), selectedCourseId: 'web-workshop', completed: { 'hello-web': at } }, interests, { kind: 'custom', minutes: 17 }, at);
    await saveDraft('hello-web', { html: '<h1>Сохранено</h1>', css: '', javascript: '' });
    await saveProfile(profile);
    expect(await loadProfile()).toEqual(profile);
    expect((await loadProfile())?.version).toBe(1);
    expect((await loadDraft('hello-web'))?.html).toBe('<h1>Сохранено</h1>');
  });
});

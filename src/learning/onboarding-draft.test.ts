import { expect, it } from 'vitest';
import 'fake-indexeddb/auto';
import { completeOnboarding, restoreOnboardingDraft, skipOnboarding, updatePreferences } from './preferences';
import { createProfile, loadProfile, saveProfile } from '../storage/database';
import { describeInterest } from '../content/interests';
import { selectedPlaygrounds } from './playground';
import type { OnboardingDraft } from '../domain/preferences';

const draft: OnboardingDraft = { version: 1, step: 'goal', interests: [{ kind: 'custom', id: 'custom-zig', subjectKind: 'language', title: 'Zig' }, { kind: 'language', languageId: 'python' }], goal: { choice: 'custom', customMinutes: '17' } };

it('restores AI setup without enabling consent or changing existing results', () => {
  const ai = { mode: 'local', modelId: 'qwen3-4b-q4km' } as const;
  const nextDraft = { ...draft, step: 'ai', ai } as const;
  expect(restoreOnboardingDraft(nextDraft)).toEqual(nextDraft);
  expect(restoreOnboardingDraft({ ...nextDraft, ai: { ...ai, modelId: 'unknown' } })).toBeUndefined();
  const profile = { ...createProfile(), onboardingDraft: nextDraft };
  const next = completeOnboarding(profile, draft.interests, null, 'now');
  expect(next.aiSetup).toEqual(ai);
  expect(next.aiConsent).toEqual(profile.aiConsent);
  expect(next.completed).toEqual(profile.completed);
});
it('round-trips unfinished selection separately without claiming courses or knowledge', async () => {
  const profile = { ...createProfile(), completed: { 'hello-web': 'old' }, onboardingDraft: draft };
  await saveProfile(profile);
  const stored = await loadProfile();
  expect(restoreOnboardingDraft(stored?.onboardingDraft)).toEqual(draft);
  expect(stored?.learningPreferences?.interests).toEqual([]);
  expect(stored?.completed).toEqual({ 'hello-web': 'old' });
});
it('discards only the setup draft on completion or explicit skip', () => {
  const profile = { ...createProfile(), completed: { 'hello-web': 'old' }, onboardingDraft: draft };
  for (const next of [completeOnboarding(profile, draft.interests, { kind: 'custom', minutes: 17 }, 'now'), skipOnboarding(profile, 'now')]) {
    expect(next.onboardingDraft).toBeUndefined(); expect(next.completed).toBe(profile.completed); expect(next.attempts).toBe(profile.attempts);
    expect(next.selectedCourseId).toBe(next.learningPreferences?.onboarding?.status==='completed'?'python-basics':null);
  }
  expect(skipOnboarding(profile, 'now').learningPreferences?.interests).toEqual([]);
});
it('validates optional setup state without rejecting an otherwise valid old profile', () => {
  expect(restoreOnboardingDraft(undefined)).toBeUndefined();
  for (const bad of [{ ...draft, version: 99 }, { ...draft, goal: null }, { ...draft, interests: [null] }, { ...draft, interests: [{ kind: 'custom', title: 'x', id: '', subjectKind: 'language' }] }, { ...draft, goal: { choice: 'unknown' } }]) expect(restoreOnboardingDraft(bad)).toBeUndefined();
  expect(createProfile().onboardingDraft).toBeUndefined();
});
it('custom names never alias registered languages, executors or courses', () => {
  const interest = { kind: 'custom' as const, id: 'not-python', subjectKind: 'language' as const, title: 'Python' };
  const updated = updatePreferences(createProfile(), [interest], null, 'now');
  expect(updated.learningPreferences?.interests).toEqual([interest]);
  expect(describeInterest(interest)).toMatchObject({ title: 'Python', courses: [], hasAvailableCourse: false, displayStatus: 'Практика не готова' });
  expect(selectedPlaygrounds([interest])).toEqual([{ id: 'custom-not-python', title: 'Python', executorId: undefined, description: 'Свой интерес сохранён. Исполнитель и проверенная практика пока не готовы' }]);
  expect(() => updatePreferences(createProfile(), [{ ...interest, title: 'x'.repeat(151) }], null, 'now')).toThrow();
});

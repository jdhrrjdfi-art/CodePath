import { describe, expect, it } from 'vitest';
import { completeOnboarding, homeUsesInterests, updatePreferences } from './preferences';
import { createProfile } from '../storage/database';
import type { LearningInterest } from '../domain/preferences';

const at = '2026-10-18T20:00:00.000Z';
const python: LearningInterest = { kind: 'language', languageId: 'python' };
const web: LearningInterest = { kind: 'course', courseId: 'web-workshop' };

describe('v0.2.2 home context UX hotfix', () => {
  it('repeated setup selects the requested language without losing existing work', () => {
    const old = {
      ...createProfile(), selectedCourseId: 'web-workshop', completed: { 'hello-web': at, unknown: at },
      attempts: [{ lessonId: 'hello-web', at, passed: true, failedTests: [] }],
      lessonLearning: { 'hello-web': { contentVersion: 1, completedStepIds: ['page'], currentStepId: 'tags', phase: 'theory' as const } },
    };
    const next = completeOnboarding(old, [python], null, at);
    expect(next.selectedCourseId).toBe('python-basics');
    expect(next.learningPreferences?.interests).toEqual([python]);
    expect(next.learningPreferences?.onboarding).toEqual({ status: 'completed', at });
    for (const field of ['completed', 'attempts', 'lessonLearning'] as const) expect(next[field]).toBe(old[field]);
    expect(old.selectedCourseId).toBe('web-workshop');
  });

  it('honours cached v0.2.2 interests even before a user repeats setup', () => {
    const cached = updatePreferences({ ...createProfile(), selectedCourseId: 'web-workshop' }, [python], null, at);
    expect(cached.selectedCourseId).toBe('python-basics');
    expect(homeUsesInterests(cached)).toBe(true);
    expect(homeUsesInterests(updatePreferences(cached, [python, web], null, at))).toBe(true);
  });

  it('never promotes one of several interests and treats every language equally', () => {
    for (const languageId of ['python', 'javascript', 'cpp', 'typescript']) {
      const profile = updatePreferences({ ...createProfile(), selectedCourseId: 'web-workshop' }, [{ kind: 'language', languageId }], null, at);
      expect(homeUsesInterests(profile)).toBe(true);
    }
    const multiple = updatePreferences({ ...createProfile(), selectedCourseId: 'python-basics' }, [python, { kind: 'language', languageId: 'typescript' }], null, at);
    expect(homeUsesInterests(multiple)).toBe(true);
  });

  it('allows the explicitly selected standalone web practice and keeps legacy access', () => {
    const profile = updatePreferences(createProfile(), [web], null, at);
    expect(homeUsesInterests(profile)).toBe(true);
    expect(homeUsesInterests({ ...profile, selectedCourseId: 'web-workshop' })).toBe(false);
    expect(homeUsesInterests({ ...createProfile(), selectedCourseId: 'web-workshop' })).toBe(false);
  });

});

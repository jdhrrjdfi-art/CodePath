import { describe, expect, it } from 'vitest';
import { createProfile, loadDraft, loadProfile, saveDraft, saveProfile } from '../storage/database';
import { describeInterest, getInterestCourses, getInterestOptions } from '../content/interests';
import { getSelectedCourse } from '../content/catalog';
import { createLearningPreferences, dailyGoalLabel, interestKey, needsOnboarding, restoreOnboardingDraft, updatePreferences, withLegacyPreferences } from './preferences';
import type { Profile } from '../domain/types';
import type { LearningInterest } from '../domain/preferences';
import 'fake-indexeddb/auto';
import { lastActiveCourseLesson, myPathModel } from './my-path';
import { getCourse } from '../content/catalog';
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

  it('keeps deselected language history and exposes only one copy of each course in My Path', () => {
    const original={...createProfile(),completed:{'python-first-program':at,'hello-web':at}};
    const selected=updatePreferences(original,[{kind:'language',languageId:'python'},{kind:'language',languageId:'javascript'},{kind:'language',languageId:'julia'},{kind:'course',courseId:'web-workshop'}],null,at);
    const path=myPathModel(selected);
    expect(path.interests.filter(item=>item.kind==='language').map(item=>item.kind==='language'?item.languageId:'')).toEqual(['python','javascript','julia']);
    expect(path.activeCourse?.id).toBe('python-basics');
    expect(path.alternatives.map(course=>course.id)).toEqual(['web-workshop']);
    expect(path.preparation).toEqual([]);
    const removed=updatePreferences(selected,[{kind:'language',languageId:'python'},{kind:'language',languageId:'javascript'},{kind:'course',courseId:'web-workshop'}],null,at);
    expect(myPathModel(removed).interests.some(item=>item.kind==='language'&&item.languageId==='julia')).toBe(false);
    expect(removed.completed).toEqual(original.completed);
    const returned=updatePreferences(removed,[...removed.learningPreferences!.interests,{kind:'language',languageId:'julia'}],null,at);
    expect(myPathModel(returned).interests.some(item=>item.kind==='language'&&item.languageId==='julia')).toBe(true);
    expect(myPathModel(returned).preparation).toEqual([]);
    expect(returned.completed).toEqual(original.completed);
  });

  it('does not promote an old course outside current preferences', () => {
    const profile=updatePreferences(createProfile(),[{kind:'language',languageId:'python'},{kind:'language',languageId:'julia'}],null,at);
    const path=myPathModel({...profile,selectedCourseId:'web-workshop'});
    expect(path.activeCourse?.id).toBe('python-basics');
    expect(path.interests.filter(item=>item.kind==='language').map(item=>item.kind==='language'?item.languageId:'')).toEqual(['python','julia']);
    expect(path.preparation).toEqual([]);
    expect(path.alternatives.some(course=>course.id==='web-workshop')).toBe(false);
    expect(getCourse('web-workshop')?.status).toBe('available');
  });

  it('aligns an explicitly selected course with any chosen language it teaches', () => {
    const profile=updatePreferences(createProfile(),[{kind:'language',languageId:'python'},{kind:'language',languageId:'javascript'}],null,at);
    const switched=updatePreferences({...profile,selectedCourseId:'web-workshop'},profile.learningPreferences!.interests,null,at);
    expect(switched.selectedCourseId).toBe('web-workshop');
    expect(switched.settings.forecastLanguage).toBe('javascript');
    expect(switched.completed).toBe(profile.completed);
  });

  it('continues the most recently active unfinished lesson in the selected course',()=>{
    const profile=createProfile();
    profile.completed['hello-web']=at;
    profile.lessonLearning={'safe-notes':{contentVersion:1,completedStepIds:['intro'],currentStepId:'try-it',phase:'theory',practiceOpenedAt:'2026-10-26T12:00:00Z'}};
    profile.attempts=[{lessonId:'safe-notes',courseId:'web-workshop',at:'2026-10-27T12:00:00Z',passed:false,failedTests:[]}];
    expect(lastActiveCourseLesson(profile,getCourse('web-workshop')!)?.id).toBe('safe-notes');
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

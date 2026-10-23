import { t } from "../i18n/locale";
import type { DailyGoal, LearningInterest, LearningPreferences, OnboardingDraft } from '../domain/preferences';
import type { Profile } from '../domain/types';

export function createLearningPreferences(): LearningPreferences {
  return { version: 1, interests: [], dailyGoal: null, onboarding: null };
}

export function interestKey(interest: LearningInterest) {
  if (interest.kind === 'language') return 'language:' + interest.languageId;
  if (interest.kind === 'direction') return 'direction:' + interest.directionId;
  if (interest.kind === 'custom') return 'custom:' + interest.id;
  return 'course:' + interest.courseId;
}

export function withLegacyPreferences(profile: Profile, at: string): Profile {
  if (profile.learningPreferences) return profile;
  return { ...profile, learningPreferences: { ...createLearningPreferences(), onboarding: { status: 'legacy', at } } };
}

export function needsOnboarding(profile: Profile) {
  return profile.learningPreferences?.onboarding === null;
}

export function updatePreferences(profile: Profile, interests: LearningInterest[], dailyGoal: DailyGoal | null, at: string): Profile {
  for (const interest of interests) {
    if (interest.kind === 'custom' && (!interest.id || interest.id.length > 100 || !interest.title.trim() || interest.title.length > 150 || !['language', 'topic'].includes(interest.subjectKind))) throw new Error(t("Укажи название до 150 символов."));
  }
  if (dailyGoal?.kind === 'custom' && (!Number.isInteger(dailyGoal.minutes) || dailyGoal.minutes < 1 || dailyGoal.minutes > 1440)) throw new Error(t("Укажите целое число минут от 1 до 1440."));
  const preferences = profile.learningPreferences ?? createLearningPreferences();
  const uniqueInterests = [...new Map(interests.map((interest) => [interestKey(interest), interest])).values()];
  return {
    ...profile,
    learningPreferences: {
      ...preferences, interests: uniqueInterests, dailyGoal,
      onboarding: preferences.onboarding ?? { status: 'completed', at },
    },
  };
}

export function skipOnboarding(profile: Profile, at: string): Profile {
  const preferences = profile.learningPreferences ?? createLearningPreferences();
  return { ...profile, onboardingDraft: undefined, selectedCourseId: null, learningPreferences: { ...preferences, interests: [], onboarding: { status: 'skipped', at } } };
}

export function completeOnboarding(profile: Profile, interests: LearningInterest[], dailyGoal: DailyGoal | null, at: string): Profile {
  const next = updatePreferences(profile, interests, dailyGoal, at);
  return { ...next, onboardingDraft: undefined, selectedCourseId: null, learningPreferences: { ...next.learningPreferences!, onboarding: { status: 'completed', at } } };
}

export function restoreOnboardingDraft(value: unknown): OnboardingDraft | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const draft = value as OnboardingDraft;
  if (draft.version !== 1 || !['groups', 'interests', 'goal'].includes(draft.step) || (draft.groupId !== undefined && (typeof draft.groupId !== 'string' || draft.groupId.length > 64)) || !Array.isArray(draft.interests) || draft.interests.length > 100 ||
    !draft.goal || !['none', 'custom', 'five', 'ten-fifteen', 'twenty-thirty'].includes(draft.goal.choice) || typeof draft.goal.customMinutes !== 'string' || draft.goal.customMinutes.length > 8) return undefined;
  const valid = draft.interests.every(interest => interest && typeof interest === 'object' && (
    interest.kind === 'language' ? typeof interest.languageId === 'string' : interest.kind === 'direction' ? typeof interest.directionId === 'string' :
    interest.kind === 'course' ? typeof interest.courseId === 'string' : interest.kind === 'custom' && typeof interest.id === 'string' && interest.id.length > 0 && interest.id.length <= 100 &&
    typeof interest.title === 'string' && interest.title.trim().length > 0 && interest.title.length <= 150 && ['language', 'topic'].includes(interest.subjectKind)));
  return valid ? draft : undefined;
}

export function homeUsesInterests(profile: Profile) {
  const interests = profile.learningPreferences?.interests ?? [];
  if (!interests.length) return false;
  return !(interests.length === 1 && interests[0].kind === 'course' && interests[0].courseId === profile.selectedCourseId);
}

export const dailyGoalPresets = [
  { id: 'five', get label() { return t("5 минут"); } },
  { id: 'ten-fifteen', get label() { return t("10–15 минут"); } },
  { id: 'twenty-thirty', get label() { return t("20–30 минут"); } },
] as const;

export function dailyGoalLabel(goal: DailyGoal | null | undefined) {
  if (!goal) return t("Без ежедневной цели");
  return goal.kind === 'custom' ? goal.minutes + t(" минут") : dailyGoalPresets.find((preset) => preset.id === goal.id)?.label ?? t("Цель недоступна в этой версии");
}

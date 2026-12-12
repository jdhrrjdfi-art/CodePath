import { t } from "../i18n/locale";
import type { DailyGoal, LearningInterest, LearningPreferences, OnboardingDraft } from '../domain/preferences';
import type { Profile } from '../domain/types';
import {courses,getCourse} from '../content/catalog';

export function alignSelectedLanguage(profile:Profile):Profile {
  const ids=profile.learningPreferences?.interests.filter(interest=>interest.kind==='language').map(interest=>interest.languageId)??[];
  const selectedCourseInterest=profile.learningPreferences?.interests.some(interest=>interest.kind==='course'&&interest.courseId===profile.selectedCourseId)??false;
  const current=getCourse(profile.selectedCourseId??'');
  const currentLanguage=current?.languageIds.find(id=>ids.includes(id));
  const currentMatches=current&&(
    currentLanguage!==undefined||selectedCourseInterest||
    profile.learningPreferences?.interests.some(interest=>interest.kind==='direction'&&interest.directionId===current.directionId)
  );
  const languageId=currentMatches&&currentLanguage
    ? (ids.includes(profile.settings.forecastLanguage??'')&&current.languageIds.includes(profile.settings.forecastLanguage!)?profile.settings.forecastLanguage:currentLanguage)
    : ids.includes(profile.settings.forecastLanguage??'')?profile.settings.forecastLanguage:ids[0];
  if(!ids.length&&!selectedCourseInterest)return profile;
  const candidates=courses.filter(course=>course.status==='available'&&course.languageIds.some(id=>ids.includes(id)));
  const course=currentMatches?current:candidates.find(course=>course.languageIds.includes(languageId??''))??candidates[0];
  const courseId=course?.id??(ids.length?null:profile.selectedCourseId??null);
  if(profile.selectedCourseId===courseId&&profile.settings.forecastLanguage===languageId)return profile;
  return {...profile,selectedCourseId:courseId,settings:{...profile.settings,forecastLanguage:languageId}};
}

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
  if (profile.learningPreferences) return alignSelectedLanguage(profile);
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
  return alignSelectedLanguage({
    ...profile,
    selectedCourseId: !uniqueInterests.some(interest=>interest.kind==='language') && profile.learningPreferences?.interests.some(interest=>interest.kind==='language') ? null : profile.selectedCourseId,
    learningPreferences: {
      ...preferences, interests: uniqueInterests, dailyGoal,
      onboarding: preferences.onboarding ?? { status: 'completed', at },
    },
  });
}

export function completeOnboarding(profile: Profile, interests: LearningInterest[], dailyGoal: DailyGoal | null, at: string): Profile {
  const next = updatePreferences(profile, interests, dailyGoal, at);
  return { ...next, aiSetup: profile.onboardingDraft?.ai ?? profile.aiSetup ?? profile.aiSetupDemo, onboardingDraft: undefined, learningPreferences: { ...next.learningPreferences!, experience: profile.onboardingDraft?.level ?? next.learningPreferences?.experience ?? 'beginner', onboarding: { status: 'completed', at } } };
}

export function restoreOnboardingDraft(value: unknown): OnboardingDraft | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const draft = value as OnboardingDraft;
  if (draft.ai !== undefined && (!draft.ai || !['local', 'external', 'subscription', 'api', 'none'].includes(draft.ai.mode) || !['smollm2-135m-instruct-q3ks', 'qwen3-4b-q4km', 'qwen3-1.7b-q4km', 'qwen3-06b-q8', 'qwen3-1.7b-q8', 'qwen3-8b-q4km'].includes(draft.ai.modelId))) return undefined;
  if (draft.ai?.external && (!['lmstudio','ollama','llamacpp'].includes(draft.ai.external.engine) || typeof draft.ai.external.endpoint !== 'string' || draft.ai.external.endpoint.length > 200 || typeof draft.ai.external.model !== 'string' || draft.ai.external.model.length > 200)) return undefined;
  if (draft.ai?.api && (!['openrouter','cloudflare','openai','google','anthropic','compatible'].includes(draft.ai.api.provider) || typeof draft.ai.api.model !== 'string' || draft.ai.api.model.length > 200 || typeof draft.ai.api.apiBase !== 'string' || draft.ai.api.apiBase.length > 500 || typeof draft.ai.api.accountId !== 'string' || draft.ai.api.accountId.length > 200)) return undefined;
  if (draft.version !== 1 || !['groups', 'interests', 'goal', 'ai', 'tips'].includes(draft.step) || (draft.groupId !== undefined && (typeof draft.groupId !== 'string' || draft.groupId.length > 64)) || (draft.level !== undefined && !['beginner','familiar','experienced'].includes(draft.level)) || !Array.isArray(draft.interests) || draft.interests.length > 100 ||
    !draft.goal || !['none', 'custom', 'five', 'ten-fifteen', 'twenty-thirty'].includes(draft.goal.choice) || typeof draft.goal.customMinutes !== 'string' || draft.goal.customMinutes.length > 8) return undefined;
  const valid = draft.interests.every(interest => interest && typeof interest === 'object' && (
    interest.kind === 'language' ? typeof interest.languageId === 'string' : interest.kind === 'direction' ? typeof interest.directionId === 'string' :
    interest.kind === 'course' ? typeof interest.courseId === 'string' : interest.kind === 'custom' && typeof interest.id === 'string' && interest.id.length > 0 && interest.id.length <= 100 &&
    typeof interest.title === 'string' && interest.title.trim().length > 0 && interest.title.length <= 150 && ['language', 'topic'].includes(interest.subjectKind)));
  if (!valid) return undefined;
  // The time-goal step was removed from onboarding. Keep its saved value, but resume that old draft at AI setup.
  return draft.step === 'goal' || draft.step === 'tips' ? { ...draft, step: 'ai' } : draft;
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

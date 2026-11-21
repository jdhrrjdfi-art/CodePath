import { variantFingerprint } from '../content/exercise-templates.mjs';
import registry from '../content/skills.json';
import { localizePreparedContent } from '../i18n/prepared-content';
import { validateGraph, availableRecommendations } from './skill-graph.mjs';
import type { LanguageLearning, LearningGoal, Skill, SkillEvidence } from '../domain/skills';
import type { Profile } from '../domain/types';
import { lessonCatalog, languages, getPythonLesson } from '../content/catalog';
import { programPreparedLessonIds } from './program-practice';

export const skills = localizePreparedContent(registry as Skill[]);
validateGraph(skills, lessonCatalog.map(lesson => lesson.id), languages.map(language => language.id));
export const languageSkills = (languageId: string) => skills.filter(skill => skill.languageId === languageId);
export const skillForLesson = (lessonId: string) => skills.find(skill => skill.lessonId === lessonId);
export const chosenLanguageIds = (profile: Profile) => (profile.learningPreferences?.interests ?? []).flatMap(interest => interest.kind === 'language' ? [interest.languageId] : []);
export const readySkills = (profile: Profile, languageId: string): Skill[] => availableRecommendations(skills, languageId, [...Object.keys(profile.completed), ...programPreparedLessonIds(profile, languageId)]);
export const skillReady = (profile: Profile, skill: Skill) => readySkills(profile, skill.languageId).some(item => item.id === skill.id);

export function saveLanguageLearning(profile: Profile, languageId: string, changes: Partial<LanguageLearning>): Profile {
  if (!chosenLanguageIds(profile).includes(languageId)) return profile;
  const previous = profile.languageLearning?.[languageId] ?? { version: 1 as const, path: { skillIds: [] } };
  if (changes.path && (!changes.path.skillIds.every(id => languageSkills(languageId).some(skill => skill.id === id)) ||
    (changes.path.currentSkillId && !readySkills(profile, languageId).some(skill => skill.id === changes.path!.currentSkillId)))) return profile;
  const goalKinds: LearningGoal['kind'][] = ['language', 'work', 'projects', 'skill', 'improve', 'custom', 'unsure'];
  if (changes.goal && (!goalKinds.includes(changes.goal.kind) || changes.goal.description.length > 500)) return profile;
  if (changes.activityGoals?.some(goal => !['day','week','month'].includes(goal.period) || !Number.isInteger(goal.target) || goal.target < 1 || goal.target > 100)) return profile;
  return { ...profile, languageLearning: { ...profile.languageLearning, [languageId]: { ...previous, ...changes, version: 1 } } };
}
export function skillEvidence(profile: Profile, skill: Skill): SkillEvidence[] {
  if (!skill.lessonId) return [];
  const lessonId = skill.lessonId;
  const lesson = getPythonLesson(lessonId);
  const evidence: SkillEvidence[] = [];
  if (profile.completed[lessonId]) evidence.push({ skillId: skill.id, lessonId, at: profile.completed[lessonId], kind: 'historical-completion', source: 'completed:' + lessonId });
  const theory = profile.lessonLearning?.[lessonId];
  if (theory?.understandingPassedAt) evidence.push({ skillId: skill.id, lessonId, at: theory.understandingPassedAt, kind: 'theory', source: 'lessonLearning:' + lessonId });
  profile.attempts.forEach((attempt, index) => {
    if (attempt.lessonId !== lessonId || !lesson || attempt.practiceVersion !== lesson.practiceVersion || !attempt.exerciseId) return;
    const variant = attempt.variantId ? profile.exerciseVariants?.items[attempt.variantId] : undefined;
    const registered = variant ? variant.lessonId === lessonId && variant.exercise.id === attempt.exerciseId : attempt.reinforcementOf ? lesson.reinforcements?.[attempt.reinforcementOf]?.id === attempt.exerciseId : lesson.exercises.some(exercise => exercise.id === attempt.exerciseId);
    if (!registered) return;
    const assisted = Boolean(attempt.assistance?.hintLevel || attempt.assistance?.solutionViewedAt || attempt.assistance?.relatedSolutionViewedAt);
    evidence.push({ skillId: skill.id, lessonId, exerciseId: attempt.exerciseId, at: attempt.at,
      helped: assisted, kind: !attempt.passed ? 'difficulty' : (attempt.reinforcementOf || variant) ? 'transfer' : assisted ? 'assisted' : 'independent', source: 'attempt:' + index });
  });
  return evidence;
}
export function evidenceTaskIdentity(profile: Profile, event: SkillEvidence) {
  const attempt = event.source.startsWith('attempt:') ? profile.attempts[Number(event.source.slice(8))] : undefined;
  const variant = attempt?.variantId ? profile.exerciseVariants?.items[attempt.variantId] : undefined;
  if (variant) {
    try { return 'variant:' + variantFingerprint(variant.spec); } catch { return 'unrecognized:' + variant.id; }
  }
  return event.lessonId + ':v' + (attempt?.practiceVersion ?? 'historical') + ':' + event.exerciseId;
}
export function skillReport(profile: Profile, skill: Skill) {
  const evidence = skillEvidence(profile, skill);
  const successful = evidence.filter(item => ['independent','assisted','transfer'].includes(item.kind));
  const distinct = (events: SkillEvidence[]) => new Set(events.map(item => evidenceTaskIdentity(profile, item))).size;
  const attempts = evidence.filter(item => item.source.startsWith('attempt:'));
  return { skill, evidence, independent: distinct(successful.filter(item => !item.helped)), assisted: distinct(successful.filter(item => item.helped)), transfer: distinct(successful.filter(item => item.kind === 'transfer')),
    passed: distinct(successful),
    difficulties: evidence.filter(item => item.kind === 'difficulty').length,
    review: attempts.at(-1)?.kind === 'difficulty', completed: Boolean(skill.lessonId && profile.completed[skill.lessonId]),
    theory: evidence.some(item => item.kind === 'theory') };
}
export function localRecommendations(profile: Profile, languageId: string) {
  return readySkills(profile, languageId).filter(skill => !profile.completed[skill.lessonId!]).map(skill => ({
    skillId: skill.id, lessonId: skill.lessonId!, reason: skill.prerequisites.length
      ? 'Подготовка по print() пройдена в уроке или программе. Можно попробовать эту тему; это не утверждение о полном владении навыком.'
      : 'Начни с команд и вывода: на них опираются следующие доступные темы.',
    evidenceIds: skill.prerequisites.flatMap(dependency => { const parent = skills.find(item => item.id === dependency.skillId); return parent?.lessonId ? ['completed:' + parent.lessonId] : []; }),
  }));
}
export function goalCount(profile: Profile, languageId: string, period: 'day' | 'week' | 'month', now = new Date()) {
  const start = new Date(now); start.setHours(0,0,0,0);
  if (period === 'week') start.setDate(start.getDate() - (start.getDay() + 6) % 7);
  if (period === 'month') start.setDate(1);
  const first = new Map<string, string>();
  languageSkills(languageId).flatMap(skill => skillEvidence(profile, skill)).filter(item => ['independent','assisted','transfer'].includes(item.kind)).forEach(item => {
    const key = evidenceTaskIdentity(profile, item);
    if (!first.has(key) || first.get(key)! > item.at) first.set(key, item.at);
  });
  return [...first.values()].filter(at => new Date(at) >= start && new Date(at) <= now).length;
}

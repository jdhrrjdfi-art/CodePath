import registry from '../content/skills.json';
import { getPythonLesson } from '../content/catalog';
import { getLessonFlow } from '../content/lesson-flows';
import { variantFingerprint } from '../content/exercise-templates.mjs';
import { programTemplateIds, preparedProgramSpec } from '../content/program-tasks.mjs';
import { canPractice } from './lesson-flow';
import type { Profile } from '../domain/types';
import type { ProgramReference } from '../domain/program';
import type { VariantSpec } from '../domain/variants';
import type { Skill } from '../domain/skills';

const skills = registry as Skill[];
export const sameProgramStep = (first: ProgramReference | undefined, second: ProgramReference) => Boolean(first && first.languageId === second.languageId && first.revisionId === second.revisionId && first.stepIndex === second.stepIndex);
export const programStepHref = (reference: ProgramReference) => '#/program/' + reference.languageId + '/' + reference.revisionId + '/' + reference.stepIndex;
export function programStepContext(profile: Profile, reference: ProgramReference) {
  const state = profile.languageLearning?.[reference.languageId]?.program;
  const revision = state?.revisions.find(item => item.id === reference.revisionId);
  const step = revision?.proposal.steps[reference.stepIndex];
  const skill = skills.find(item => item.id === step?.skillId && item.languageId === reference.languageId && item.availability === 'verified');
  const lesson = skill?.lessonId ? getPythonLesson(skill.lessonId) : undefined;
  if (!profile.learningPreferences?.interests.some(interest => interest.kind === 'language' && interest.languageId === reference.languageId) ||
    !Number.isInteger(reference.stepIndex) || reference.stepIndex < 0 || !revision || revision.languageId !== reference.languageId ||
    !state?.decisions.some(decision => decision.revisionId === revision.id && decision.action === 'accepted') || !step || !skill || !lesson) throw new Error('Этот шаг принятой программы недоступен. Выбери язык и принятую версию; прежняя работа сохранена.');
  return { revision, step, skill, lesson };
}
export const programVariants = (profile: Profile, reference: ProgramReference) => Object.values(profile.exerciseVariants?.items ?? {}).filter(item => sameProgramStep(item.program, reference));
export function programStepProgress(profile: Profile, reference: ProgramReference) {
  const { step, skill, lesson } = programStepContext(profile, reference);
  const entries = programVariants(profile, reference).filter(item => item.lessonId === lesson.id && item.spec.skillId === skill.id && programTemplateIds(skill.id, step).includes(item.spec.templateId));
  const passed = new Set(entries.filter(item => item.attempts.some(attempt => attempt.passed && attempt.contractVersion === 1)).map(item => variantFingerprint(item.spec)));
  const independent = new Set(entries.filter(item => item.attempts.some(attempt => attempt.passed && attempt.contractVersion === 1 && !attempt.help.hintLevel && !attempt.help.solutionViewedAt && !attempt.help.relatedSolutionViewedAt)).map(item => variantFingerprint(item.spec)));
  const activeId = profile.languageLearning?.[reference.languageId]?.program?.practiceByRevision?.[reference.revisionId]?.[String(reference.stepIndex)]?.activeVariantId;
  return { entries, active: entries.find(item => item.id === activeId), completed: Math.min(passed.size, step.practiceCount), solved: passed.size, independent: independent.size, total: step.practiceCount, done: passed.size >= step.practiceCount };
}
export function programPreparedLessonIds(profile: Profile, languageId: string): string[] {
  const prepared = new Set(Object.keys(profile.completed));
  const state = profile.languageLearning?.[languageId]?.program;
  const revisions = state?.revisions.filter(revision => state.decisions.some(decision => decision.revisionId === revision.id && decision.action === 'accepted')) ?? [];
  for (let round = 0; round < skills.length; round++) {
    const count = prepared.size;
    for (const revision of revisions) revision.proposal.steps.forEach((step, stepIndex) => {
      const skill = skills.find(item => item.id === step.skillId && item.languageId === languageId && item.availability === 'verified');
      if (!skill?.lessonId || skill.prerequisites.some(parent => !prepared.has(skills.find(item => item.id === parent.skillId)?.lessonId ?? ''))) return;
      try { if (programStepProgress(profile, { languageId, revisionId: revision.id, stepIndex }).done) prepared.add(skill.lessonId); } catch {}
    });
    if (prepared.size === count) break;
  }
  return [...prepared].filter(id => !profile.completed[id] && skills.some(skill => skill.languageId === languageId && skill.lessonId === id));
}
export function programStepReady(profile: Profile, reference: ProgramReference) {
  const { skill } = programStepContext(profile, reference);
  const prepared = new Set([...Object.keys(profile.completed), ...programPreparedLessonIds(profile, reference.languageId)]);
  return skill.prerequisites.every(parent => prepared.has(skills.find(item => item.id === parent.skillId)?.lessonId ?? ''));
}
export function validateProgramVariant(profile: Profile, reference: ProgramReference, spec: VariantSpec, lessonId: string) {
  const { step, skill, lesson } = programStepContext(profile, reference);
  const flow = getLessonFlow(lesson.id);
  if (lesson.id !== lessonId || spec.skillId !== skill.id || !programStepReady(profile, reference) ||
    (step.action === 'learn' && (!flow || !canPractice(profile, flow)))) throw new Error('Сначала пройди подготовку этого шага программы');
  if (!programTemplateIds(skill.id, step).includes(spec.templateId)) throw new Error('Эта форма не соответствует сложности принятого шага');
  if (programVariants(profile, reference).some(item => variantFingerprint(item.spec) === variantFingerprint(spec))) throw new Error('Такое задание уже есть в этой серии. Его повтор не добавляет выполненную практику.');
}
export function nextProgramSpec(profile: Profile, reference: ProgramReference, templateId?: string): VariantSpec {
  const { step, skill } = programStepContext(profile, reference);
  return preparedProgramSpec(skill.id, step, programVariants(profile, reference).map(item => variantFingerprint(item.spec)), templateId) as VariantSpec;
}
export function selectProgramVariant(profile: Profile, reference: ProgramReference, id: string): Profile {
  programStepContext(profile, reference);
  if (!sameProgramStep(profile.exerciseVariants?.items[id]?.program, reference)) throw new Error('Задание из другой серии');
  const language = profile.languageLearning![reference.languageId], state = language.program!;
  return { ...profile, languageLearning: { ...profile.languageLearning, [reference.languageId]: { ...language, program: { ...state,
    practiceByRevision: { ...state.practiceByRevision, [reference.revisionId]: { ...state.practiceByRevision?.[reference.revisionId], [String(reference.stepIndex)]: { activeVariantId: id } } },
  } } } };
}

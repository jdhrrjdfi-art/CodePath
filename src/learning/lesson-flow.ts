import type { LessonFlowDefinition, LessonLearningEvent, LessonLearningProgress } from '../domain/lesson-flow';
import type { Profile } from '../domain/types';

export function getLearningProgress(profile: Profile, flow: LessonFlowDefinition): LessonLearningProgress {
  const stored = profile.lessonLearning?.[flow.lessonId];
  if (stored?.contentVersion === flow.version) return stored;
  return { contentVersion: flow.version, completedStepIds: [], currentStepId: flow.steps[0].id, phase: 'theory' };
}

export function canPractice(profile: Profile, flow: LessonFlowDefinition) {
  return Boolean(profile.completed[flow.lessonId] || getLearningProgress(profile, flow).understandingPassedAt);
}

export function shouldShowPractice(profile: Profile, flow: LessonFlowDefinition, mode?: string, preparation = 'required') {
  const unlocked = preparation === 'optional' || canPractice(profile, flow);
  const started = Boolean(getLearningProgress(profile, flow).practiceOpenedAt) || (flow.editorKind === 'python' && Boolean(profile.lessonPractice?.[flow.lessonId]));
  return unlocked && mode !== 'theory' && (mode === 'practice' || Boolean(profile.completed[flow.lessonId]) || Boolean(getLearningProgress(profile, flow).editorGuide) || started);
}

export function applyLearningEvent(profile: Profile, flow: LessonFlowDefinition, event: LessonLearningEvent, at: string): Profile {
  const previous = getLearningProgress(profile, flow);
  let next = previous;
  if (event.type === 'read' || event.type === 'visit') {
    const index = flow.steps.findIndex((step) => step.id === event.stepId);
    if (index < 0 || !flow.steps.slice(0, index).every((step) => previous.completedStepIds.includes(step.id))) return profile;
    if (event.type === 'visit') next = { ...previous, currentStepId: event.stepId, phase: 'theory' };
    else {
      const completedStepIds = [...new Set([...previous.completedStepIds, event.stepId])];
      const following = flow.steps[index + 1];
      next = { ...previous, completedStepIds, currentStepId: following?.id ?? event.stepId, phase: following ? 'theory' : 'understanding' };
    }
  } else if (event.type === 'answer') {
    if (!flow.steps.every((step) => previous.completedStepIds.includes(step.id)) || !flow.question.options.some((option) => option.id === event.optionId)) return profile;
    next = {
      ...previous, phase: 'understanding', lastAnswer: event.optionId,
      understandingPassedAt: event.optionId === flow.question.correctOptionId ? previous.understandingPassedAt ?? at : previous.understandingPassedAt,
    };
  } else if (event.type === 'practice' && canPractice(profile, flow) && !previous.practiceOpenedAt) {
    next = { ...previous, practiceOpenedAt: at };
  } else if (event.type === 'guide' && canPractice(profile, flow)) {
    next = { ...previous, editorGuide: { status: event.status, at } };
  }
  if (next === previous) return profile;
  return { ...profile, lessonLearning: { ...profile.lessonLearning, [flow.lessonId]: next } };
}

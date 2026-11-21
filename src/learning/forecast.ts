import type { Profile } from '../domain/types';
import { getCourse, getLesson, getPythonLesson, languages } from '../content/catalog';
import { languageSkills, skillEvidence } from './skills';
import { supplementaryForGroup } from '../content/supplementary-courses';

export function learningForecast(profile: Profile, languageId: string, plannedDays: number, now = new Date(), groupId?: string) {
  const language = languages.find(item => item.id === languageId);
  const goal = profile.learningPreferences?.dailyGoal;
  const minutes = goal?.kind === 'custom' ? Math.max(1, Math.min(1440, goal.minutes)) : goal?.kind === 'preset' ? ({ five: 5, 'ten-fifteen': 12, 'twenty-thirty': 25 }[goal.id]) : null;
  const days = Math.max(1, Math.min(7, Math.round(plannedDays) || 3));
  const cutoff = now.getTime() - 28 * 86400000;
  const validTime = (at: string) => Number.isFinite(Date.parse(at)) && Date.parse(at) >= cutoff && Date.parse(at) <= now.getTime();
  const attempts = profile.attempts.filter(attempt => getCourse(attempt.courseId ?? getLesson(attempt.lessonId)?.courseId ?? '')?.languageIds.includes(languageId) && validTime(attempt.at)).map(attempt => ({ at: attempt.at, passed: attempt.passed, assisted: Boolean(attempt.assistance?.hintLevel || attempt.assistance?.solutionViewedAt || attempt.assistance?.relatedSolutionViewedAt) }));
  for (const program of Object.values(profile.dynamicLearning?.programs ?? {})) {
    if (program.request.subject.kind !== 'language' || program.request.subject.key !== languageId) continue;
    for (const progress of Object.values(program.progress)) {
      for (const attempt of progress.attempts) if (validTime(attempt.at)) attempts.push({ at: attempt.at, passed: attempt.check.passed, assisted: attempt.assisted });
      for (const activity of Object.values(progress.activities?.entries ?? {})) for (const attempt of activity.attempts) if (attempt.check && validTime(attempt.at)) attempts.push({ at: attempt.at, passed: attempt.check.passed, assisted: attempt.assisted });
    }
  }
  const activeDays = new Set(attempts.map(attempt => new Date(attempt.at).toLocaleDateString('en-CA'))).size;
  const failures = attempts.filter(attempt => !attempt.passed).length;
  const assisted = attempts.filter(attempt => attempt.assisted).length;
  const supplements = supplementaryForGroup(groupId && language?.industries?.includes(groupId) ? groupId : undefined);
  const availableSupplements = supplements.filter(item => item.available);
  const completed = new Set(languageSkills(languageId).filter(skill => {
    const lesson = skill.lessonId ? getPythonLesson(skill.lessonId) : undefined;
    const evidence = skillEvidence(profile, skill);
    return lesson && lesson.exercises.length > 0 && lesson.exercises.every(exercise => evidence.some(event => event.kind === 'independent' && event.exerciseId === exercise.id));
  }).map(skill => skill.id));
  const topics = languageSkills(languageId).filter(skill => skill.availability === 'verified' && !completed.has(skill.id));
  const load = 1 + (attempts.length ? failures / attempts.length + assisted / attempts.length * .5 : .5);
  const cadence = activeDays >= 3 ? Math.min(days, Math.max(1, activeDays / 4)) : days;
  const share = availableSupplements.length ? .75 : 1;
  const periods = [1, 7, 30].map(period => {
    const sessions = period === 1 ? 1 : Math.max(1, Math.round(cadence * period / 7));
    const budget = minutes === null ? null : Math.round(minutes * sessions * share);
    const exercises = budget === null ? null : Math.max(0, Math.floor(budget / (20 * load)));
    const topicCount = exercises === null ? 0 : Math.min(topics.length, Math.max(1, Math.ceil(exercises / 3)));
    return { period, sessions, budget, exercises, topics: topics.slice(0, topicCount).map(skill => skill.title) };
  });
  return { minutes, days, activeDays, failures, assisted, attempts: attempts.length, initial: attempts.length < 5, periods, supplements: supplements.map(item => ({ title: item.title, available: item.available })), availableSupplements: availableSupplements.length };
}

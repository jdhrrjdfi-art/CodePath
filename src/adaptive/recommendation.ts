import { readySkills } from '../learning/skills';
import { getCourse, getCourseLessons } from '../content/catalog';
import { courseProgress } from '../learning/course-progress';
import type { LearningLesson } from '../domain/learning';
import type { Profile } from '../domain/types';

export function recommendLesson(profile: Profile, courseId: string, courseLessons: readonly LearningLesson[] = getCourseLessons(courseId)) {
  const { lessons, attempts } = courseProgress(profile, courseId, courseLessons);
  const course = getCourse(courseId);
  if (course?.directionId === 'programming-languages' && course.languageIds.length === 1) {
    const languageId = course.languageIds[0];
    const selectedId = profile.languageLearning?.[languageId]?.path.currentSkillId;
    const ready = readySkills(profile, languageId);
    const available = lessons.filter(lesson => ready.some(skill => skill.lessonId === lesson.id));
    const selectedLessonId = ready.find(skill => skill.id === selectedId)?.lessonId;
    const selected = available.find(lesson => lesson.id === selectedLessonId);
    // Continue an unfinished choice before falling back to review of completed material.
    return (selected && !profile.completed[selected.id] ? selected : undefined)
      ?? available.find(lesson => !profile.completed[lesson.id]) ?? selected ?? available[0];
  }
  const recentFailures = attempts.slice(-12).filter((attempt) => !attempt.passed);
  const struggling = lessons.find((lesson) => !profile.completed[lesson.id] && recentFailures.filter((attempt) => attempt.lessonId === lesson.id).length >= 2);
  return struggling ?? lessons.find((lesson) => !profile.completed[lesson.id]) ?? lessons[0];
}
export function reviewLessons(profile: Profile, courseId: string, now = new Date(), courseLessons: readonly LearningLesson[] = getCourseLessons(courseId)) {
  const { lessons, attempts } = courseProgress(profile, courseId, courseLessons);
  return lessons.filter((lesson) => {
    const completedAt = profile.completed[lesson.id];
    const lastAttempt = attempts.filter((attempt) => attempt.lessonId === lesson.id).at(-1);
    return (lastAttempt && !lastAttempt.passed) || (completedAt && now.getTime() - new Date(completedAt).getTime() >= 3 * 86400000);
  });
}
export function localDate(date: Date) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}
export function activeDays(profile: Profile, courseId: string) {
  return new Set(courseProgress(profile, courseId).attempts.map((attempt) => localDate(new Date(attempt.at))));
}

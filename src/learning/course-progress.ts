import { getCourseLessons } from '../content/catalog';
import type { LearningLesson } from '../domain/learning';
import type { Profile } from '../domain/types';

export function courseProgress(profile: Profile, courseId: string, courseLessons: readonly LearningLesson[] = getCourseLessons(courseId)) {
  const lessons = courseLessons.filter((lesson) => lesson.courseId === courseId);
  const ids = new Set(lessons.map((lesson) => lesson.id));
  const attempts = profile.attempts.filter((attempt) => ids.has(attempt.lessonId) && (attempt.courseId === undefined || attempt.courseId === courseId));
  const completed = lessons.filter((lesson) => !!profile.completed[lesson.id]);
  return { lessons, attempts, completed, percent: lessons.length ? Math.round(completed.length / lessons.length * 100) : 0 };
}

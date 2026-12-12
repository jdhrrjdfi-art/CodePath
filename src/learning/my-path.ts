import type { LearningInterest } from '../domain/preferences';
import type { Course } from '../domain/learning';
import type { Profile } from '../domain/types';
import { courses, getCourse, getCourseLessons } from '../content/catalog';
import { getInterestCourses } from '../content/interests';
import { recommendLesson } from '../adaptive/recommendation';
import { interestKey } from './preferences';

function uniqueInterests(interests: readonly LearningInterest[]) {
  return [...new Map(interests.map(interest => [interestKey(interest), interest])).values()];
}

function hasLessons(course: Course) {
  return course.status === 'available' && getCourseLessons(course.id).length > 0;
}

export function lastActiveCourseLesson(profile: Profile, course: Course) {
  const lessons=getCourseLessons(course.id);
  const started=lessons.filter(lesson=>!profile.completed[lesson.id]).map(lesson=>{
    const attempts=profile.attempts.filter(attempt=>attempt.lessonId===lesson.id).map(attempt=>Date.parse(attempt.at)).filter(Number.isFinite);
    const progress=profile.lessonLearning?.[lesson.id];
    const dates=[...attempts,Date.parse(progress?.practiceOpenedAt??''),Date.parse(progress?.understandingPassedAt??'')].filter(Number.isFinite);
    return {lesson,at:dates.length?Math.max(...dates):0};
  }).filter(item=>item.at>0).sort((a,b)=>b.at-a.at);
  return started[0]?.lesson??recommendLesson(profile,course.id,lessons)??lessons.find(lesson=>!profile.completed[lesson.id]);
}

export function myPathModel(profile: Profile) {
  const interests = uniqueInterests(profile.learningPreferences?.interests ?? []);
  const selectedCourseIds = new Set(interests.flatMap(interest => getInterestCourses(interest).map(course => course.id)));
  const available = courses.filter(hasLessons);
  const savedCourse = getCourse(profile.selectedCourseId ?? '');
  const activeCourse = savedCourse && hasLessons(savedCourse) && selectedCourseIds.has(savedCourse.id)
    ? savedCourse
    : available.find(course => selectedCourseIds.has(course.id) && course.languageIds.includes(profile.settings.forecastLanguage ?? ''))
      ?? available.find(course => selectedCourseIds.has(course.id));
  const plannedCourseIds = new Set(interests.flatMap(interest => getInterestCourses(interest).filter(course => course.status === 'planned').map(course => course.id)));
  if (savedCourse?.status === 'planned' && selectedCourseIds.has(savedCourse.id)) plannedCourseIds.add(savedCourse.id);
  const planned = courses.filter(course => plannedCourseIds.has(course.id));
  // Do not turn a selected interest without a published course into a fake
  // preparation card. Such interests remain visible in the selected list.
  const preparation: LearningInterest[] = [];
  const selectedAvailableCourseIds = new Set(interests.flatMap(interest =>
    getInterestCourses(interest).filter(hasLessons).map(course => course.id),
  ));
  return {
    interests,
    activeCourse,
    alternatives: available.filter(course => selectedAvailableCourseIds.has(course.id) && course.id !== activeCourse?.id),
    planned,
    preparation,
    activeCourseIsSelected: activeCourse ? selectedCourseIds.has(activeCourse.id) : false,
  };
}

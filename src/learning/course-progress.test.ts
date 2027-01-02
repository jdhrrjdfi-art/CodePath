import { describe, expect, it } from 'vitest';
import { courseProgress } from './course-progress';
import { recommendLesson, reviewLessons } from '../adaptive/recommendation';
import { createProfile } from '../storage/database';
import { getCourseLessons } from '../content/catalog';
import { WEB_COURSE_ID } from '../content/course-ids';
import type { LearningLesson } from '../domain/learning';

const webLessons = getCourseLessons(WEB_COURSE_ID);
const independentLessons: LearningLesson[] = [
  { ...webLessons[0], id: 'other-first', courseId: 'another-course', moduleId: 'another-module' },
  { ...webLessons[1], id: 'other-second', courseId: 'another-course', moduleId: 'another-module' },
];
const allLessons = [...webLessons, ...independentLessons];

describe('course ownership and recommendations', () => {
  it('keeps completion and attempt history independent for each course', () => {
    const profile = createProfile();
    profile.completed = { 'hello-web': '2026-10-18T09:00:00Z', 'other-first': '2026-10-18T09:00:00Z', 'unknown-old': '2026-10-18T09:00:00Z' };
    profile.attempts = [
      { lessonId: 'hello-web', at: '2026-10-18T09:00:00Z', passed: true, failedTests: [] },
      { lessonId: 'other-first', courseId: 'another-course', at: '2026-10-18T09:00:00Z', passed: true, failedTests: [] },
      { lessonId: 'hello-web', courseId: 'another-course', at: '2026-10-18T09:00:00Z', passed: false, failedTests: ['heading'] },
    ];
    const web = courseProgress(profile, WEB_COURSE_ID, allLessons);
    const other = courseProgress(profile, 'another-course', allLessons);
    expect(web.completed.map((lesson) => lesson.id)).toEqual(['hello-web']);
    expect(web.attempts).toHaveLength(1);
    expect(web.percent).toBe(17);
    expect(other.completed.map((lesson) => lesson.id)).toEqual(['other-first']);
    expect(other.attempts).toHaveLength(1);
    expect(other.percent).toBe(50);
    expect(profile.completed['unknown-old']).toBeDefined();
  });
  it('foreign attempts cannot displace a course recommendation window', () => {
    const profile = createProfile();
    profile.attempts = [
      ...[1, 2].map(() => ({ lessonId: 'say-hello', passed: false, failedTests: ['empty'], at: '2026-10-18T09:00:00Z' })),
      ...Array.from({ length: 15 }, () => ({ lessonId: 'other-first', courseId: 'another-course', passed: false, failedTests: ['heading'], at: '2026-10-18T10:00:00Z' })),
    ];
    expect(recommendLesson(profile, WEB_COURSE_ID, allLessons)?.id).toBe('say-hello');
    expect(recommendLesson(profile, 'another-course', allLessons)?.id).toBe('other-first');
    expect(reviewLessons(profile, WEB_COURSE_ID, new Date('2026-10-18T12:00:00Z'), allLessons).map((lesson) => lesson.id)).toEqual(['say-hello']);
  });
  it('planned and unknown courses have no invented progress or recommendations', () => {
    const profile = createProfile();
    profile.completed['hello-web'] = '2026-10-10T09:00:00Z';
    for (const id of ['cs-foundations', 'missing']) {
      expect(courseProgress(profile, id)).toMatchObject({ completed: [], attempts: [], percent: 0 });
      expect(recommendLesson(profile, id)).toBeUndefined();
      expect(reviewLessons(profile, id)).toEqual([]);
    }
  });
  it('shows zero width for a real course before any lesson is completed',()=>{
    const profile=createProfile();
    const web=courseProgress(profile,WEB_COURSE_ID);
    expect(web.lessons.length).toBeGreaterThan(0);
    expect(web.completed).toEqual([]);
    expect(web.percent).toBe(0);
  });
});

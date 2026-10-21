import { describe, expect, it } from 'vitest';
import { WEB_COURSE_ID } from '../content/course-ids';
import { createProfile } from '../storage/database';
import { activeDays, recommendLesson, reviewLessons } from './recommendation';

describe('local adaptive learning', () => {
  it('starts at the first lesson and moves past completed lessons', () => {
    const profile = createProfile();
    expect(recommendLesson(profile, WEB_COURSE_ID)?.id).toBe('hello-web');
    profile.completed['hello-web'] = '2026-10-10T09:00:00Z';
    expect(recommendLesson(profile, WEB_COURSE_ID)?.id).toBe('make-space');
  });
  it('prioritizes an unfinished lesson with repeated recent failures', () => {
    const profile = createProfile();
    profile.attempts = [1, 2].map(() => ({ lessonId: 'say-hello', passed: false, failedTests: ['empty'], at: '2026-10-18T09:00:00Z' }));
    expect(recommendLesson(profile, WEB_COURSE_ID)?.id).toBe('say-hello');
  });
  it('recommends repetition after three days or a failed latest attempt', () => {
    const profile = createProfile();
    profile.completed['hello-web'] = '2026-10-14T09:00:00Z';
    profile.completed['make-space'] = '2026-10-17T09:00:00Z';
    profile.attempts.push({ lessonId: 'say-hello', passed: false, failedTests: ['empty'], at: '2026-10-18T09:00:00Z' });
    expect(reviewLessons(profile, WEB_COURSE_ID, new Date('2026-10-18T12:00:00Z')).map((lesson) => lesson.id)).toEqual(['hello-web', 'say-hello']);
  });
  it('counts practice dates instead of attempts', () => {
    const profile = createProfile();
    profile.attempts = [1, 2].map(() => ({ lessonId: 'hello-web', passed: true, failedTests: [], at: '2026-10-18T09:00:00Z' }));
    expect(activeDays(profile, WEB_COURSE_ID).size).toBe(1);
  });
});

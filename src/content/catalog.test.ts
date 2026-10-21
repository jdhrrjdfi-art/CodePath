import { describe, expect, it } from 'vitest';
import { courseHref, courses, directions, getCourseLessons, getCourseModules, getLesson, getSelectedCourse, languages, lessonCatalog, modules } from './catalog';
import { WEB_COURSE_ID } from './course-ids';
import { executors } from '../runtime/executors';
import { taskTypes } from '../domain/learning';

const legacyIds = ['hello-web', 'make-space', 'first-interaction', 'say-hello', 'safe-notes', 'little-project'];

describe('learning catalog', () => {
  it('keeps the two main directions and a distinct web practice category', () => {
    expect(directions.filter((direction) => direction.kind !== 'practice').map((direction) => direction.id)).toEqual(['computer-science', 'programming-languages']);
    expect(courses.find((course) => course.id === WEB_COURSE_ID)?.directionId).toBe('web-practice');
    expect(courses.find((course) => course.id === 'cs-foundations')?.languageIds).toEqual([]);
    expect(courses.find((course) => course.id === 'python-basics')?.languageIds).toEqual(['python']);
  });
  it('preserves all six legacy lesson IDs and their order across three modules', () => {
    expect(getCourseLessons(WEB_COURSE_ID).map((lesson) => lesson.id)).toEqual(legacyIds);
    expect(getCourseModules(WEB_COURSE_ID)).toHaveLength(3);
    for (const id of legacyIds) expect(getLesson(id)?.courseId).toBe(WEB_COURSE_ID);
    expect(courseHref(WEB_COURSE_ID)).toBe('#/learn/courses/web-workshop');
  });
  it('offers the real Python pilot but no invented informatics lessons', () => {
    for (const id of ['cs-foundations']) {
      expect(courses.find((course) => course.id === id)?.status).toBe('planned');
      expect(getCourseLessons(id)).toEqual([]);
      expect(getCourseModules(id)).toEqual([]);
    }
    expect(executors.find((executor) => executor.id === 'pyodide')?.status).toBe('available');
    expect(getCourseLessons('python-basics').map((lesson) => lesson.id)).toEqual(['python-first-program', 'python-variables', 'python-arithmetic']);
  });
  it('never substitutes an unselected, missing or planned course with web practice', () => {
    for (const id of [undefined, null, 'missing']) expect(getSelectedCourse(id)).toBeUndefined();
    for (const id of ['python-basics', 'cs-foundations', WEB_COURSE_ID]) expect(getSelectedCourse(id)?.id).toBe(id);
    expect(getCourseLessons('missing')).toEqual([]);
    expect(getLesson('missing')).toBeUndefined();
  });
  it('has unique IDs and valid direction, language, module, lesson and executor references', () => {
    for (const registry of [directions, courses, modules, lessonCatalog, languages, executors]) {
      const ids = registry.map((entry) => entry.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
    for (const course of courses) {
      expect(directions.some((direction) => direction.id === course.directionId)).toBe(true);
      for (const languageId of course.languageIds) expect(languages.some((language) => language.id === languageId)).toBe(true);
      expect(getCourseModules(course.id).map((module) => module.id)).toEqual(course.moduleIds);
      if (course.status === 'available') expect(getCourseLessons(course.id).length).toBeGreaterThan(0);
    }
    for (const lesson of lessonCatalog) {
      const owners = modules.filter((module) => module.lessonIds.includes(lesson.id));
      expect(owners).toHaveLength(1);
      expect(owners[0].id).toBe(lesson.moduleId);
      expect(owners[0].courseId).toBe(lesson.courseId);
      expect(taskTypes[lesson.taskType]).toBeDefined();
      expect(executors.find((executor) => executor.id === lesson.executorId)?.status).toBe('available');
    }
    expect(modules.filter((module) => module.courseId === WEB_COURSE_ID).flatMap((module) => module.lessonIds)).toEqual(legacyIds);
    expect(modules.flatMap((module) => module.lessonIds)).toHaveLength(9);
  });
});

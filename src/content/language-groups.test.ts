import { describe, expect, it } from 'vitest';
import { languages, getCourseLessons } from './catalog';
import { groupLanguages, groupProgramHref, groupProgramSeed, languageGroups } from './language-groups';

describe('grouped language catalog and explicit course matching', () => {
  it('uses the existing catalog with multi-group membership and covers every programming language', () => {
    const members = languageGroups.flatMap(group => groupLanguages(group.id));
    expect([...new Set(members.map(item => item.language.id))].sort()).toEqual(languages.filter(language => language.kind === 'programming').map(language => language.id).sort());
    expect(groupLanguages('ai').some(item => item.language.id === 'python')).toBe(true);
    expect(groupLanguages('web').some(item => item.language.id === 'python')).toBe(true);
    expect(groupLanguages('games').some(item => item.language.id === 'python')).toBe(false);
    expect(groupLanguages('missing')).toEqual([]);
  });
  it('only recommends actual matching prepared lessons, never a web course for C++ or JavaScript graphics', () => {
    for (const group of languageGroups) for (const item of groupLanguages(group.id)) for (const course of item.courses) {
      expect(course.status).toBe('available');
      expect(course.languageIds).toContain(item.language.id);
      expect(getCourseLessons(course.id).length).toBeGreaterThan(0);
    }
    expect(groupLanguages('web').find(item => item.language.id === 'javascript')!.courses.map(course => course.id)).toEqual(['web-workshop']);
    expect(groupLanguages('ai').find(item => item.language.id === 'python')!.courses).toHaveLength(1);
    expect(groupLanguages('games').find(item => item.language.id === 'cpp')!.courses).toEqual([]);
    expect(groupLanguages('graphics').find(item => item.language.id === 'javascript')!.courses).toEqual([]);
  });
  it('prefills only a validated group-language choice without accepting arbitrary route text', () => {
    expect(groupProgramHref('python', 'ai')).toBe('#/studio?language=python&group=ai');
    expect(groupProgramSeed('python', 'ai')).toMatchObject({ languageId: 'python', groupId: 'ai' });
    expect(groupProgramSeed('python', 'ai')!.goal).not.toBe(groupProgramSeed('python', 'web')!.goal);
    expect(groupProgramSeed('cpp', 'games')!.goal).not.toContain('Python');
    expect(groupProgramSeed('python', 'games')).toBeUndefined();
    expect(groupProgramSeed('__proto__', 'web')).toBeUndefined();
    expect(groupProgramHref('javascript', 'unknown')).toBeUndefined();
  });
});

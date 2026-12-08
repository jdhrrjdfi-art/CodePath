import { describe, expect, it } from 'vitest';
import { chosenInterests, groupSupplements, supplementaryForGroup } from './supplementary-courses';
import { languageGroups } from './language-groups';

describe('automatic supplements without changing learner interests', () => {
  it('offers the shared foundation to everyone, with web practice only inside web', () => {
    expect(supplementaryForGroup().map(course => course.title)).toEqual(['Основы информатики', 'Математика для ИИ и данных']);
    for (const group of languageGroups) {
      const supplements = supplementaryForGroup(group.id);
      expect(supplements).toHaveLength(2);
      expect(supplements[0].title).toBe('Основы информатики');
      expect(supplements[1].id).toBe(group.id);
      expect(supplements.some(course => course.available)).toBe(group.id === 'web');
      expect(supplements.some(course => course.course?.id === 'web-workshop')).toBe(group.id === 'web');
    }
    expect(groupSupplements.map(course => course.id).sort()).toEqual(languageGroups.map(group => group.id).sort());
    expect(supplementaryForGroup('unknown')).toHaveLength(2);
  });
  it('keeps selected subjects and supplementary courses equal without changing stored interests', () => {
    const stored = [
      { kind: 'language' as const, languageId: 'python' },
      { kind: 'course' as const, courseId: 'web-workshop' },
      { kind: 'direction' as const, directionId: 'computer-science' },
      { kind: 'custom' as const, id: 'cs', subjectKind: 'topic' as const, title: 'Своя информатика' },
    ];
    expect(chosenInterests(stored)).toEqual(stored);
    expect(chosenInterests(stored)).not.toBe(stored);
    expect(stored).toHaveLength(4);
  });
  it('removes duplicate interests when deriving screen state without mutating storage', () => {
    const stored=[{kind:'language' as const,languageId:'julia'},{kind:'language' as const,languageId:'julia'},{kind:'course' as const,courseId:'web-workshop'}];
    expect(chosenInterests(stored)).toEqual([stored[0],stored[2]]);
    expect(stored).toHaveLength(3);
  });
});

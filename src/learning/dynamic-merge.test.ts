import { expect, it } from 'vitest';
import { mergeDynamicLearning } from './dynamic';
import type { DynamicLearning } from '../domain/dynamic';

it('keeps distinct successful attempts when a stale cloud revision arrives', () => {
  const base: DynamicLearning = { version: 1, materials: {}, programs: { course: {
    id: 'course', createdAt: '2026-11-29T10:00:00Z', providerKind: 'prepared',
    request: { subject: { kind: 'language', key: 'python', title: 'Python' }, goal: 'Python', level: 'beginner', style: 'examples', locale: 'ru' },
    proposal: { title: 'Course', summary: 'Summary', modules: [], nodes: [] }, materials: {},
    progress: { lesson: { hintLevel: 0, attempts: [], activities: { version: 1, currentId: 'fourth', entries: {
      first: { hintLevel: 0, attempts: [{ id: 'a1', at: '2026-11-29T10:01:00Z', passed: true, assisted: false, answers: [0] }] },
    } } } },
  } } };
  const local = structuredClone(base);
  local.programs.course.progress.lesson.activities!.entries.second = { hintLevel: 0, attempts: [{ id: 'a2', at: '2026-11-29T10:02:00Z', passed: true, assisted: false, answers: [1] }] };
  local.programs.course.progress.lesson.activities!.entries.third = { hintLevel: 0, attempts: [{ id: 'a3', at: '2026-11-29T10:03:00Z', passed: true, assisted: false, answers: [0, 1] }] };
  const merged = mergeDynamicLearning(local, base)!;
  const entries = merged.programs.course.progress.lesson.activities!.entries;
  expect(Object.values(entries).filter(entry => entry.attempts.some(attempt => attempt.passed))).toHaveLength(3);
  expect(entries.first.attempts).toHaveLength(1);
  expect(mergeDynamicLearning(merged, base)!.programs.course.progress.lesson.activities!.entries.first.attempts).toHaveLength(1);
});

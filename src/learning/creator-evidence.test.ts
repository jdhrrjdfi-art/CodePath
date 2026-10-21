import { describe, expect, it } from 'vitest';
import { createProfile } from '../storage/database';
import { getPythonLesson } from '../content/catalog';
import { preparedSpecs } from '../content/exercise-templates.mjs';
import { createVariant, checkVariant } from './variants';
import { assessExercise } from './exercise-feedback';
import { programFacts } from './programs';
import { goalCount, skillForLesson, skillReport } from './skills';
import type { VariantSpec } from '../domain/variants';
import type { Profile } from '../domain/types';

const at = '2026-10-20T10:00:00Z', lesson = getPythonLesson('python-first-program')!;
function passed(profile: Profile, spec: VariantSpec, id: string) {
  let next = createVariant(profile, lesson, lesson.exercises[0].id, spec, 'prepared', 'alternate', id, at);
  const item = next.exerciseVariants!.items[id], two = item.exercise.rule.kind === 'two-lines';
  const assessment = assessExercise(item.exercise, { lessonId: lesson.id, exerciseId: item.exercise.id, practiceVersion: 2, code: item.exercise.example, goal: item.exercise.prompt,
    expected: { kind: item.exercise.rule.kind, printCalls: two ? 2 : 1 }, execution: { status: 'success', stdout: two ? 'Моя мысль\nМой план\n' : spec.parameters.text + '\n', stderr: '', durationMs: 1 }, printCalls: two ? 2 : 1, help: { hintLevel: 0 } });
  return checkVariant(next, id, lesson, assessment, at);
}
describe('new creator evidence remains factual and never rewards duplicate task UUIDs', () => {
  it('counts real variant successes and assistance separately instead of reporting zero independent work', () => {
    const start = { ...createProfile(), completed: { [lesson.id]: 'historical' } };
    const specs = preparedSpecs('python.print') as VariantSpec[];
    let profile = passed(start, specs[0], 'evidence-0001');
    expect(skillReport(profile, skillForLesson(lesson.id)!).independent).toBe(1);
    profile = passed(profile, specs[0], 'evidence-0002');
    expect(profile.attempts).toHaveLength(2);
    expect(skillReport(profile, skillForLesson(lesson.id)!).independent).toBe(1);
    expect(goalCount(profile, 'python', 'day', new Date('2026-10-20T15:00:00Z'))).toBe(1);
    expect(programFacts(profile, 'python')[0]).toMatchObject({ independent: 1, transfer: 0 });
  });
  it('requires three distinct current checks and another form before reporting transfer for the program', () => {
    const specs = preparedSpecs('python.print') as VariantSpec[];
    let profile = { ...createProfile(), completed: { [lesson.id]: 'historical' } };
    profile = passed(profile, specs[0], 'evidence-0001');
    profile = passed(profile, specs[2], 'evidence-0002');
    expect(programFacts(profile, 'python')[0]).toMatchObject({ independent: 2, transfer: 0 });
    profile = passed(profile, specs[1], 'evidence-0003');
    expect(programFacts(profile, 'python')[0]).toMatchObject({ independent: 3, transfer: 1 });
    expect(goalCount(profile, 'python', 'day', new Date('2026-10-20T15:00:00Z'))).toBe(3);
    expect(profile.completed[lesson.id]).toBe('historical');
  });
});

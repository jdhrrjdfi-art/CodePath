import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { getPythonLesson } from '../content/catalog';
import { preparedSpecs } from '../content/exercise-templates.mjs';
import type { Profile } from '../domain/types';
import type { VariantSpec } from '../domain/variants';
import { exerciseUnlocked, recordExerciseCheck } from '../learning/practice-progress';
import { assessExercise } from '../learning/exercise-feedback';
import { checkVariant, createVariant } from '../learning/variants';

beforeEach(() => { vi.resetModules(); vi.stubGlobal('indexedDB', new IDBFactory()); });
afterEach(() => vi.unstubAllGlobals());

const at = '2026-12-18T12:00:00Z';
const lesson = getPythonLesson('python-first-program')!;
const spec = preparedSpecs('python.print')[0] as VariantSpec;
const baseOf = (p: Profile) => ({ dynamicLearning: p.dynamicLearning, exerciseVariants: p.exerciseVariants, lessonPractice: p.lessonPractice });

function solved(p: Profile, id: string) {
  const withVariant = createVariant(p, lesson, lesson.exercises[0].id, spec, 'prepared', 'alternate', id, at);
  const variant = withVariant.exerciseVariants!.items[id];
  const result = assessExercise(variant.exercise, {
    lessonId: lesson.id, exerciseId: variant.exercise.id, practiceVersion: lesson.practiceVersion,
    code: variant.exercise.example, goal: variant.exercise.prompt, expected: { kind: variant.exercise.rule.kind, printCalls: 1 },
    execution: { status: 'success', stdout: spec.parameters.text + '\n', stderr: '', durationMs: 1 }, printCalls: 1, help: variant.help,
  });
  return checkVariant(withVariant, id, lesson, result, at);
}

async function openTabs(completed = true) {
  const a = await import('./database');
  const blank = a.createProfile();
  const seed = completed ? { ...blank, completed: { [lesson.id]: at } } : blank;
  await a.saveProfile(seed);
  vi.resetModules();
  const b = await import('./database');
  return { a, b, seed, stale: (await b.loadProfile())! };
}

it('keeps the real checked variant and its private code when a stale tab changes only settings', async () => {
  const { a, b, seed, stale } = await openTabs();
  const completed = solved(seed, 'variant-0001');
  await a.saveLearningProfile(completed, undefined, baseOf(seed));
  const saved = await b.saveLearningProfile({ ...stale, settings: { ...stale.settings, fontSize: 19 } }, undefined, baseOf(stale));
  expect(saved.settings.fontSize).toBe(19);
  expect(saved.exerciseVariants).toEqual(completed.exerciseVariants);
  expect(saved.exerciseVariants!.items['variant-0001'].attempts[0].code).toBeTruthy();
  expect(saved.attempts).toHaveLength(1);
  expect(await a.loadProfile()).toEqual(saved);
});

it('rejects competing variant snapshots atomically; an identical replay remains safe', async () => {
  const { a, b, seed, stale } = await openTabs();
  const accepted = solved(seed, 'variant-0001');
  await a.saveLearningProfile(accepted, undefined, baseOf(seed));
  await expect(b.saveLearningProfile(solved(stale, 'variant-0002'), undefined, baseOf(stale)))
    .rejects.toBeInstanceOf(b.LearningHistoryConflict);
  expect(await a.loadProfile()).toEqual(accepted);
  const replay = await b.saveLearningProfile(structuredClone(accepted), undefined, baseOf(stale));
  expect(replay.exerciseVariants).toEqual(accepted.exerciseVariants);
  expect(replay.attempts).toHaveLength(1);
});

it('keeps the next ordinary exercise unlocked after a stale tab saves a setting', async () => {
  const { a, b, seed, stale } = await openTabs(false);
  const [first, next] = lesson.exercises;
  if (first.rule.kind !== 'fixed') throw new Error('Expected the fixed-output introductory exercise');
  const result = assessExercise(first, {
    lessonId: lesson.id, exerciseId: first.id, practiceVersion: lesson.practiceVersion, code: first.example,
    goal: first.prompt, expected: { kind: first.rule.kind, printCalls: 1 },
    execution: { status: 'success', stdout: first.rule.expected + '\n', stderr: '', durationMs: 1 },
    printCalls: 1, help: { hintLevel: 0 },
  });
  const passed = recordExerciseCheck(seed, lesson, result, at);
  expect(exerciseUnlocked(seed, lesson, next.id)).toBe(false);
  expect(exerciseUnlocked(passed, lesson, next.id)).toBe(true);
  await a.saveLearningProfile(passed, undefined, baseOf(seed));
  await b.saveLearningProfile({ ...stale, settings: { ...stale.settings, fontSize: 19 } }, undefined, baseOf(stale));
  const saved = (await a.loadProfile())!;
  expect(saved.attempts).toHaveLength(1);
  expect(saved.settings.fontSize).toBe(19);
  expect(exerciseUnlocked(saved, lesson, next.id)).toBe(true);
  expect(saved.lessonPractice).toEqual(passed.lessonPractice);
});

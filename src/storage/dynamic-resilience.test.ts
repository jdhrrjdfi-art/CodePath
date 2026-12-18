import 'fake-indexeddb/auto';
import { beforeEach, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { applyDynamic, mergeDynamicLearning } from '../learning/dynamic';
import { preparedCourseId, preparedProgramId } from '../content/prepared/catalog';
import type { Curriculum, FormulaCheck, LearningRequest } from '../domain/dynamic';
import type { Profile } from '../domain/types';
import { curriculum, learningRequest } from '../../tests/dynamic-fixtures.mjs';
import { isRestorableProfile } from './profile-format';

const at = '2026-12-17T18:00:00.000Z';

beforeEach(() => {
  vi.resetModules();
  globalThis.indexedDB = new IDBFactory();
});

function proposal(profile: Profile, id: string) {
  return applyDynamic(profile, {
    kind: 'propose',
    program: { id, createdAt: at, providerKind: 'local', request: learningRequest as LearningRequest, proposal: curriculum as Curriculum, materials: {}, progress: {} }
  }, at, id);
}

it('refuses a merged history above the structural cap instead of giving the UI an unrestorable result', async () => {
  const { createProfile } = await import('./database');
  const left = Array.from({ length: 16 }, (_, i) => 'left-' + i).reduce(proposal, createProfile());
  const right = Array.from({ length: 16 }, (_, i) => 'right-' + i).reduce(proposal, createProfile());
  expect(isRestorableProfile(left)).toBe(true);
  expect(isRestorableProfile(right)).toBe(true);
  expect(() => mergeDynamicLearning(left.dynamicLearning, right.dynamicLearning)).toThrow(/лимит/i);
  expect(Object.keys(left.dynamicLearning!.programs)).toHaveLength(16);
  expect(Object.keys(right.dynamicLearning!.programs)).toHaveLength(16);
});

it('refuses to write an unrestorable candidate and preserves the previous valid profile and source draft', async () => {
  const db = await import('./database');
  const profile = proposal(db.createProfile(), 'learn-python');
  await db.saveProfile(profile);
  await db.saveSourceDraft('python', 'playground', 'print(42)');
  const bad = structuredClone(profile);
  bad.dynamicLearning!.programs['learn-python'].materials['rectangle-area'] = 'missing';
  await expect(db.saveLearningProfile(bad)).rejects.toThrow();
  expect(await db.loadProfile()).toEqual(profile);
  expect((await db.loadSourceDraft('python', 'playground'))?.source).toBe('print(42)');
});

it('does not let a stale tab erase newer learning history while writing settings, and rejects a simultaneous learning edit', async () => {
  const db = await import('./database');
  const old = proposal(db.createProfile(), 'learn-python');
  await db.saveProfile(old);
  const newer = proposal(old, 'learn-rust');
  await db.saveLearningProfile(newer);
  const staleSettings = { ...old, settings: { ...old.settings, fontSize: 20 } };
  const result = await db.saveLearningProfile(staleSettings, undefined, { dynamicLearning: old.dynamicLearning });
  expect(result.dynamicLearning).toEqual(newer.dynamicLearning);
  expect(result.settings.fontSize).toBe(20);
  await expect(db.saveLearningProfile(proposal(old, 'learn-go'), undefined, { dynamicLearning: old.dynamicLearning })).rejects.toThrow(/другой вкладке/i);
  expect(await db.loadProfile()).toEqual(result);
  const basedOnLatest = proposal(result, 'learn-go');
  await db.saveLearningProfile(basedOnLatest, undefined, { dynamicLearning: result.dynamicLearning });
  expect(await db.loadProfile()).toEqual(basedOnLatest);
});

it('keeps permission references for unchanged settings history but takes persisted permission changes', async () => {
  const db = await import('./database');
  const profile = proposal(db.createProfile(), 'learn-python');
  profile.aiSetup = { mode: 'local', modelId: 'qwen3-4b-q4km' };
  profile.aiConsent = { enabled: true, at };
  await db.saveProfile(profile);
  const settings = { ...profile, settings: { ...profile.settings, fontSize: 20 } };
  const unchanged = await db.saveLearningProfile(settings, undefined, { dynamicLearning: profile.dynamicLearning });
  expect(unchanged.aiConsent).toBe(profile.aiConsent);
  expect(unchanged.aiSetup).toBe(profile.aiSetup);
  expect(unchanged.dynamicLearning).toBe(profile.dynamicLearning);
  const revoked = { enabled: false, at: '2026-12-17T18:01:00.000Z' };
  await db.saveLearningProfile({ ...unchanged, aiConsent: revoked }, 'general');
  const corrected = await db.saveLearningProfile(settings, undefined, { dynamicLearning: profile.dynamicLearning });
  expect(corrected.aiConsent).toEqual(revoked);
  expect(corrected.dynamicLearning).toBe(profile.dynamicLearning);
});

it('retains full private answers and their checks on reload beyond the old combined budget without growing the portable history budget', async () => {
  const db = await import('./database');
  const { portableState } = await import('../accounts/portable-state.js');
  const { exportedProfile, importedProfile } = await import('./profile-transfer');
  let profile = applyDynamic(db.createProfile(), { kind: 'prepared-start', courseId: preparedCourseId, locale: 'ru' }, at, 'start');
  const state = profile.dynamicLearning!;
  const nodeId = 'greetings';
  const program = state.programs[preparedProgramId];
  const material = state.materials[program.materials[nodeId]];
  if (material.content.practice.kind !== 'model-review-v1') throw new Error('Wrong prepared fixture');
  const test = material.content.practice.verification!.checks[0];
  const check: FormulaCheck = {
    assessment: 'execution', activityId: test.activityId, passed: true, rows: test.tests.map((row, index) => ({ input: [index], actual: row.stdout, expected: row.stdout, passed: true })), error: null,
  };
  const privateCode = '# ' + 'x'.repeat(9_995);
  const attempt = (input: Profile, index: number) => applyDynamic(input, {
    kind: 'activity-attempt', programId: preparedProgramId, nodeId, activityId: test.activityId, code: privateCode + index, check,
  }, at, 'attempt-' + index);
  for (let i = 0; i < 67; i++) profile = attempt(profile, i);
  expect(JSON.stringify(profile.dynamicLearning).length).toBeGreaterThan(600_000);
  expect(JSON.stringify(portableState(profile).dynamicLearning).length).toBeLessThan(600_000);
  expect(isRestorableProfile(profile)).toBe(true);
  await db.saveLearningProfile(profile);
  const restored = (await db.loadProfile())!;
  const attempts = restored.dynamicLearning!.programs[preparedProgramId].progress[nodeId].activities!.entries[test.activityId].attempts;
  expect(attempts).toHaveLength(67);
  expect(attempts[0]).toMatchObject({ code: privateCode + 0, check });
  expect(attempts.at(-1)).toMatchObject({ code: privateCode + 66, check, passed: true });
  expect(importedProfile(exportedProfile(restored)).dynamicLearning).toEqual(restored.dynamicLearning);
  let withinCap = profile;
  expect(() => {
    for (let i = 67; i < 150; i++) withinCap = attempt(withinCap, i);
  }).toThrow(/лимит/i);
  expect(isRestorableProfile(withinCap)).toBe(true);
  expect((await db.loadProfile())?.dynamicLearning).toEqual(restored.dynamicLearning);
});

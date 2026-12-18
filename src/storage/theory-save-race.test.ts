import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { firstWebFlow } from '../content/lesson-flows';
import { firstPythonFlow } from '../content/python-course';
import type { Profile } from '../domain/types';
import { applyLearningEvent, canPractice, getLearningProgress } from '../learning/lesson-flow';

beforeEach(() => { vi.resetModules(); vi.stubGlobal('indexedDB', new IDBFactory()); });
afterEach(() => vi.unstubAllGlobals());

const at = '2026-12-18T12:00:00Z';
const baseOf = (p: Profile) => ({ dynamicLearning: p.dynamicLearning, lessonLearning: p.lessonLearning });
function unlock(profile: Profile) {
  for (const step of firstWebFlow.steps) profile = applyLearningEvent(profile, firstWebFlow, {type:'read', stepId:step.id}, at);
  return applyLearningEvent(profile, firstWebFlow, {type:'answer', optionId:firstWebFlow.question.correctOptionId}, at);
}
async function openTabs() {
  const a = await import('./database'), seed = a.createProfile();
  await a.saveProfile(seed);
  vi.resetModules(); const b = await import('./database');
  return {a, b, seed, stale:(await b.loadProfile())!};
}
it('keeps an unlocked practice and read theory after an old tab saves a setting', async () => {
  const {a,b,seed,stale} = await openTabs();
  await a.saveLearningProfile(unlock(seed), undefined, baseOf(seed));
  const changed = await b.saveLearningProfile({...stale,settings:{...stale.settings,fontSize:21}}, undefined, baseOf(stale));
  expect(changed.settings.fontSize).toBe(21);
  const reopened = (await a.loadProfile())!;
  expect(canPractice(reopened, firstWebFlow)).toBe(true);
  expect(getLearningProgress(reopened, firstWebFlow).completedStepIds).toEqual(firstWebFlow.steps.map(s=>s.id));
});
it('preserves independent theory edits to two different lessons from separate tabs', async () => {
  const {a,b,seed,stale} = await openTabs();
  await a.saveLearningProfile(unlock(seed), undefined, baseOf(seed));
  const python = applyLearningEvent(stale, firstPythonFlow, {type:'read',stepId:firstPythonFlow.steps[0].id}, at);
  const saved = await b.saveLearningProfile(python, undefined, baseOf(stale));
  expect(canPractice(saved,firstWebFlow)).toBe(true);
  expect(getLearningProgress(saved,firstPythonFlow).completedStepIds).toEqual([firstPythonFlow.steps[0].id]);
  expect(await a.loadProfile()).toEqual(saved);
});
it('rejects a divergent edit to the same lesson without modifying the winner, and accepts identical replays', async () => {
  const {a,b,seed,stale} = await openTabs();
  const finished = unlock(seed);
  await a.saveLearningProfile(finished, undefined, baseOf(seed));
  const partial = applyLearningEvent(stale,firstWebFlow,{type:'read',stepId:firstWebFlow.steps[0].id},at);
  await expect(b.saveLearningProfile(partial,undefined,baseOf(stale))).rejects.toBeInstanceOf(b.LearningHistoryConflict);
  expect(await a.loadProfile()).toEqual(finished);
  expect((await b.saveLearningProfile(unlock(stale),undefined,baseOf(stale))).lessonLearning).toEqual(finished.lessonLearning);
});
it('still allows explicit replacement to clear the completed theory', async () => {
  const {a,seed} = await openTabs();
  await a.saveLearningProfile(unlock(seed), undefined, baseOf(seed));
  await a.replaceLocalProfile(a.createProfile());
  vi.resetModules(); const reopened=await import('./database');
  expect(canPractice((await reopened.loadProfile())!,firstWebFlow)).toBe(false);
});
import { expect, it } from 'vitest';
import { activityMaterial, curriculum, learningRequest } from '../../tests/dynamic-fixtures.mjs';
import { formulaCases } from '../content/dynamic-contract.mjs';
import type { DynamicAction, DynamicMaterial, DynamicProgram, LearningRequest } from '../domain/dynamic';
import { createProfile } from '../storage/database';
import { applyDynamic, dynamicReady, mergeDynamicLearning } from './dynamic';

const at = (minute: number) => new Date(Date.UTC(2026, 11, 1, 12, minute)).toISOString();
const nodeId = 'rectangle-area';
const programId = 'synthetic';
const nextNode = 'compound-area';
const content = activityMaterial() as DynamicMaterial;

function startingProfile() {
  const program: DynamicProgram = { id: programId, providerKind: 'cloud', createdAt: at(0), request: learningRequest as LearningRequest, proposal: curriculum, progress: {}, materials: {} };
  let profile = applyDynamic(createProfile(), { kind: 'propose', program }, at(0), 'proposal');
  profile = applyDynamic(profile, { kind: 'accept', programId, curriculum }, at(0), 'accept');
  return applyDynamic(profile, { kind: 'material', programId, nodeId, material: { id: 'shared', createdAt: at(0), providerKind: 'cloud', content, validation: { version: 1, at: at(0), referencePassed: true, negativeRejected: true, activitySetVersion: 1 } } }, at(0), 'material');
}

function branchWith(indices: number[]) {
  let profile = startingProfile();
  const practice = content.practice;
  if (practice.kind !== 'python-formula-v1') throw new Error('Expected formula fixture');
  const check = { passed: true, error: null, rows: formulaCases(practice).map(row => ({ ...row, actual: row.expected, passed: true })) };
  for (const [offset, index] of indices.entries()) {
    const item = content.activitySet!.items[index];
    const common = { programId, nodeId, activityId: item.id };
    const action: DynamicAction = item.options.length
      ? { ...common, kind: 'activity-answer', answers: item.answers }
      : { ...common, kind: 'activity-attempt', code: practice.reference, check };
    profile = applyDynamic(profile, action, at(index + 1 + (offset > 2 ? 10 : 0)), 'event-' + index + '-' + offset);
  }
  return profile.dynamicLearning!;
}

it('unlocks the next lesson when two partial devices together passed all activities', () => {
  const left = branchWith([0, 1, 2]);
  const right = branchWith([3, 4, 5, 5]);
  for (const side of [left, right]) expect(dynamicReady(side.programs[programId], nextNode)).toBe(false);
  for (const merged of [mergeDynamicLearning(left, right)!, mergeDynamicLearning(right, left)!]) {
    expect(dynamicReady(merged.programs[programId], nextNode)).toBe(true);
    const lesson = merged.programs[programId].progress[nodeId].activities!;
    expect(lesson.completedAt).toBe(at(6)); // The later successful retry must not move completion.
    expect(Object.values(lesson.entries).flatMap(entry => entry.attempts)).toHaveLength(7);
    expect(mergeDynamicLearning(merged, left)!.programs[programId].progress[nodeId].activities).toEqual(lesson);
  }
});

it('does not award completion when a required activity has no successful attempt', () => {
  const merged = mergeDynamicLearning(branchWith([0, 1, 2]), branchWith([3, 4]))!;
  expect(dynamicReady(merged.programs[programId], nextNode)).toBe(false);
  expect(merged.programs[programId].progress[nodeId].activities?.completedAt).toBeUndefined();
});

it('does not infer completion by pooling work against two different materials', () => {
  const left = branchWith([0, 1, 2]), right = branchWith([3, 4, 5]);
  right.materials.alternate = { ...right.materials.shared, id: 'alternate' };
  right.programs[programId].materials[nodeId] = 'alternate';
  for (const merged of [mergeDynamicLearning(left, right)!, mergeDynamicLearning(right, left)!]) {
    expect(merged.programs[programId].progress[nodeId].activities?.completedAt).toBeUndefined();
  }
});

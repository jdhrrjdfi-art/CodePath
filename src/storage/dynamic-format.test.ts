import { expect, it } from 'vitest';
import { createProfile } from './database';
import { isRestorableProfile } from './profile-format';
import { applyDynamic } from '../learning/dynamic';
import { curriculum, learningRequest } from '../../tests/dynamic-fixtures.mjs';
import type { Curriculum, LearningRequest } from '../domain/dynamic';
it('preserves legacy profiles and fails closed on unsupported dynamic versions, broken references and partial records', () => {
  const profile = createProfile(); expect(isRestorableProfile(profile)).toBe(true);
  expect(isRestorableProfile({ ...profile, dynamicLearning: { version: 2, programs: {}, materials: {} } })).toBe(false);
  const next = applyDynamic(profile, { kind: 'propose', program: { id: 'program-one', createdAt: new Date().toISOString(), request: learningRequest as LearningRequest, proposal: curriculum as Curriculum, providerKind: 'local', materials: {}, progress: {} } }, new Date().toISOString(), 'event');
  expect(isRestorableProfile(next)).toBe(true);
  const accepted = applyDynamic(next, { kind: 'accept', programId: 'program-one', curriculum: curriculum as Curriculum }, new Date().toISOString(), 'event');
  expect(isRestorableProfile(accepted)).toBe(true);
  accepted.dynamicLearning!.programs['program-one'].materials['rectangle-area'] = 'missing'; expect(isRestorableProfile(accepted)).toBe(false);
  expect(profile.dynamicLearning).toBeUndefined();
});

import { describe, expect, it } from 'vitest';
import { createProfile } from '../storage/database';
import { learningStatistics } from './statistics';

describe('learning statistics', () => {
  it('counts only saved activity and keeps missing historical time and grades unknown', () => {
    const profile = createProfile();
    const empty = learningStatistics(profile, 'week', Date.parse('2026-11-29T12:00:00Z'));
    expect(empty).toMatchObject({minutes:0,hasTime:false,lessons:0,tasks:0,accuracy:null,hasGrades:false});
    profile.activeLearningSeconds = {'2026-11-29':180};
    const active = learningStatistics(profile, 'week', Date.parse('2026-11-29T12:00:00Z'));
    expect(active).toMatchObject({minutes:3,hasTime:true,lessons:0,tasks:0,accuracy:null});
    expect(learningStatistics(profile, 'week', Date.parse('2026-11-29T12:00:00Z'), 'en').timeline[0]?.label).toBe('Sun');
    expect(learningStatistics(profile, 'week', Date.parse('2026-12-15T12:00:00Z')).minutes).toBe(0);
  });
});

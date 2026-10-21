import { describe, expect, it } from 'vitest';
import { createProfile } from './database';
import { isRestorableProfile } from './profile-format';
describe('profile load compatibility without silent overwrite of unreadable data', () => {
  it('accepts original v1 history/settings without requiring newer optional preferences, programs or receipts', () => {
    const legacy = { version: 1, completed: { 'python-first-program': '2026-10-18T10:00:00Z', 'hello-web': 'historical' },
      attempts: [{ lessonId: 'python-first-program', at: '2026-10-18T10:00:00Z', passed: true, failedTests: [] }], settings: { theme: 'light', fontSize: 16, wordWrap: false } };
    expect(isRestorableProfile(legacy)).toBe(true);
    expect(isRestorableProfile(createProfile())).toBe(true);
  });
  it('rejects unknown versions and missing required fields rather than treating them as first launch', () => {
    const profile = createProfile();
    for (const invalid of [null, {}, { ...profile, version: 99 }, { ...profile, version: undefined }, { ...profile, completed: null },
      { ...profile, attempts: [null] }, { ...profile, settings: null }, { ...profile, settings: { ...profile.settings, fontSize: NaN } }]) expect(isRestorableProfile(invalid)).toBe(false);
  });
  it('does not strip valid historical or optional fields when checking the envelope', () => {
    const profile = { ...createProfile(), customHistoricalField: { keep: true } }, before = structuredClone(profile);
    expect(isRestorableProfile(profile)).toBe(true);
    expect(profile).toEqual(before);
  });
});

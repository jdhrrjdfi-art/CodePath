import { expect, it } from 'vitest';
import { soundPresets, soundPreset, type SoundTimbre } from './sound-presets';
import { soundPreferences } from '../appearance/settings';

it('keeps the three saved presets and accepts every new timbre without enabling sound', () => {
  expect(Object.keys(soundPresets)).toHaveLength(12);
  for (const preset of Object.keys(soundPresets)) {
    const normalized = soundPreset(preset);
    expect(normalized).toBe(preset);
    expect(soundPreferences({ preset: normalized })).toMatchObject({ preset, enabled: false, volume: .35 });
  }
  for (const preset of ['unknown', '__proto__', 'constructor', undefined]) expect(soundPreset(preset)).toBe('soft');
});

it('uses finite gentle envelopes and leaves headroom even at the eight-voice limit', () => {
  for (const timbre of Object.values(soundPresets) as SoundTimbre[]) {
    expect(timbre.attack).toBeGreaterThanOrEqual(.018);
    expect(timbre.interactionDuration).toBeGreaterThan(timbre.attack + .02);
    expect(timbre.duration).toBeGreaterThan(timbre.interactionDuration);
    expect(timbre.duration).toBeLessThanOrEqual(.6);
    expect(timbre.peak * 8).toBeLessThan(1);
    expect(timbre.pitch).toBeGreaterThan(0);
    expect(timbre.spacing).toBeGreaterThan(0);
    if (timbre.harmonics) expect(timbre.harmonics.every(value => Number.isFinite(value) && value >= 0)).toBe(true);
  }
});

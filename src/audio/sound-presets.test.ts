import { expect, it } from 'vitest';
import { soundPresets, soundPreset, type SoundPreset } from './sound-presets';
import { soundPreferences } from '../appearance/settings';
import { renderSound, soundEvents, type InterfaceSound } from './sound-design';

it('keeps all twelve saved IDs, normalizes unknown values and never enables audio', () => {
  expect(Object.keys(soundPresets)).toHaveLength(12);
  for (const preset of Object.keys(soundPresets)) expect(soundPreferences({ preset: soundPreset(preset) })).toMatchObject({ preset, enabled: false });
  for (const invalid of ['__proto__', 'unknown', undefined]) expect(soundPreset(invalid)).toBe('soft');
});
it('renders every material/event at real sample rates with silence at edges and conservative peak headroom', () => {
  for (const preset of Object.keys(soundPresets) as SoundPreset[]) for (const kind of Object.keys(soundEvents) as InterfaceSound[]) for (const rate of [22050, 48000]) {
    const data = renderSound(preset, kind, rate);
    expect(data.length / rate).toBeLessThanOrEqual(.205);
    expect(data[0]).toBe(0); expect(data.at(-1)).toBe(0);
    expect(data.every(Number.isFinite)).toBe(true);
    expect(Math.max(...data.map(Math.abs)) * 4).toBeLessThan(.34);
    expect(Math.abs(data.reduce((sum, x) => sum + x, 0) / data.length)).toBeLessThan(.005);
  }
});
it('uses materially different waveforms rather than twelve pitch shifts', () => {
  expect(new Set(Object.values(soundPresets).map(preset => preset.family)).size).toBe(12);
  const fingerprints = new Set(Object.keys(soundPresets).map(preset => {
    const data = renderSound(preset as SoundPreset, 'tap', 24000);
    return JSON.stringify(Array.from(data.filter((_, index) => index % 19 === 0)).map(x => Math.round(x * 1e5)));
  }));
  expect(fingerprints.size).toBe(12);
  expect(soundPresets.piano.modes).toHaveLength(0); expect(soundPresets.aurora.modes).toHaveLength(0);
  expect(soundPresets.lofi.family).toBe('fabric'); expect(soundPresets.dew.family).toBe('water');
});
it('distinguishes event envelopes at the same material and has no melodic note sequences', () => {
  const kinds: InterfaceSound[] = ['tap', 'toggle', 'selection', 'tab', 'navigation', 'expand', 'run', 'check', 'exercise', 'lesson', 'skill', 'error'];
  expect(new Set(kinds.map(kind => JSON.stringify(renderSound('soft', kind, 22050).slice(0, 1200)))).size).toBe(kinds.length);
  expect(renderSound('soft', 'preview', 22050)).toEqual(renderSound('soft', 'tap', 22050));
});

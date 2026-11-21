import { expect, it } from 'vitest';
import { soundPresets, soundPreset, type SoundPreset } from './sound-presets';
import { soundPreferences } from '../appearance/settings';
import { renderSound, renderStereoSound, soundEvents, type InterfaceSound } from './sound-design';

it('adds distinct stereo reflections with a finite tail and audible headroom',()=>{
  for(const preset of ['soft','glass','cloud','cosmos'] as const)for(const kind of ['tap','lesson'] as const){
    const dry=renderSound(preset,kind,48000),[left,right]=renderStereoSound(preset,kind,48000);
    expect(left.length).toBe(right.length);expect(left.length).toBeGreaterThan(dry.length);
    expect(left.every(Number.isFinite)&&right.every(Number.isFinite)).toBe(true);
    expect(left[0]).toBe(0);expect(right[0]).toBe(0);expect(left.at(-1)).toBe(0);expect(right.at(-1)).toBe(0);
    let width=0,tail=0,peak=0;
    for(let i=0;i<left.length;i++){width+=(left[i]-right[i])**2;peak=Math.max(peak,Math.abs(left[i]),Math.abs(right[i]));if(i>=dry.length)tail+=left[i]**2+right[i]**2;}
    expect(width).toBeGreaterThan(.001);expect(tail).toBeGreaterThan(.00001);expect(peak).toBeLessThan(.7);
  }
});

it('keeps saved IDs, adds twenty distinct presets and enables a quiet interface by default', () => {
  expect(Object.keys(soundPresets)).toHaveLength(20);
  for (const preset of Object.keys(soundPresets)) expect(soundPreferences({ preset: soundPreset(preset) })).toMatchObject({ preset, enabled: true, interactions: true });
  for (const invalid of ['__proto__', 'unknown', undefined]) expect(soundPreset(invalid)).toBe('soft');
});
it('renders every material/event at real sample rates with silence at edges and audible peak headroom', () => {
  for (const preset of Object.keys(soundPresets) as SoundPreset[]) for (const kind of Object.keys(soundEvents) as InterfaceSound[]) for (const rate of [22050, 48000]) {
    const data = renderSound(preset, kind, rate);
    expect(data.length / rate).toBeLessThanOrEqual(1);
    expect(data[0]).toBe(0); expect(data.at(-1)).toBe(0);
    expect(data.every(Number.isFinite)).toBe(true);
    const peak = Math.max(...data.map(Math.abs));
    expect(peak).toBeGreaterThan(.2);
    expect(peak).toBeLessThan(.7);
    expect(Math.abs(data.reduce((sum, x) => sum + x, 0) / data.length)).toBeLessThan(.005);
  }
}, 15000); // Covers all 20 presets, events and both real sample rates.
it('uses materially different waveforms rather than twelve pitch shifts', () => {
  expect(new Set(Object.values(soundPresets).map(preset => preset.family)).size).toBe(12);
  const fingerprints = new Set(Object.keys(soundPresets).map(preset => {
    const data = renderSound(preset as SoundPreset, 'tap', 24000);
    return JSON.stringify(Array.from(data.filter((_, index) => index % 19 === 0)).map(x => Math.round(x * 1e5)));
  }));
  expect(fingerprints.size).toBe(20);
  expect(Object.values(soundPresets).every(preset => preset.harmonics[0] === 1)).toBe(true);
  expect(soundPresets.lofi.family).toBe('fabric'); expect(soundPresets.dew.family).toBe('water');
});
it('distinguishes scenario phrases and keeps preview identical to the real tap', () => {
  const kinds: InterfaceSound[] = ['tap', 'toggle', 'selection', 'tab', 'navigation', 'expand', 'run', 'check', 'exercise', 'lesson', 'skill', 'error'];
  expect(new Set(kinds.map(kind => JSON.stringify(renderSound('soft', kind, 22050).slice(0, 1200)))).size).toBe(kinds.length);
  expect(renderSound('soft', 'preview', 22050)).toEqual(renderSound('soft', 'tap', 22050));
});
it('makes completion longer than errors and routine actions at every preset', () => {
  for (const preset of Object.keys(soundPresets) as SoundPreset[]) {
    const duration = (kind: InterfaceSound) => renderSound(preset, kind, 24000).length;
    expect(duration('lesson')).toBeGreaterThan(duration('error') * 2);
    expect(duration('error')).toBeGreaterThan(duration('tap') * 1.5);
    expect(duration('skill')).toBeGreaterThan(duration('exercise'));
  }
});
it('gives materials distinct contact lengths instead of squeezing every preview into one click', () => {
  const duration = (preset: SoundPreset) => renderSound(preset, 'tap', 48000).length / 48000;
  expect(duration('aurora')).toBeGreaterThan(duration('arcade') * 3);
  expect(duration('piano')).toBeGreaterThan(duration('bamboo') * 1.5);
  expect(duration('glass')).toBeGreaterThan(duration('soft'));
  expect(duration('dew')).toBeGreaterThanOrEqual(.12);
});

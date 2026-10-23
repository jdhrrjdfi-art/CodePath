import { soundPhrases, type SoundNote } from './sound-phrases';
import { soundPresets, type SoundPreset } from './sound-presets';
export type InterfaceSound = 'exercise' | 'lesson' | 'skill' | 'tap' | 'toggle' | 'selection' | 'tab' | 'error' | 'navigation' | 'expand' | 'run' | 'check' | 'preview';
export const soundEvents = {
  tap: { seconds: .052, shape: 'contact', strength: .8 },
  toggle: { seconds: .074, shape: 'switch', strength: .8 },
  selection: { seconds: .065, shape: 'pop', strength: .8 },
  tab: { seconds: .085, shape: 'brush', strength: .65 },
  navigation: { seconds: .115, shape: 'air', strength: .7 },
  expand: { seconds: .105, shape: 'open', strength: .65 },
  run: { seconds: .09, shape: 'press', strength: .8 },
  check: { seconds: .095, shape: 'closure', strength: .85 },
  exercise: { seconds: .125, shape: 'resolve', strength: .8 },
  lesson: { seconds: .17, shape: 'settle', strength: .85 },
  skill: { seconds: .155, shape: 'bloom', strength: .8 },
  error: { seconds: .085, shape: 'cushion', strength: .7 },
  preview: { seconds: .052, shape: 'contact', strength: .8 },
} as const;
const eventColor: Record<InterfaceSound, number> = {
  tap: 1, preview: 1, toggle: 1.08, selection: 1.14, tab: .9, navigation: .82,
  expand: .94, run: 1.04, check: 1.12, exercise: 1.06, lesson: .96, skill: 1.1, error: .76,
};
export function soundDuration(preset: SoundPreset, kind: InterfaceSound) {
  const material = soundPresets[preset];
  return Math.max(...soundPhrases[kind].map(note => note.at * material.length + Math.max(note.duration * material.length, material.minimum)));
}

export function renderSound(preset: SoundPreset, kind: InterfaceSound, sampleRate: number): Float32Array {
  const material = soundPresets[preset], event = soundEvents[kind];
  const result = new Float32Array(Math.ceil(soundDuration(preset, kind) * sampleRate));
  const notes: readonly SoundNote[] = soundPhrases[kind];
  for (const note of notes) {
    const seconds = Math.max(note.duration * material.length, material.minimum);
    const count = Math.ceil(seconds * sampleRate);
    const start = Math.round(note.at * material.length * sampleRate);
    const frequency = material.frequency * Math.sqrt(eventColor[kind]) * 2 ** (note.interval / 12);
    let phase = 0;
    for (let index = 0; index < count && start + index < result.length; index++) {
      const time = index / sampleRate, progress = index / Math.max(1, count - 1);
      const instantaneousFrequency = frequency * (1 + material.sweep * Math.exp(-time * 30) + (note.glide ?? 0) * progress);
      phase += 2 * Math.PI * instantaneousFrequency / sampleRate;
      let tone = 0;
      for (let harmonic = 0; harmonic < material.harmonics.length; harmonic++) {
        if (instantaneousFrequency * (harmonic + 1) >= sampleRate * .45) continue;
        tone += material.harmonics[harmonic] * Math.sin(phase * (harmonic + 1)) * Math.exp(-progress * harmonic * 1.1);
      }
      const decay = kind === 'lesson' || kind === 'skill' || kind === 'exercise' ? material.decay * .6 : material.decay;
      const envelope = Math.exp(-progress * decay);
      const edge = Math.sin(Math.min(1, time / material.attack) * Math.PI / 2) ** 2
        * Math.sin(Math.min(1, (seconds - time) / .025) * Math.PI / 2) ** 2;
      result[start + index] += tone * envelope * edge * note.gain;
    }
  }
  const dcCoefficient = 1 - Math.exp(-2 * Math.PI * 14 / sampleRate);
  let dc = 0, peak = 0;
  for (let index = 0; index < result.length; index++) {
    dc += dcCoefficient * (result[index] - dc);
    const edge = Math.sin(Math.min(1, (result.length - 1 - index) / (sampleRate * .012)) * Math.PI / 2) ** 2;
    result[index] = (result[index] - dc) * edge;
    peak = Math.max(peak, Math.abs(result[index]));
  }
  const gain = peak ? .28 * event.strength / peak : 0;
  for (let index = 0; index < result.length; index++) result[index] *= gain;
  result[0] = 0; result[result.length - 1] = 0;
  return result;
}

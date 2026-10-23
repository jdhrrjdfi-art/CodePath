import { soundPresets, type SoundPreset } from './sound-presets';
export type InterfaceSound = 'exercise' | 'lesson' | 'skill' | 'tap' | 'toggle' | 'selection' | 'tab' | 'error' | 'navigation' | 'expand' | 'run' | 'check' | 'preview';
// One tactile gesture per event. No scales, arpeggios or sequenced notes.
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

export function renderSound(preset: SoundPreset, kind: InterfaceSound, sampleRate: number): Float32Array {
  const material: import('./sound-presets').SoundTimbre = soundPresets[preset], event = soundEvents[kind];
  const seconds = event.seconds * material.length;
  const count = Math.ceil(seconds * sampleRate), result = new Float32Array(count);
  let seed = 0x6d2b79f5, low = 0, slow = 0, dc = 0;
  const coefficient = 1 - Math.exp(-2 * Math.PI * material.cutoff / sampleRate);
  for (let i = 0; i < count; i++) {
    const t = i / sampleRate, u = i / Math.max(1, count - 1);
    seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
    const noise = (seed >>> 0) / 2147483648 - 1;
    low += coefficient * (noise - low); slow += .025 * (low - slow);
    const texture = (low - slow * .6) * material.noise;
    let body = 0;
    for (let mode = 0; mode < material.modes.length; mode++) {
      const frequency = material.modes[mode];
      const glide = material.family === 'water' ? 1 - u * .45 : 1;
      body += Math.sin(2 * Math.PI * frequency * t * glide) * Math.exp(-t * material.damping * (1 + mode * .7)) / (mode + 1);
    }
    const rough = material.family === 'paper' ? (.35 + .65 * Math.abs(Math.sin(t * 193)))
      : material.family === 'fabric' ? (.6 + .4 * Math.sin(t * 307) ** 2) : 1;
    let envelope: number;
    switch (event.shape) {
      case 'brush': envelope = Math.sin(Math.PI * u) ** 2; break;
      case 'air': envelope = Math.sin(Math.PI * u) ** 1.7; break;
      case 'open': envelope = Math.sin(Math.PI * u) ** .9 * (1 - u); break;
      case 'switch': envelope = Math.exp(-(((u - .16) / .11) ** 2)) + .55 * Math.exp(-(((u - .56) / .13) ** 2)); break;
      case 'pop': envelope = Math.sin(Math.PI * Math.min(1, u * 3)) * Math.exp(-u * 4) + .15 * Math.sin(Math.PI * u); break;
      case 'press': envelope = Math.sin(Math.PI * u) * Math.exp(-u * 4); break;
      case 'closure': envelope = Math.sin(Math.PI * u) ** .7 * Math.exp(-u * 5); break;
      case 'resolve': envelope = Math.sin(Math.PI * u) * Math.exp(-u * 2); break;
      case 'settle': envelope = Math.sin(Math.PI * u) ** .8 * Math.exp(-u * 2.8); break;
      case 'bloom': envelope = Math.sin(Math.PI * u) ** 1.5 * Math.exp(-u); break;
      case 'cushion': envelope = Math.sin(Math.PI * u) * Math.exp(-u * 6); break;
      default: envelope = Math.exp(-u * 7);
    }
    // Raised-cosine start/end prevent clicks even for the shortest contact.
    const edge = Math.sin(Math.min(1, t / .004) * Math.PI / 2) ** 2
      * Math.sin(Math.min(1, (seconds - t) / .012) * Math.PI / 2) ** 2;
    const raw = (texture * rough + body * material.body) * envelope * edge;
    dc += .002 * (raw - dc); result[i] = (raw - dc) * edge;
  }
  let peak = 0;
  for (const sample of result) peak = Math.max(peak, Math.abs(sample));
  const gain = peak ? .095 * event.strength / peak : 0;
  for (let i = 0; i < result.length; i++) result[i] *= gain;
  // Exact silence at buffer edges also protects the playback stop boundary.
  result[0] = 0; result[result.length - 1] = 0;
  return result;
}

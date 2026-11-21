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
  // Bring the quiet WebView output closer to normal UI feedback loudness while
  // retaining safe digital headroom even at the user's 100% setting.
  const gain = peak ? .68 * event.strength / peak : 0;
  for (let index = 0; index < result.length; index++) result[index] *= gain;
  result[0] = 0; result[result.length - 1] = 0;
  return result;
}

// Keep the direct sound centred; only the quiet room reflections spread to the sides.
export function renderStereoSound(preset: SoundPreset, kind: InterfaceSound, sampleRate: number): [Float32Array, Float32Array] {
  const dry=renderSound(preset,kind,sampleRate),material=soundPresets[preset];
  const spacious=['lesson','skill','exercise','preview'].includes(kind);
  const tail=spacious ? .65 : .32, feedback=spacious ? .69 : .56, wet=spacious ? .42 : .28;
  const count=dry.length+Math.ceil(tail*sampleRate);
  const left=new Float32Array(count),right=new Float32Array(count);
  const delays=[.0173,.0239,.0311,.0417].map(seconds=>new Float32Array(Math.max(1,Math.round(seconds*Math.sqrt(material.length)*sampleRate))));
  const damp=new Float64Array(4),values=new Float64Array(4);
  const smoothing=1-Math.exp(-2*Math.PI*3800/sampleRate);
  const early=[.009,.014,.021,.029].map(seconds=>Math.round(seconds*sampleRate));
  let peak=0,dryPeak=0;
  for(let index=0;index<count;index++){
    const direct=dry[index]??0;
    dryPeak=Math.max(dryPeak,Math.abs(direct));
    let sum=0;
    for(let line=0;line<4;line++){
      const delayed=delays[line][index%delays[line].length];
      damp[line]+=smoothing*(delayed-damp[line]);values[line]=damp[line];sum+=values[line];
    }
    // Orthogonal feedback diffuses reflections without accumulating energy.
    for(let line=0;line<4;line++)delays[line][index%delays[line].length]=direct*.45+feedback*(sum*.5-values[line]);
    const fade=Math.sin(Math.min(1,(count-1-index)/(sampleRate*.025))*Math.PI/2)**2;
    const l=direct*.92+.16*(dry[index-early[0]]??0)+.07*(dry[index-early[2]]??0)+wet*(values[0]+values[1]-values[2])*.5;
    const r=direct*.92+.16*(dry[index-early[1]]??0)+.07*(dry[index-early[3]]??0)+wet*(values[2]+values[3]-values[1])*.5;
    left[index]=l*fade;right[index]=r*fade;peak=Math.max(peak,Math.abs(left[index]),Math.abs(right[index]));
  }
  const gain=peak?Math.min(1,dryPeak/peak):1;
  for(let index=0;index<count;index++){left[index]*=gain;right[index]*=gain;}
  left[0]=right[0]=left[count-1]=right[count-1]=0;
  return [left,right];
}

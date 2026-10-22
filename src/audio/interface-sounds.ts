import { soundPreferences, type SoundPreferences } from '../appearance/settings';
import { soundPresets, type SoundTimbre, type SoundPreset } from './sound-presets';
export type InterfaceSound = 'exercise' | 'lesson' | 'skill' | 'tap' | 'toggle' | 'selection' | 'tab' | 'error' | 'navigation' | 'expand' | 'run' | 'check' | 'preview';
const interactionKinds = new Set<InterfaceSound>(['tap', 'toggle', 'selection', 'tab', 'navigation', 'expand', 'run', 'check']);
const melodies: Record<InterfaceSound, number[]> = {
  exercise: [523.25, 659.25], lesson: [523.25, 659.25, 783.99],
  skill: [440, 554.37], tap: [660], toggle: [520, 780],
  navigation: [440, 660], expand: [590, 740], preview: [440, 554.37, 659.25],
  run: [392, 523.25], check: [587.33, 739.99],
  selection: [640, 850], tab: [460, 690], error: [350, 294],
};
let context: AudioContext | undefined, master: GainNode | undefined;
let preferences = soundPreferences();
let lastInteraction = -Infinity;
let nextVoiceStart = -Infinity;
const voices = new Map<OscillatorNode, GainNode>();
const waves = new Map<SoundPreset, PeriodicWave>();
export function configureSound(next: SoundPreferences) {
  preferences = soundPreferences(next);
  if (master && context) master.gain.setTargetAtTime(preferences.enabled ? preferences.volume : 0, context.currentTime, preferences.enabled ? 0.025 : 0.008);
}
export async function prepareSound(next: SoundPreferences) {
  configureSound(next);
  if (!preferences.enabled || preferences.volume === 0 || typeof AudioContext === 'undefined' || !navigator.userActivation?.isActive) return false;
  try {
    if (!context || context.state === 'closed') {
      voices.clear(); waves.clear(); lastInteraction = -Infinity; nextVoiceStart = -Infinity;
      context = new AudioContext(); master = context.createGain();
      master.gain.value = preferences.volume; master.connect(context.destination);
    }
    if (context.state === 'suspended') await context.resume();
    return context.state === 'running';
  } catch { return false; }
}
export function playSound(kind: InterfaceSound, options: { preview?: boolean } = {}) {
  if (!preferences.enabled || preferences.volume === 0 || !context || !master || context.state !== 'running' || document.hidden) return false;
  const interaction = interactionKinds.has(kind);
  const preview = kind === 'preview' || options.preview === true;
  if (!preview && ((interaction && !preferences.interactions) || (!interaction && !preferences.learning))) return false;
  if (!preview && interaction && context.currentTime - lastInteraction < 0.055) return false;
  try {
    let firstStart = Math.max(context.currentTime, nextVoiceStart);
    if (voices.size && (preview || (!interaction && voices.size + melodies[kind].length > 8))) {
      firstStart = Math.max(firstStart, context.currentTime + 0.018);
      nextVoiceStart = firstStart;
      for (const [oscillator, gain] of voices) {
        const held = Math.max(0, Math.min(0.115, gain.gain.value));
        gain.gain.cancelScheduledValues(context.currentTime);
        gain.gain.setValueAtTime(held, context.currentTime);
        gain.gain.linearRampToValueAtTime(0, firstStart);
        oscillator.stop(firstStart);
      }
      voices.clear();
    }
    if (voices.size + melodies[kind].length > 8) return false;
    const preset = preferences.preset ?? 'soft';
    const timbre: SoundTimbre = soundPresets[preset];
    let wave = waves.get(preset);
    if (timbre.harmonics && !wave) {
      const imaginary = Float32Array.from([0, ...timbre.harmonics]);
      wave = context.createPeriodicWave(new Float32Array(imaginary.length), imaginary, { disableNormalization: false });
      waves.set(preset, wave);
    }
    melodies[kind].forEach((frequency, index) => {
      const oscillator = context!.createOscillator(), gain = context!.createGain();
      const start = firstStart + index * (interaction ? timbre.spacing * .55 : timbre.spacing);
      const duration = interaction ? timbre.interactionDuration : timbre.duration;
      oscillator.type = timbre.wave;
      if (wave) oscillator.setPeriodicWave(wave);
      oscillator.frequency.value = frequency * timbre.pitch;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(timbre.peak * .15, start + timbre.attack * .25);
      gain.gain.linearRampToValueAtTime(timbre.peak * .85, start + timbre.attack * .75);
      gain.gain.linearRampToValueAtTime(timbre.peak, start + timbre.attack);
      gain.gain.exponentialRampToValueAtTime(timbre.peak * .65, start + timbre.attack + (duration - timbre.attack) * .2);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration - .012);
      gain.gain.linearRampToValueAtTime(0, start + duration);
      oscillator.connect(gain); gain.connect(master!); voices.set(oscillator, gain);
      oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); voices.delete(oscillator); };
      oscillator.start(start); oscillator.stop(start + duration + 0.01);
    });
    if (interaction && !preview) lastInteraction = context.currentTime;
    return true;
  } catch { return false; }
}

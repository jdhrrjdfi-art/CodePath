import { soundPreferences, type SoundPreferences } from '../appearance/settings';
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
export function configureSound(next: SoundPreferences) {
  preferences = soundPreferences(next);
  if (master && context) master.gain.setTargetAtTime(preferences.enabled ? preferences.volume : 0, context.currentTime, 0.01);
}
export async function prepareSound(next: SoundPreferences) {
  configureSound(next);
  if (!preferences.enabled || preferences.volume === 0 || typeof AudioContext === 'undefined' || !navigator.userActivation?.isActive) return false;
  try {
    if (!context || context.state === 'closed') {
      voices.clear(); lastInteraction = -Infinity; nextVoiceStart = -Infinity;
      context = new AudioContext(); master = context.createGain();
      master.gain.value = preferences.volume; master.connect(context.destination);
    }
    if (context.state === 'suspended') await context.resume();
    return context.state === 'running';
  } catch { return false; }
}
export function playSound(kind: InterfaceSound) {
  if (!preferences.enabled || preferences.volume === 0 || !context || !master || context.state !== 'running' || document.hidden) return false;
  const interaction = interactionKinds.has(kind);
  if ((interaction && !preferences.interactions) || (!interaction && kind !== 'preview' && !preferences.learning)) return false;
  if (interaction && context.currentTime - lastInteraction < 0.055) return false;
  try {
    let firstStart = Math.max(context.currentTime, nextVoiceStart);
    if (voices.size && (kind === 'preview' || (!interaction && voices.size + melodies[kind].length > 8))) {
      firstStart = Math.max(firstStart, context.currentTime + 0.006);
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
    const preset = preferences.preset;
    melodies[kind].forEach((frequency, index) => {
      const oscillator = context!.createOscillator(), gain = context!.createGain();
      const start = firstStart + index * (interaction ? 0.045 : 0.085);
      const duration = interaction ? preset === 'glass' ? 0.21 : preset === 'arcade' ? 0.14 : 0.16 : preset === 'glass' ? 0.38 : preset === 'arcade' ? 0.26 : 0.32;
      oscillator.type = preset === 'arcade' ? 'triangle' : 'sine';
      oscillator.frequency.value = frequency * (preset === 'glass' ? 1.5 : preset === 'arcade' ? 0.75 : 1);
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.115, start + (preset === 'glass' ? 0.004 : 0.012));
      gain.gain.setValueAtTime(0.115, start + (interaction ? 0.035 : 0.09));
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      oscillator.connect(gain); gain.connect(master!); voices.set(oscillator, gain);
      oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); voices.delete(oscillator); };
      oscillator.start(start); oscillator.stop(start + duration + 0.01);
    });
    if (interaction) lastInteraction = context.currentTime;
    return true;
  } catch { return false; }
}

import { soundPreferences, type SoundPreferences } from '../appearance/settings';
import { isAndroidPreview } from '../platform/environment';
import { renderStereoSound, type InterfaceSound } from './sound-design';
import type { SoundPreset } from './sound-presets';
export type { InterfaceSound } from './sound-design';
const interactionKinds = new Set<InterfaceSound>(['tap', 'toggle', 'selection', 'tab', 'navigation', 'expand', 'run', 'check']);
let context: AudioContext | undefined, master: GainNode | undefined;
let preferences = soundPreferences(), lastInteraction = -Infinity, nextStart = -Infinity;
const voices = new Map<AudioBufferSourceNode, GainNode>();
const buffers = new Map<string, AudioBuffer>();
function retire() {
  if (!context || voices.size === 0) return;
  const end = context.currentTime + .012;
  for (const [source, gain] of voices) {
    gain.gain.cancelScheduledValues(context.currentTime);
    gain.gain.setValueAtTime(Math.max(0, gain.gain.value), context.currentTime);
    gain.gain.linearRampToValueAtTime(0, end);
    source.stop(end);
  }
  voices.clear(); nextStart = end;
}
export function configureSound(next: SoundPreferences) {
  const previous = preferences;
  preferences = soundPreferences(next);
  if (context && (previous.preset !== preferences.preset || !preferences.enabled || preferences.volume === 0
    || previous.learning && !preferences.learning || previous.interactions && !preferences.interactions)) retire();
  if (master && context) master.gain.setTargetAtTime(preferences.enabled ? preferences.volume : 0, context.currentTime, .008);
}
export async function prepareSound(next: SoundPreferences) {
  if (typeof window !== 'undefined' && !isAndroidPreview()) return false;
  configureSound(next);
  if (!preferences.enabled || preferences.volume === 0 || typeof AudioContext === 'undefined' || !navigator.userActivation?.isActive) return false;
  try {
    if (!context || context.state === 'closed') {
      voices.clear(); buffers.clear(); lastInteraction = -Infinity; nextStart = -Infinity;
      context = new AudioContext(); master = context.createGain();
      master.gain.value = preferences.volume;
      const boost = context.createGain();
      boost.gain.value = 8.2;
      const limiter = context.createDynamicsCompressor();
      limiter.threshold.value = -3;
      limiter.knee.value = 0;
      limiter.ratio.value = 18;
      limiter.attack.value = .002;
      limiter.release.value = .09;
      master.connect(boost).connect(limiter).connect(context.destination);
    }
    if (context.state === 'suspended') await context.resume();
    return context.state === 'running';
  } catch { return false; }
}
export function playSound(kind: InterfaceSound, options: { preview?: boolean } = {}) {
  if (typeof window !== 'undefined' && !isAndroidPreview()) return false;
  if (!preferences.enabled || preferences.volume === 0 || !context || !master || context.state !== 'running' || document.hidden) return false;
  const interaction = interactionKinds.has(kind), preview = kind === 'preview' || options.preview === true;
  if (!preview && (interaction ? !preferences.interactions : !preferences.learning)) return false;
  if (!preview && interaction && context.currentTime - lastInteraction < .085) return false;
  try {
    if (preview || voices.size >= 4) retire();
    const preset: SoundPreset = preferences.preset ?? 'soft';
    const key = preset + ':' + kind;
    let buffer = buffers.get(key);
    if (!buffer) {
      const samples = renderStereoSound(preset, kind, context.sampleRate);
      buffer = context.createBuffer(2, samples[0].length, context.sampleRate);
      buffer.getChannelData(0).set(samples[0]); buffer.getChannelData(1).set(samples[1]);
      if(buffers.size>=32)buffers.delete(buffers.keys().next().value!);
      buffers.set(key, buffer);
    }
    const source = context.createBufferSource(), gain = context.createGain();
    source.buffer = buffer; gain.gain.value = 1;
    source.connect(gain); gain.connect(master); voices.set(source, gain);
    source.onended = () => { source.disconnect(); gain.disconnect(); voices.delete(source); };
    source.start(Math.max(context.currentTime, nextStart));
    if (interaction && !preview) lastInteraction = context.currentTime;
    return true;
  } catch { return false; }
}

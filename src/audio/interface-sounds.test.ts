import { afterEach, describe, expect, it, vi } from 'vitest';
afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });
function environment(active = true) {
  const starts: number[] = [], stops: number[] = [], samples: Float32Array[] = [];
  const gains: any[] = [];
  let current: any;
  class Audio {
    state = 'running'; currentTime = 0; sampleRate = 24000; destination = {};
    constructor() { current = this; }
    async resume() { this.state = 'running'; }
    createGain() {
      const gain = { gain: { value: 1, setTargetAtTime: vi.fn(), cancelScheduledValues: vi.fn(), setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() }, connect: vi.fn(), disconnect: vi.fn() };
      gains.push(gain); return gain;
    }
    createBuffer(channels: number, count: number) {
      const data = Array.from({length:channels},()=>new Float32Array(count)); samples.push(...data); return { getChannelData: (channel:number) => data[channel] };
    }
    createBufferSource() {
      return { buffer: null, loop: false, connect: vi.fn(), disconnect: vi.fn(), onended: null,
        start: (at: number) => starts.push(at), stop: (at: number) => stops.push(at) };
    }
  }
  const construct = vi.fn(function () { return new Audio(); });
  vi.stubGlobal('AudioContext', construct); vi.stubGlobal('navigator', { userActivation: { isActive: active } }); vi.stubGlobal('document', { hidden: false });
  return { starts, stops, samples, gains, construct, current: () => current };
}
describe('short material UI sounds', () => {
  it('creates no audio without consent or a gesture', async () => {
    const env = environment(false), sounds = await import('./interface-sounds');
    expect(await sounds.prepareSound({ enabled: false, volume: .35 })).toBe(false);
    expect(await sounds.prepareSound({ enabled: true, volume: .35 })).toBe(false);
    expect(env.construct).not.toHaveBeenCalled(); expect(sounds.playSound('tap')).toBe(false);
  });
  it('plays one finite buffer per event and respects mute/zero', async () => {
    const env = environment(), sounds = await import('./interface-sounds');
    await sounds.prepareSound({ enabled: true, volume: .2 });
    expect(sounds.playSound('lesson')).toBe(true); expect(env.starts).toHaveLength(1);
    expect(env.samples[0].some(sample => sample !== 0)).toBe(true);
    sounds.configureSound({ enabled: false, volume: .2 }); expect(sounds.playSound('lesson')).toBe(false);
    sounds.configureSound({ enabled: true, volume: 0 }); expect(sounds.playSound('skill')).toBe(false);
    expect(env.starts).toHaveLength(1);
  });
  it('keeps categories independent, previews explicitly, rate-limits taps and caps overlap', async () => {
    const env = environment(), sounds = await import('./interface-sounds');
    await sounds.prepareSound({ enabled: true, volume: .5, learning: false, interactions: false });
    expect(sounds.playSound('tap')).toBe(false); expect(sounds.playSound('exercise')).toBe(false);
    expect(sounds.playSound('tap', { preview: true })).toBe(true);
    sounds.configureSound({ enabled: true, volume: .5, learning: true, interactions: true });
    expect(sounds.playSound('tap')).toBe(true); expect(sounds.playSound('toggle')).toBe(false);
    for (let i = 0; i < 8; i++) { env.current().currentTime += .1; expect(sounds.playSound('navigation')).toBe(true); }
    expect(env.stops.length).toBeGreaterThan(0);
    vi.stubGlobal('document', { hidden: true }); expect(sounds.playSound('lesson')).toBe(false);
  });
  it('awaits suspended context and recreates closed context with fresh clocks', async () => {
    const env = environment(), sounds = await import('./interface-sounds');
    const settings = { enabled: true, volume: .3, interactions: true };
    await sounds.prepareSound(settings); env.current().state = 'suspended';
    expect(await sounds.prepareSound(settings)).toBe(true);
    env.current().currentTime = 100; expect(sounds.playSound('tap')).toBe(true);
    env.current().state = 'closed'; await sounds.prepareSound(settings);
    expect(sounds.playSound('tap')).toBe(true); expect(env.construct).toHaveBeenCalledTimes(2);
  });
  it('fades retiring previews before their replacement begins', async () => {
    const env = environment(), sounds = await import('./interface-sounds');
    await sounds.prepareSound({ enabled: true, volume: 1 });
    sounds.playSound('preview'); sounds.playSound('preview');
    expect(env.stops).toEqual([.012]); expect(env.starts).toEqual([0, .012]);
    expect(env.gains[1].gain.value).toBe(8.2);
    expect(env.gains[2].gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, .012);
  });
  it('retires playing buffers when material or consent/category changes', async () => {
    const env = environment(), sounds = await import('./interface-sounds');
    await sounds.prepareSound({ enabled: true, volume: .3, preset: 'soft', interactions: true });
    sounds.playSound('tap'); sounds.configureSound({ enabled: true, volume: .3, preset: 'glass', interactions: true });
    expect(env.stops).toHaveLength(1);
    sounds.playSound('preview'); sounds.configureSound({ enabled: true, volume: .3, preset: 'glass', interactions: false });
    expect(env.stops).toHaveLength(2);
  });
});

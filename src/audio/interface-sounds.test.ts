import { afterEach, describe, expect, it, vi } from 'vitest';
afterEach(()=>{vi.unstubAllGlobals();vi.resetModules();});
describe('original synthesized UI sounds',()=>{
  it('never creates audio or resumes it by default, without a gesture or while disabled',async()=>{
    const construct=vi.fn();
    vi.stubGlobal('AudioContext',construct);vi.stubGlobal('navigator',{userActivation:{isActive:false}});
    const sounds=await import('./interface-sounds');
    sounds.prepareSound({enabled:false,volume:0.35});expect(sounds.playSound('exercise')).toBe(false);
    sounds.prepareSound({enabled:true,volume:0.35});expect(construct).not.toHaveBeenCalled();
  });
  it('uses quiet finite tones only after opt-in and a gesture, and immediately respects mute/zero volume',async()=>{
    let notes=0;const resume=vi.fn(async()=>{});
    const gain=()=>({gain:{value:0,setTargetAtTime:vi.fn(),cancelScheduledValues:vi.fn(),setValueAtTime:vi.fn(),linearRampToValueAtTime:vi.fn(),exponentialRampToValueAtTime:vi.fn()},connect:vi.fn(),disconnect:vi.fn()});
    class Audio {state='running';currentTime=0;destination={};resume=resume;createGain=gain;createOscillator(){notes++;return{type:'sine',frequency:{value:0},connect:vi.fn(),disconnect:vi.fn(),start:vi.fn(),stop:vi.fn(),onended:null};}}
    vi.stubGlobal('AudioContext',Audio);vi.stubGlobal('navigator',{userActivation:{isActive:true}});vi.stubGlobal('document',{hidden:false});
    const sounds=await import('./interface-sounds');
    sounds.prepareSound({enabled:true,volume:0.2});expect(sounds.playSound('lesson')).toBe(true);expect(notes).toBe(3);
    sounds.configureSound({enabled:false,volume:0.2});expect(sounds.playSound('exercise')).toBe(false);
    sounds.configureSound({enabled:true,volume:0});expect(sounds.playSound('skill')).toBe(false);expect(notes).toBe(3);
  });
});

it('supports distinct real synth presets, event categories and a bounded voice count', async () => {
  const frequencies: number[] = [], types: string[] = [], ended: (() => void)[] = [];
  const gain = () => ({ gain: { value: 0, setTargetAtTime: vi.fn(), cancelScheduledValues: vi.fn(), setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, connect: vi.fn(), disconnect: vi.fn() });
  class Audio {
    state = 'running'; currentTime = 0; destination = {}; createGain = gain;
    createOscillator() {
      const node = { type: 'sine', frequency: { value: 0 }, connect: vi.fn(), disconnect: vi.fn(), onended: null as (() => void) | null,
        start: () => { frequencies.push(node.frequency.value); types.push(node.type); },
        stop: () => { ended.push(() => node.onended?.()); } };
      return node;
    }
  }
  vi.stubGlobal('AudioContext', Audio); vi.stubGlobal('navigator', { userActivation: { isActive: true } }); vi.stubGlobal('document', { hidden: false });
  const sounds = await import('./interface-sounds');
  await sounds.prepareSound({ enabled: true, volume: .5, preset: 'glass', learning: false, interactions: false });
  expect(sounds.playSound('exercise')).toBe(false); expect(sounds.playSound('tap')).toBe(false);
  expect(sounds.playSound('preview')).toBe(true); expect(frequencies[0]).toBe(660); expect(types[0]).toBe('sine');
  expect(sounds.playSound('preview')).toBe(true); expect(sounds.playSound('preview')).toBe(true);
  ended.splice(0).forEach(finish => finish());
  sounds.configureSound({ enabled: true, volume: .5, preset: 'arcade', learning: true, interactions: true });
  expect(sounds.playSound('preview')).toBe(true); expect(frequencies.at(-3)).toBe(330); expect(types.at(-1)).toBe('triangle');
  sounds.configureSound({ enabled: true, volume: 0, interactions: true }); expect(sounds.playSound('navigation')).toBe(false);
});

it('awaits an explicitly permitted suspended context before playing a preview', async () => {
  const resume = vi.fn();
  class Audio {
    state = 'suspended'; currentTime = 0; destination = {};
    async resume() { resume(); this.state = 'running'; }
    createGain() { return { gain: { value: 0, setTargetAtTime: vi.fn() }, connect: vi.fn() }; }
  }
  vi.stubGlobal('AudioContext', Audio); vi.stubGlobal('navigator', { userActivation: { isActive: true } }); vi.stubGlobal('document', { hidden: false });
  const sounds = await import('./interface-sounds');
  expect(await sounds.prepareSound({ enabled: true, volume: .3 })).toBe(true); expect(resume).toHaveBeenCalledOnce();
});

it('resets voice and tap clocks when a closed audio context is recreated', async () => {
  let current: { state: string; currentTime: number } | undefined;
  const gain = () => ({ gain: { value: 0, setTargetAtTime: vi.fn(), cancelScheduledValues: vi.fn(), setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, connect: vi.fn(), disconnect: vi.fn() });
  class Audio {
    state = 'running'; currentTime = 0; destination = {}; createGain = gain;
    constructor() { current = this; }
    createOscillator() { return { type: 'sine', frequency: { value: 0 }, connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn(), onended: null }; }
  }
  vi.stubGlobal('AudioContext', Audio); vi.stubGlobal('navigator', { userActivation: { isActive: true } }); vi.stubGlobal('document', { hidden: false });
  const sounds = await import('./interface-sounds'), preferences = { enabled: true, volume: .3, interactions: true };
  await sounds.prepareSound(preferences); current!.currentTime = 100;
  expect(sounds.playSound('tap')).toBe(true); current!.state = 'closed';
  await sounds.prepareSound(preferences); expect(current!.currentTime).toBe(0);
  expect(sounds.playSound('tap')).toBe(true);
});

it('prioritizes explicit preview and delays all replacement tones until the retiring voices are silent', async () => {
  const starts: number[] = [], stops: number[] = [], cancel = vi.fn();
  const gain = () => ({ gain: { value: .115, cancelScheduledValues: cancel, setTargetAtTime: vi.fn(), setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, connect: vi.fn(), disconnect: vi.fn() });
  class Audio {
    state = 'running'; currentTime = 0; destination = {}; createGain = gain;
    createOscillator() { return { type: 'sine', frequency: { value: 0 }, connect: vi.fn(), disconnect: vi.fn(), start: (at: number) => starts.push(at), stop: (at: number) => stops.push(at), onended: null }; }
  }
  vi.stubGlobal('AudioContext', Audio); vi.stubGlobal('navigator', { userActivation: { isActive: true } }); vi.stubGlobal('document', { hidden: false });
  const sounds = await import('./interface-sounds');
  await sounds.prepareSound({ enabled: true, volume: 1, learning: true, interactions: true });
  expect(sounds.playSound('preview')).toBe(true); expect(sounds.playSound('lesson')).toBe(true); expect(sounds.playSound('skill')).toBe(true);
  expect(sounds.playSound('toggle')).toBe(false);
  expect(sounds.playSound('preview')).toBe(true); expect(cancel).toHaveBeenCalledTimes(8);
  expect(stops.filter(at => at === .018)).toHaveLength(8);
  expect(starts.slice(8).every(at => at >= .018)).toBe(true);
  expect(sounds.playSound('selection')).toBe(true);
  expect(starts.slice(-2).every(at => at >= .018)).toBe(true);
});

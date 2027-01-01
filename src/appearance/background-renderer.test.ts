import { afterEach, expect, it, vi } from 'vitest';
import { drawBackground, dynamicBackgroundPalette, interpolateBackgroundPalette, startBackground, beginBackgroundWaves, type BackgroundOptions } from './background-renderer';
import type {PaletteWaves} from './palette-waves';
import { backgroundParticles, backgroundQuality } from './backgrounds';

afterEach(() => vi.unstubAllGlobals());
function environment() {
  const frames = new Map<number, FrameRequestCallback>(), timers = new Map<number, () => void>(); let nextId = 0;
  const mediaListeners = new Set<() => void>(), visibilityListeners = new Set<() => void>();
  const media = { matches: false, addEventListener: vi.fn((_event, callback) => mediaListeners.add(callback)), removeEventListener: vi.fn((_event, callback) => mediaListeners.delete(callback)) };
  const document = { hidden: false, addEventListener: vi.fn((_event, callback) => visibilityListeners.add(callback)), removeEventListener: vi.fn((_event, callback) => visibilityListeners.delete(callback)) };
  const gradient = { addColorStop: vi.fn() };
  const context = Object.fromEntries(['drawImage', 'clip', 'clearRect', 'fillRect', 'beginPath', 'moveTo', 'bezierCurveTo', 'lineTo', 'closePath', 'fill', 'stroke', 'save', 'restore', 'translate', 'rotate', 'ellipse', 'arc', 'setTransform'].map(name => [name, vi.fn()]));
  Object.assign(context, { createRadialGradient: vi.fn(() => gradient), createLinearGradient: vi.fn(() => gradient) });
  const canvas = { dataset: {} as Record<string, string>, width: 0, height: 0, getContext: () => context, getBoundingClientRect: () => ({ width: 1920, height: 1080 }) };
  const disconnect = vi.fn(); let resize = () => {};
  vi.stubGlobal('window', { devicePixelRatio: 3, matchMedia: () => media,
    setTimeout: (callback: () => void) => { timers.set(++nextId, callback); return nextId; },
    clearTimeout: (id: number) => timers.delete(id),
  });
  vi.stubGlobal('document', document);
  vi.stubGlobal('ResizeObserver', class { constructor(callback: () => void) { resize = callback; } observe() {} disconnect = disconnect; });
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { frames.set(++nextId, callback); return nextId; });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
  return { canvas: canvas as unknown as HTMLCanvasElement, context, gradient, frames, timers, media, document, disconnect,
    wake: () => { const pending = [...timers.values()]; timers.clear(); pending.forEach(callback => callback()); },
    flush: (time: number) => { const pending = [...frames.values()]; frames.clear(); pending.forEach(callback => callback(time)); },
    reduced: (value: boolean) => { media.matches = value; mediaListeners.forEach(callback => callback()); },
    hidden: (value: boolean) => { document.hidden = value; visibilityListeners.forEach(callback => callback()); },
    resized: () => resize(), listeners: () => mediaListeners.size + visibilityListeners.size };
}
const options: BackgroundOptions = { preset: 'flow', accent: '#c1ec87', theme: 'dark', motion: true, level: 'rich' };

it('derives stable, related background shades from neutral, primary, and intermediate accents', () => {
  for (const accent of ['#000000', '#ffffff', '#0000ef', '#00a652', '#e32636', '#f9ff00', '#6b43c6', '#37aeb8']) {
    const dark = dynamicBackgroundPalette(accent, 'dark');
    const light = dynamicBackgroundPalette(accent, 'light');
    expect(dynamicBackgroundPalette(accent, 'dark')).toBe(dark);
    expect(new Set(Object.values(dark).map(rgb => rgb.join(','))).size).toBeGreaterThanOrEqual(4);
    expect(Object.values(dark).flat().every(channel => channel >= 0 && channel <= 255)).toBe(true);
    expect(Object.values(light).flat().every(channel => channel >= 0 && channel <= 255)).toBe(true);
    expect(dark.base.join(',')).not.toBe(light.base.join(','));
  }
});

it('interpolates all five derived shades smoothly across neutral and saturated accents', () => {
  const pairs = [['#0000ef','#000000'],['#00a652','#000000'],['#000000','#ffffff'],['#e32636','#00a652'],['#f9ff00','#0000ef']] as const;
  for (const [fromAccent,toAccent] of pairs) {
    const from=dynamicBackgroundPalette(fromAccent,'dark'),to=dynamicBackgroundPalette(toAccent,'dark');
    const first=interpolateBackgroundPalette(from,to,0),middle=interpolateBackgroundPalette(from,to,.5),last=interpolateBackgroundPalette(from,to,1);
    expect(first).toBe(from);expect(last).toBe(to);
    for (const shade of ['base','cool','warm','glow','muted'] as const) {
      expect(middle[shade]).not.toEqual(from[shade]);
      expect(middle[shade]).not.toEqual(to[shade]);
      expect(middle[shade].every(channel=>Number.isFinite(channel)&&channel>=0&&channel<=255)).toBe(true);
    }
  }
});

it('retargets an in-flight canvas palette from its current frame and blends theme strength', () => {
  const current=environment(),live={...options,accent:'#0000ef',transitionDuration:520};
  const stop=startBackground(current.canvas,live),frameColor=()=>String(current.gradient.addColorStop.mock.calls.find(([position])=>position===0)?.[1]??'');
  const start=performance.now();current.flush(start);const blue=frameColor();
  live.accent='#000000';current.flush(start+17);current.gradient.addColorStop.mockClear();current.flush(start+277);const halfway=frameColor();
  expect(halfway).not.toBe(blue);
  live.accent='#00a652';live.theme='light';current.flush(start+294);current.gradient.addColorStop.mockClear();current.flush(start+554);const retargeted=frameColor();
  expect(retargeted).not.toBe(halfway);
  current.gradient.addColorStop.mockClear();current.flush(start+900);const settled=frameColor();
  expect(settled).not.toBe(retargeted);
  expect(settled).toContain(',0)');
  stop();
});

it('keeps the animated background lightweight on compact touch screens', () => {
  const phone = backgroundQuality(390, 844, 3, 'rich');
  const landscapePhone = backgroundQuality(915, 412, 3, 'rich', true);
  expect(phone.particleCount).toBeLessThanOrEqual(12);
  expect(landscapePhone.particleCount).toBeLessThanOrEqual(12);
  expect(phone.fps).toBe(60);
  expect(phone.pixelRatio).toBe(1.4);
  expect(Math.floor(390 * phone.pixelRatio) * Math.floor(844 * phone.pixelRatio)).toBeLessThanOrEqual(750_000);
  expect(landscapePhone.pixelRatio).toBe(1.4);
  expect(Math.floor(915 * landscapePhone.pixelRatio) * Math.floor(412 * landscapePhone.pixelRatio)).toBeLessThanOrEqual(750_000);
});

it('keeps one refresh-synced frame loop and stops/restarts on visibility and reduced motion', () => {
  const current = environment(), stop = startBackground(current.canvas, options);
  expect(current.frames.size).toBe(1); expect(current.canvas.dataset.animation).toBe('running');
  expect(current.canvas.width * current.canvas.height).toBeLessThanOrEqual(1_800_000);
  current.flush(100); const first = current.context.clearRect.mock.calls.length;
  expect(current.frames.size).toBe(1); expect(current.timers.size).toBe(0);
  current.flush(110); expect(current.context.clearRect).toHaveBeenCalledTimes(first);
  current.flush(117); expect(current.context.clearRect).toHaveBeenCalledTimes(first + 1);
  expect(current.frames.size).toBe(1); expect(current.timers.size).toBe(0);
  current.hidden(true); expect(current.frames.size).toBe(0); expect(current.timers.size).toBe(0); expect(current.canvas.dataset.animation).toBe('still');
  current.hidden(false); expect(current.frames.size).toBe(1);
  current.reduced(true); expect(current.frames.size).toBe(0);
  current.reduced(false); expect(current.frames.size).toBe(1);
  current.resized(); current.resized(); expect(current.frames.size).toBe(1);
  stop(); expect(current.frames.size).toBe(0); expect(current.listeners()).toBe(0); expect(current.disconnect).toHaveBeenCalledOnce();
  const paints = current.context.clearRect.mock.calls.length;
  current.resized(); current.flush(200); expect(current.frames.size).toBe(0); expect(current.context.clearRect).toHaveBeenCalledTimes(paints);
});

it('draws a still frame without scheduling work for off, minimal and clean preferences', () => {
  for (const patch of [{ motion: false }, { level: 'minimal' }, { preset: 'none' as const }]) {
    const current = environment(), stop = startBackground(current.canvas, { ...options, ...patch });
    expect(current.frames.size).toBe(0); expect(current.canvas.dataset.animation).toBe('still'); stop();
  }
});

it('animates the Android WebView wallpaper on the display refresh loop', () => {
  const current = environment(), root = { dataset: { platform: 'android-preview', motion: 'on', motionLevel: 'rich' } };
  Object.assign(current.document, { documentElement: root });
  vi.stubGlobal('MutationObserver', class { constructor(_callback: () => void) {} observe() {} disconnect() {} });
  const stop = startBackground(current.canvas, options);
  expect(current.canvas.dataset.animation).toBe('running');
  expect(current.frames.size).toBe(1);
  expect(current.timers.size).toBe(0);
  expect(current.context.clearRect).toHaveBeenCalledOnce();
  stop();
});

it('produces distinct geometry for each preset and clears decoration for the clean background', () => {
  for (const preset of ['flow', 'constellation', 'aurora', 'orbits', 'none'] as const) {
    const current = environment();
    drawBackground(current.context as unknown as CanvasRenderingContext2D, 1280, 800, 3, { ...options, preset }, backgroundParticles(32));
    expect(current.context.clearRect).toHaveBeenCalledOnce();
    if (preset === 'none') expect(current.context.arc).not.toHaveBeenCalled();
    if (preset === 'orbits') expect(current.context.ellipse).toHaveBeenCalledTimes(4);
    if (preset === 'constellation') expect(current.context.lineTo.mock.calls.length).toBeGreaterThan(0);
    if (preset === 'flow' || preset === 'aurora') expect(current.context.bezierCurveTo.mock.calls.length).toBeGreaterThan(0);
  }
});

it('draws fewer large decorative shapes on compact screens while keeping the same presets animated', () => {
  const compact = environment(), wide = environment();
  drawBackground(compact.context as unknown as CanvasRenderingContext2D, 390, 844, 3, options, backgroundParticles(16));
  drawBackground(wide.context as unknown as CanvasRenderingContext2D, 1280, 800, 3, options, backgroundParticles(52));
  expect(compact.context.createLinearGradient).toHaveBeenCalledTimes(3);
  expect(wide.context.createLinearGradient).toHaveBeenCalledTimes(4);
  expect(compact.context.bezierCurveTo).toHaveBeenCalledTimes(6);
  expect(wide.context.bezierCurveTo).toHaveBeenCalledTimes(9);

  const landscape = environment();
  drawBackground(landscape.context as unknown as CanvasRenderingContext2D, 915, 412, 3, options, backgroundParticles(22), true);
  expect(landscape.context.createLinearGradient).toHaveBeenCalledTimes(3);
  expect(landscape.context.bezierCurveTo).toHaveBeenCalledTimes(6);

  const compactAurora = environment(), wideAurora = environment();
  drawBackground(compactAurora.context as unknown as CanvasRenderingContext2D, 390, 844, 3, { ...options, preset: 'aurora' }, backgroundParticles(16));
  drawBackground(wideAurora.context as unknown as CanvasRenderingContext2D, 1280, 800, 3, { ...options, preset: 'aurora' }, backgroundParticles(52));
  expect(compactAurora.context.bezierCurveTo).toHaveBeenCalledTimes(4);
  expect(wideAurora.context.bezierCurveTo).toHaveBeenCalledTimes(10);
});

it('keeps animated flow ribbons narrow and subtle while preserving their motion geometry', () => {
  const current = environment();
  drawBackground(current.context as unknown as CanvasRenderingContext2D, 1280, 800, 3, { ...options, theme: 'light' }, backgroundParticles(24));
  const stops = current.context.createLinearGradient.mock.results.flatMap(result => result.value.addColorStop.mock.calls);
  const peakOpacity = Math.max(...stops.map(([, value]) => Number((value as string).match(/,([0-9.]+)\)$/)?.[1] ?? 0)));
  expect(peakOpacity).toBeCloseTo(.0744, 3);
  const ribbonWidths = current.context.lineTo.mock.calls.slice(0, 3).map(([_, bottom], index) => Number(bottom) - Number(current.context.bezierCurveTo.mock.calls[index * 3][5]));
  ribbonWidths.forEach(width => expect(width).toBeCloseTo(72, 4));
  expect(current.context.bezierCurveTo).toHaveBeenCalledTimes(9);
  expect(current.context.fill).toHaveBeenCalledTimes(32);
});

it('keeps aurora ribbons narrow and soft enough to avoid hard stacked bands', () => {
  const current = environment();
  drawBackground(current.context as unknown as CanvasRenderingContext2D, 1280, 800, 3, { ...options, preset: 'aurora' }, backgroundParticles(24));
  const stops = current.context.createLinearGradient.mock.results.flatMap(result => result.value.addColorStop.mock.calls);
  const peakOpacity = Math.max(...stops.map(([, value]) => Number((value as string).match(/,([0-9.]+)\)$/)?.[1] ?? 0)));
  expect(peakOpacity).toBeCloseTo(.13, 3);
  expect(current.context.bezierCurveTo).toHaveBeenCalledTimes(10);
});

it('also observes the shared appearance switch when changed through applyAppearance without remounting React', () => {
  const current = environment();
  const root = { dataset: { motion: 'on', motionLevel: 'rich' } };
  Object.assign(current.document, { documentElement: root });
  let appearanceChanged = () => {};
  const disconnected = vi.fn();
  vi.stubGlobal('MutationObserver', class { constructor(callback: () => void) { appearanceChanged = callback; } observe() {} disconnect = disconnected; });
  const stop = startBackground(current.canvas, options);
  expect(current.frames.size).toBe(1);
  root.dataset.motion = 'off'; appearanceChanged(); expect(current.frames.size).toBe(0);
  root.dataset.motion = 'on'; appearanceChanged(); expect(current.frames.size).toBe(1);
  root.dataset.motionLevel = 'minimal'; appearanceChanged(); expect(current.frames.size).toBe(0);
  stop(); expect(disconnected).toHaveBeenCalledOnce(); appearanceChanged(); expect(current.frames.size).toBe(0);
});

it('paces just the wallpaper while a native model is generating and restores it after completion', () => {
  const current = environment();
  let busy = true;
  Object.assign(current.document, { documentElement: { dataset: {}, hasAttribute: () => busy } });
  vi.stubGlobal('MutationObserver', class { observe() {} disconnect() {} });
  const stop = startBackground(current.canvas, options);
  current.flush(100);
  const before = current.context.clearRect.mock.calls.length;
  current.flush(117); expect(current.context.clearRect).toHaveBeenCalledTimes(before);
  current.flush(134); expect(current.context.clearRect).toHaveBeenCalledTimes(before + 1);
  expect(current.context.createRadialGradient).not.toHaveBeenCalled();
  busy = false;
  current.flush(151); expect(current.context.clearRect).toHaveBeenCalledTimes(before + 2);
  stop();
});

it('retains the running wallpaper phase when its live palette changes',()=>{
 const current=environment(),live={...options};let changed=()=>{};
 vi.stubGlobal('MutationObserver',class{constructor(callback:()=>void){changed=callback;}observe(){}disconnect(){}});
 const stop=startBackground(current.canvas,live);current.flush(100);current.flush(200);
 const curves=current.context.bezierCurveTo.mock.calls.slice(-9);
 live.accent='#8fe5e5';live.theme='light';changed();
 expect(current.context.bezierCurveTo.mock.calls.slice(-9)).toEqual(curves);expect(current.frames.size).toBe(1);
 current.flush(300);expect(current.context.bezierCurveTo.mock.calls.slice(-9)).not.toEqual(curves);stop();
});

it('reuses two palette buffers across 24 waves and retains one wallpaper clock',()=>{
 const current=environment(),value={...options},stop=startBackground(current.canvas,value);
 const buffers:typeof current.context[]=[],canvases:{width:number;height:number}[]=[];Object.assign(current.document,{createElement:vi.fn(()=>{const ink=Object.fromEntries(Object.keys(current.context).map(key=>[key,key.startsWith('create')?current.context[key]:vi.fn()]));buffers.push(ink);const canvas={width:0,height:0,getContext:()=>ink};canvases.push(canvas);return canvas;})});
 current.flush(100);const before=current.context.bezierCurveTo.mock.calls.slice(-9),width=current.canvas.width,height=current.canvas.height;
 const dark={key:'dark',options:{...value}},light={key:'light',options:{...value,theme:'light' as const,accent:'#ff0066'}},model:PaletteWaves={base:dark,waves:Array.from({length:24},(_,index)=>({paint:index%2?dark:light,x:200,y:200,radius:2000,start:performance.now(),duration:1200}))};
 const finish=beginBackgroundWaves(current.canvas,model);
 value.accent='#ff0066';value.theme='light';current.flush(150);
 expect(buffers).toHaveLength(4);expect(current.context.drawImage).toHaveBeenCalledTimes(2);
 expect(buffers[0].bezierCurveTo.mock.calls.slice(-9)).not.toEqual(before);expect(buffers[0].bezierCurveTo.mock.calls.slice(-9)).toEqual(buffers[2].bezierCurveTo.mock.calls.slice(-9));
 expect(current.canvas.width).toBe(width);expect(current.canvas.height).toBe(height);expect(current.frames.size).toBe(1);
 const curves=buffers[0].bezierCurveTo.mock.calls.slice(-9);current.flush(200);expect(buffers).toHaveLength(4);expect(buffers[0].bezierCurveTo.mock.calls.slice(-9)).not.toEqual(curves);
 const paints=current.context.clearRect.mock.calls.length;finish();expect(current.context.clearRect.mock.calls.length).toBe(paints+1);current.flush(250);expect(current.context.clearRect.mock.calls.length).toBe(paints+2);
 const finishAgain=beginBackgroundWaves(current.canvas,model);current.flush(300);expect(buffers).toHaveLength(4);finishAgain();stop();expect(canvases.every(canvas=>canvas.width===1&&canvas.height===1)).toBe(true);
});

it('paints the incoming mobile wallpaper in the first reveal frame without a second fade',()=>{
  const env=environment(), live={...options,transitionDuration:520};
  const root={dataset:{mobileReveal:'' as string|undefined}};
  Object.assign(env.document,{documentElement:root});
  vi.stubGlobal('MutationObserver',class {observe(){} disconnect(){}});
  const stop=startBackground(env.canvas,live);
  const color=()=>String(env.gradient.addColorStop.mock.calls.find(([at])=>at===0)?.[1]);
  const start=performance.now(),before=color();
  live.theme='light';env.gradient.addColorStop.mockClear();env.flush(start+100);
  const incoming=color();
  expect(incoming).not.toBe(before);
  root.dataset.mobileReveal=undefined;
  env.gradient.addColorStop.mockClear();env.flush(start+700);
  expect(color()).toBe(incoming);
  stop();
});

it('native reveal holds the wallpaper frame and resumes after the hardware clip',()=>{
  const env=environment(), root={dataset:{mobileReveal:'capture' as string|undefined}};
  Object.assign(env.document,{documentElement:root});
  vi.stubGlobal('MutationObserver',class {observe(){} disconnect(){}});
  const stop=startBackground(env.canvas,{...options});
  const start=performance.now();
  env.gradient.addColorStop.mockClear();
  env.flush(start+100);
  root.dataset.mobileReveal='playing';
  env.flush(start+250);
  expect(env.gradient.addColorStop).not.toHaveBeenCalled();
  root.dataset.mobileReveal=undefined;
  env.flush(start+480);
  expect(env.gradient.addColorStop).toHaveBeenCalled();
  stop();
});

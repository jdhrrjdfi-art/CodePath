import { afterEach, expect, it, vi } from 'vitest';
import { drawBackground, startBackground, type BackgroundOptions } from './background-renderer';
import { backgroundParticles, backgroundQuality } from './backgrounds';

afterEach(() => vi.unstubAllGlobals());
function environment() {
  const frames = new Map<number, FrameRequestCallback>(), timers = new Map<number, () => void>(); let nextId = 0;
  const mediaListeners = new Set<() => void>(), visibilityListeners = new Set<() => void>();
  const media = { matches: false, addEventListener: vi.fn((_event, callback) => mediaListeners.add(callback)), removeEventListener: vi.fn((_event, callback) => mediaListeners.delete(callback)) };
  const document = { hidden: false, addEventListener: vi.fn((_event, callback) => visibilityListeners.add(callback)), removeEventListener: vi.fn((_event, callback) => visibilityListeners.delete(callback)) };
  const gradient = { addColorStop: vi.fn() };
  const context = Object.fromEntries(['clearRect', 'fillRect', 'beginPath', 'moveTo', 'bezierCurveTo', 'lineTo', 'closePath', 'fill', 'stroke', 'save', 'restore', 'translate', 'rotate', 'ellipse', 'arc', 'setTransform'].map(name => [name, vi.fn()]));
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
  return { canvas: canvas as unknown as HTMLCanvasElement, context, frames, timers, media, document, disconnect,
    wake: () => { const pending = [...timers.values()]; timers.clear(); pending.forEach(callback => callback()); },
    flush: (time: number) => { const pending = [...frames.values()]; frames.clear(); pending.forEach(callback => callback(time)); },
    reduced: (value: boolean) => { media.matches = value; mediaListeners.forEach(callback => callback()); },
    hidden: (value: boolean) => { document.hidden = value; visibilityListeners.forEach(callback => callback()); },
    resized: () => resize(), listeners: () => mediaListeners.size + visibilityListeners.size };
}
const options: BackgroundOptions = { preset: 'flow', accent: '#c1ec87', theme: 'dark', motion: true, level: 'rich' };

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

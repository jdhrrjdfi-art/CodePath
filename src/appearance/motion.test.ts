import { afterEach, expect, it, vi } from 'vitest';
import { springStep, stopSurfaceMotion, surfaceMotion } from './motion';

it('keeps spring position and velocity continuous across frame rates and reversals', () => {
  const run = (fps: number) => {
    let position = 0, velocity = 0;
    for (const target of [14, -14, 0]) {
      for (let i = 0; i < fps / 10; i++) {
        const step = springStep(position - target, velocity, 1 / fps, 42, .88);
        position = target + step.offset;
        velocity = step.velocity;
      }
    }
    return { position, velocity };
  };
  const result = run(60);
  for (const fps of [30, 90, 120]) {
    expect(run(fps).position).toBeCloseTo(result.position, 8);
    expect(run(fps).velocity).toBeCloseTo(result.velocity, 8);
  }
  expect(Math.abs(result.position)).toBeLessThan(1);
});

afterEach(() => { stopSurfaceMotion(); vi.unstubAllGlobals(); });
function environment(level = 'rich', reduced = false, hidden = false) {
  const dataset = { motion: level === 'off' ? 'off' : 'on', motionLevel: level };
  vi.stubGlobal('document', { hidden, documentElement: {
    dataset,
    hasAttribute: (name: string) => name.startsWith('data-') &&
      Object.hasOwn(dataset, name.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())),
  } });
  vi.stubGlobal('matchMedia', () => ({ matches: reduced }));
  const animations: { cancel: ReturnType<typeof vi.fn>; id: string; finished: Promise<void> }[] = [];
  const animate = vi.fn(() => {
    const animation = { cancel: vi.fn(), id: '', finished: new Promise<void>(() => {}) };
    animations.push(animation); return animation;
  });
  return { element: { isConnected: true, animate, matches: () => false, querySelector: () => null } as unknown as Element, animate, animations };
}
it('uses different finite frames and durations for the three real event levels', () => {
  const durations = [];
  for (const level of ['minimal', 'standard', 'rich']) {
    const current = environment(level);
    surfaceMotion(current.element, 'page');
    const options = current.animate.mock.calls[0] as unknown as [Keyframe[], KeyframeAnimationOptions];
    durations.push(options[1].duration);
    expect(options[1].iterations).toBeUndefined();
    expect(current.animations[0].id).toBe('codepath-page');
  }
  expect(durations).toEqual([100, 360, 460]);
});
it('does not animate disabled, reduced-motion, hidden or disconnected surfaces', () => {
  for (const level of ['off', 'rich']) {
    const current = environment(level, level === 'rich');
    surfaceMotion(current.element, 'success'); expect(current.animate).not.toHaveBeenCalled();
  }
  const current = environment();
  Object.assign(current.element, { isConnected: false }); surfaceMotion(current.element, 'page');
  expect(current.animate).not.toHaveBeenCalled();
  const hidden = environment('rich', false, true); surfaceMotion(hidden.element, 'page');
  expect(hidden.animate).not.toHaveBeenCalled();
});
it('bounds pending effects and cancels all of them when motion is disabled', () => {
  const current = environment();
  for (let index = 0; index < 30; index++) surfaceMotion(current.element, 'result');
  expect(current.animations.filter(animation => !animation.cancel.mock.calls.length)).toHaveLength(24);
  stopSurfaceMotion(); expect(current.animations.every(animation => animation.cancel.mock.calls.length === 1)).toBe(true);
});
it('does not transform iframe, Monaco or workspace hit-test containers', () => {
  const current = environment();
  Object.assign(current.element, { querySelector: () => ({ tagName: 'IFRAME' }) });
  surfaceMotion(current.element, 'result');
  const [frames] = current.animate.mock.calls[0] as unknown as [Keyframe[]];
  expect(frames.every(frame => frame.transform === undefined && frame.filter === undefined)).toBe(true);
  expect(frames.map(frame => frame.opacity)).toEqual([1, 1]);
});

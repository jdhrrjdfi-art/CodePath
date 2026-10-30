import { expect, it } from 'vitest';
import { appearanceSettings } from './settings';
import { backgroundParticles, backgroundPreset, backgroundPresets, backgroundQuality, particlePosition } from './backgrounds';

it('normalizes old and invalid background preferences without changing other appearance choices', () => {
  expect(appearanceSettings().background).toBe('flow');
  for (const value of [undefined, null, '__proto__', 'constructor', 'url(https://example.test)', 42]) expect(backgroundPreset(value)).toBe('flow');
  for (const background of Object.keys(backgroundPresets)) expect(backgroundPreset(background)).toBe(background);
  expect(appearanceSettings({ accent: 'violet', motion: false, background: 'orbits' })).toMatchObject({ accent: 'violet', motion: false, background: 'orbits' });
});

it('bounds particle work and canvas pixels on mobile, desktop and high-DPI screens', () => {
  for (const [width, height, dpr] of [[390, 844, 3], [1920, 1080, 2], [7680, 4320, 4]]) {
    const quality = backgroundQuality(width, height, dpr, 'rich');
    expect(width * height * quality.pixelRatio ** 2).toBeLessThanOrEqual(1_800_001);
    expect(quality.particleCount).toBeLessThanOrEqual(72);
    expect(quality.fps).toBeLessThanOrEqual(30);
  }
  expect(backgroundQuality(390, 844, 3, 'rich').particleCount).toBeLessThan(backgroundQuality(1920, 1080, 1, 'rich').particleCount);
  expect(backgroundQuality(1920, 1080, 1, 'minimal').particleCount).toBe(20);
});

it('has deterministic finite particles that actually change position while staying inside the canvas', () => {
  const particles = backgroundParticles(72);
  expect(particles).toEqual(backgroundParticles(72));
  expect(particlePosition(particles[0], 0, 1440, 900)).not.toEqual(particlePosition(particles[0], 4, 1440, 900));
  for (const time of [0, 10, 100_000]) for (const particle of particles) {
    const position = particlePosition(particle, time, 390, 844);
    expect(position.x).toBeGreaterThanOrEqual(0); expect(position.x).toBeLessThan(390);
    expect(position.y).toBeGreaterThanOrEqual(0); expect(position.y).toBeLessThan(844);
    expect(Number.isFinite(position.x + position.y)).toBe(true);
  }
});

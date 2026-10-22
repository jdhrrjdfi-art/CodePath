export const backgroundPresets = {
  flow: { title: 'Живой поток', description: 'Плавные ленты света и плывущие частицы.' },
  constellation: { title: 'Созвездия', description: 'Частицы соединяются в меняющиеся узоры.' },
  aurora: { title: 'Сияние', description: 'Мягкие волны цвета и световая пыль.' },
  orbits: { title: 'Орбиты', description: 'Абстрактные дуги и движущиеся спутники.' },
  none: { title: 'Чистый', description: 'Ровный фон без частиц и декора.' },
} as const;
export type BackgroundPreset = keyof typeof backgroundPresets;

export function backgroundPreset(input: unknown): BackgroundPreset {
  return typeof input === 'string' && Object.hasOwn(backgroundPresets, input) ? input as BackgroundPreset : 'flow';
}

export function backgroundQuality(width: number, height: number, dpr: number, level: string) {
  const compact = width < 760;
  return {
    particleCount: level === 'minimal' ? 20 : compact ? 32 : level === 'rich' ? 72 : 52,
    pixelRatio: Math.min(Math.max(1, dpr || 1), 1.5, Math.sqrt(1_800_000 / Math.max(1, width * height))),
    fps: level === 'rich' ? 30 : 24,
  };
}

export interface BackgroundParticle { x: number; y: number; speed: number; radius: number; phase: number }
export function backgroundParticles(count: number): BackgroundParticle[] {
  let seed = 1847;
  const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  return Array.from({ length: count }, () => ({ x: random(), y: random(), speed: .008 + random() * .018, radius: .8 + random() * 1.6, phase: random() * Math.PI * 2 }));
}

export function particlePosition(particle: BackgroundParticle, time: number, width: number, height: number) {
  return {
    x: ((particle.x + time * particle.speed * .28) % 1) * width,
    y: ((particle.y - time * particle.speed * .15 + Math.sin(time * .25 + particle.phase) * .025) % 1 + 1) % 1 * height,
  };
}

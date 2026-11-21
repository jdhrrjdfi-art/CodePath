import { t } from "../i18n/locale";
export const backgroundPresets = {
  flow: { get title() { return t("Живой поток"); }, get description() { return t("Плавные ленты света и плывущие частицы."); } },
  constellation: { get title() { return t("Созвездия"); }, get description() { return t("Частицы соединяются в меняющиеся узоры."); } },
  aurora: { get title() { return t("Сияние"); }, get description() { return t("Мягкие волны цвета и световая пыль."); } },
  orbits: { get title() { return t("Орбиты"); }, get description() { return t("Абстрактные дуги и движущиеся спутники."); } },
  none: { get title() { return t("Чистый"); }, get description() { return t("Ровный фон без частиц и декора."); } },
} as const;
export type BackgroundPreset = keyof typeof backgroundPresets;

export function backgroundPreset(input: unknown): BackgroundPreset {
  return typeof input === 'string' && Object.hasOwn(backgroundPresets, input) ? input as BackgroundPreset : 'flow';
}

export function backgroundQuality(width: number, height: number, dpr: number, level: string, compact = width < 760) {
  return {
    particleCount: compact ? level === 'minimal' ? 6 : level === 'rich' ? 12 : 9 : level === 'minimal' ? 20 : level === 'rich' ? 72 : 52,
    pixelRatio: Math.min(Math.max(1, dpr || 1), compact ? 1.4 : 1.5, Math.sqrt((compact ? 750_000 : 1_800_000) / Math.max(1, width * height))),
    // Let requestAnimationFrame follow the device refresh rate. The former
    // mobile 20fps cap made the animated wallpaper visibly judder.
    fps: 60,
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

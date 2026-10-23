export interface SoundTimbre {
  title: string;
  description: string;
  family: 'felt' | 'glass' | 'micro' | 'velvet' | 'ceramic' | 'water' | 'wood' | 'paper' | 'air' | 'deep' | 'stone' | 'fabric';
  cutoff: number;
  noise: number;
  body: number;
  modes: readonly number[];
  damping: number;
  length: number;
}

// Saved IDs remain valid; each material has its own excitation and damping.
export const soundPresets = {
  soft: { title: 'Мягкое касание', description: 'Приглушённый контакт с мягкой поверхностью, без нот.', family: 'felt', cutoff: 820, noise: 1, body: .12, modes: [190, 470], damping: 95, length: 1 },
  glass: { title: 'Матовое стекло', description: 'Короткий шорох и сухой стеклянный контакт без звона.', family: 'glass', cutoff: 2100, noise: .75, body: .24, modes: [910, 1730, 2570], damping: 155, length: .85 },
  arcade: { title: 'Микроклик', description: 'Собранный тихий щелчок маленького механизма, без писка.', family: 'micro', cutoff: 1300, noise: .95, body: .08, modes: [510], damping: 170, length: .65 },
  velvet: { title: 'Бархат', description: 'Плотное мягкое касание с очень коротким низким хвостом.', family: 'velvet', cutoff: 420, noise: 1.2, body: .09, modes: [140, 310], damping: 85, length: 1.15 },
  pearl: { title: 'Фарфор', description: 'Округлый керамический контакт с приглушённой поверхностью.', family: 'ceramic', cutoff: 1550, noise: .55, body: .32, modes: [610, 1370, 2210], damping: 125, length: .9 },
  dew: { title: 'Капля', description: 'Короткий водяной пузырёк и лёгкий воздушный след.', family: 'water', cutoff: 1100, noise: .55, body: .3, modes: [480, 1130], damping: 65, length: 1.1 },
  bamboo: { title: 'Дерево', description: 'Сухое негромкое постукивание по дереву, без музыкального тона.', family: 'wood', cutoff: 1300, noise: .5, body: .38, modes: [330, 790, 1460], damping: 145, length: .8 },
  piano: { title: 'Бумага', description: 'Небольшой бумажный шорох с мягким краем.', family: 'paper', cutoff: 1700, noise: 1.5, body: 0, modes: [], damping: 160, length: 1.1 },
  aurora: { title: 'Воздух', description: 'Тихий короткий вздох воздуха, без протяжного синтезатора.', family: 'air', cutoff: 950, noise: 1.3, body: 0, modes: [], damping: 160, length: 1.2 },
  cosmos: { title: 'Глубокое касание', description: 'Мягкий низкий контакт без гула и долгого резонанса.', family: 'deep', cutoff: 520, noise: .65, body: .25, modes: [115, 245], damping: 110, length: .95 },
  marimba: { title: 'Камень', description: 'Короткая шероховатая фактура с плотным затуханием.', family: 'stone', cutoff: 1850, noise: .85, body: .22, modes: [420, 1030, 1870], damping: 180, length: .75 },
  lofi: { title: 'Ткань', description: 'Рассеянный шорох ткани — мягкий и неброский.', family: 'fabric', cutoff: 650, noise: 1.6, body: 0, modes: [], damping: 120, length: 1.05 },
} as const satisfies Record<string, SoundTimbre>;
export type SoundPreset = keyof typeof soundPresets;
export function soundPreset(input: unknown): SoundPreset {
  return typeof input === 'string' && Object.hasOwn(soundPresets, input) ? input as SoundPreset : 'soft';
}

export interface SoundTimbre {
  title: string;
  description: string;
  wave: 'sine' | 'triangle';
  pitch: number;
  attack: number;
  interactionDuration: number;
  duration: number;
  spacing: number;
  peak: number;
  harmonics?: readonly number[];
}

export const soundPresets = {
  soft: { title: 'Мягкий', description: 'Тёплые округлые ноты и спокойное затухание.', wave: 'sine', pitch: 1, attack: .026, interactionDuration: .22, duration: .4, spacing: .09, peak: .1 },
  glass: { title: 'Стеклянный', description: 'Лёгкий звон без резкого удара, с мягким послезвучием.', wave: 'sine', pitch: 1.5, attack: .028, interactionDuration: .27, duration: .48, spacing: .095, peak: .088 },
  arcade: { title: 'Игровой', description: 'Дружелюбные игровые нотки без колкого писка.', wave: 'triangle', pitch: .75, attack: .022, interactionDuration: .19, duration: .32, spacing: .075, peak: .085 },
  velvet: { title: 'Бархат', description: 'Низкий, обволакивающий и очень мягкий отклик.', wave: 'sine', pitch: .625, attack: .042, interactionDuration: .3, duration: .52, spacing: .105, peak: .105, harmonics: [1, .06, .02] },
  pearl: { title: 'Жемчужный', description: 'Округлый светлый тон с деликатным мерцанием.', wave: 'sine', pitch: 1.125, attack: .03, interactionDuration: .24, duration: .44, spacing: .085, peak: .095, harmonics: [1, .18, .06, .02] },
  dew: { title: 'Роса', description: 'Невесомые водяные капли с плавным растворением.', wave: 'sine', pitch: 1.25, attack: .024, interactionDuration: .25, duration: .46, spacing: .11, peak: .09, harmonics: [1, 0, .07] },
  bamboo: { title: 'Бамбук', description: 'Тихий деревянный отклик, короткий и собранный.', wave: 'sine', pitch: .75, attack: .018, interactionDuration: .17, duration: .28, spacing: .07, peak: .1, harmonics: [1, .22, .08, .025] },
  piano: { title: 'Камерный', description: 'Мягкий фортепианный оттенок для спокойной работы.', wave: 'sine', pitch: .875, attack: .022, interactionDuration: .26, duration: .48, spacing: .1, peak: .095, harmonics: [1, .4, .14, .05, .015] },
  aurora: { title: 'Сияние', description: 'Воздушные протяжные ноты, без резких переходов.', wave: 'sine', pitch: 1, attack: .048, interactionDuration: .34, duration: .6, spacing: .12, peak: .085, harmonics: [1, .08, .025] },
  cosmos: { title: 'Орбита', description: 'Глубокий спокойный синтезатор с мягким хвостом.', wave: 'sine', pitch: .5, attack: .038, interactionDuration: .3, duration: .54, spacing: .11, peak: .105, harmonics: [1, 0, .2, .04] },
  marimba: { title: 'Маримба', description: 'Уютные деревянные переливы с округлой атакой.', wave: 'sine', pitch: 1, attack: .02, interactionDuration: .2, duration: .36, spacing: .08, peak: .095, harmonics: [1, 0, .24, 0, .08] },
  lofi: { title: 'Лоу-фай', description: 'Приглушённый ретро-тон — тёплый, мягкий и ненавязчивый.', wave: 'triangle', pitch: .625, attack: .034, interactionDuration: .26, duration: .44, spacing: .095, peak: .085 },
} as const satisfies Record<string, SoundTimbre>;

export type SoundPreset = keyof typeof soundPresets;

export function soundPreset(input: unknown): SoundPreset {
  return typeof input === 'string' && Object.hasOwn(soundPresets, input) ? input as SoundPreset : 'soft';
}

import { t } from "../i18n/locale";
export interface SoundTimbre {
  title: string;
  description: string;
  family: 'felt' | 'glass' | 'micro' | 'velvet' | 'ceramic' | 'water' | 'wood' | 'paper' | 'air' | 'deep' | 'stone' | 'fabric';
  frequency: number;
  harmonics: readonly number[];
  attack: number;
  decay: number;
  length: number;
  minimum: number;
  sweep: number;
}

export const soundPresets = {
  soft: { get title() { return t("Мягкое касание"); }, get description() { return t("Чистый округлый отклик без шороха и стука."); }, family: 'felt', frequency: 440, harmonics: [1, 0.18, 0.03], attack: 0.008, decay: 3.2, length: 1, minimum: 0.075, sweep: -0.035 },
  glass: { get title() { return t("Кристалл"); }, get description() { return t("Светлый деликатный сигнал с прозрачным послезвучием."); }, family: 'glass', frequency: 880, harmonics: [1, 0.12, 0.04], attack: 0.009, decay: 2.6, length: 0.95, minimum: 0.095, sweep: 0.01 },
  arcade: { get title() { return t("Микроклик"); }, get description() { return t("Короткое электронное подтверждение без механического хруста."); }, family: 'micro', frequency: 730, harmonics: [1, 0.28, 0.04], attack: 0.0035, decay: 8, length: 0.65, minimum: 0.04, sweep: -0.08 },
  velvet: { get title() { return t("Бархат"); }, get description() { return t("Тёплый низкий тон с плавным появлением."); }, family: 'velvet', frequency: 290, harmonics: [1, 0.32, 0.06], attack: 0.016, decay: 2.4, length: 1.2, minimum: 0.115, sweep: -0.03 },
  pearl: { get title() { return t("Жемчуг"); }, get description() { return t("Нежный округлый сигнал, ясный и ненавязчивый."); }, family: 'ceramic', frequency: 640, harmonics: [1, 0.22, 0.08], attack: 0.01, decay: 3.5, length: 1, minimum: 0.09, sweep: -0.02 },
  dew: { get title() { return t("Искра"); }, get description() { return t("Лёгкий восходящий отклик с мягким окончанием."); }, family: 'water', frequency: 580, harmonics: [1, 0.08], attack: 0.008, decay: 2.8, length: 1.1, minimum: 0.12, sweep: 0.14 },
  bamboo: { get title() { return t("Импульс"); }, get description() { return t("Тёплый сигнал действия без деревянного стука."); }, family: 'wood', frequency: 380, harmonics: [1, 0.48, 0.12], attack: 0.005, decay: 5.5, length: 0.8, minimum: 0.07, sweep: -0.06 },
  piano: { get title() { return t("Клавиши"); }, get description() { return t("Короткий клавишный оттенок без бумажного шороха."); }, family: 'paper', frequency: 520, harmonics: [1, 0.35, 0.14, 0.04], attack: 0.007, decay: 3.7, length: 1.05, minimum: 0.12, sweep: -0.015 },
  aurora: { get title() { return t("Сияние"); }, get description() { return t("Воздушный чистый тон, плавный и светлый."); }, family: 'air', frequency: 720, harmonics: [1, 0.05, 0.02], attack: 0.022, decay: 1.8, length: 1.2, minimum: 0.14, sweep: 0.025 },
  cosmos: { get title() { return t("Глубина"); }, get description() { return t("Низкий отклик с ясной тёплой серединой."); }, family: 'deep', frequency: 230, harmonics: [1, 0.5, 0.12], attack: 0.009, decay: 3.6, length: 0.95, minimum: 0.11, sweep: -0.045 },
  marimba: { get title() { return t("Пульс"); }, get description() { return t("Упругий мягкий сигнал без ударов по камню."); }, family: 'stone', frequency: 460, harmonics: [1, 0.16, 0.08], attack: 0.006, decay: 3.8, length: 0.85, minimum: 0.07, sweep: 0.075 },
  lofi: { get title() { return t("Лоу-фай"); }, get description() { return t("Приглушённый ретро-тон без шума и потрескивания."); }, family: 'fabric', frequency: 340, harmonics: [1, 0, 0.11, 0, 0.025], attack: 0.014, decay: 2.7, length: 1.05, minimum: 0.13, sweep: -0.025 },
  sunrise: { get title() { return t("Рассвет"); }, get description() { return t("Светлый мажорный характер и округлый чистый тембр."); }, family: 'ceramic', frequency: 554.37, harmonics: [1, .26, .07, .025], attack: .012, decay: 2.2, length: 1.12, minimum: .09, sweep: .035 },
  playful: { get title() { return t("Игривый"); }, get description() { return t("Упругие живые сигналы, более быстрые и яркие."); }, family: 'micro', frequency: 660, harmonics: [1, .45, .18, .04], attack: .005, decay: 4.2, length: .85, minimum: .055, sweep: .09 },
  bell: { get title() { return t("Колокольчик"); }, get description() { return t("Высокие чистые переливы с мягким длинным окончанием."); }, family: 'glass', frequency: 988, harmonics: [1, .04, .16, .025], attack: .008, decay: 1.6, length: 1.18, minimum: .12, sweep: -.005 },
  neon: { get title() { return t("Неон"); }, get description() { return t("Современный электронный тембр с выразительным движением высоты."); }, family: 'water', frequency: 740, harmonics: [1, .32, .12, .06], attack: .006, decay: 3, length: 1, minimum: .08, sweep: .22 },
  keys: { get title() { return t("Пиано"); }, get description() { return t("Тёплые клавишные созвучия с затухающими обертонами."); }, family: 'paper', frequency: 392, harmonics: [1, .48, .24, .1, .035], attack: .006, decay: 3.4, length: 1.2, minimum: .11, sweep: 0 },
  cloud: { get title() { return t("Облако"); }, get description() { return t("Воздушное плавное звучание без шипения и резких атак."); }, family: 'air', frequency: 494, harmonics: [1, .07, .015], attack: .032, decay: 1.2, length: 1.25, minimum: .15, sweep: .02 },
  sparkle: { get title() { return t("Искристый"); }, get description() { return t("Яркие радостные отклики с лёгкими верхними обертонами."); }, family: 'glass', frequency: 830.61, harmonics: [1, .2, .1, .06], attack: .007, decay: 2.4, length: .95, minimum: .085, sweep: .07 },
  warm: { get title() { return t("Тёплый синт"); }, get description() { return t("Насыщенный мягкий синтезатор, низкий и собранный."); }, family: 'velvet', frequency: 330, harmonics: [1, .55, .2, .065], attack: .014, decay: 2, length: 1.1, minimum: .1, sweep: -.06 },
} as const satisfies Record<string, SoundTimbre>;
export type SoundPreset = keyof typeof soundPresets;
export function soundPreset(input: unknown): SoundPreset {
  return typeof input === 'string' && Object.hasOwn(soundPresets, input) ? input as SoundPreset : 'soft';
}

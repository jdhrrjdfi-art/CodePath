import { t } from "../i18n/locale";
import { typographyPreferences, typographyTokens, type TypographyPreferences } from './typography';
import {restoreCustomFont} from './custom-font';
import { backgroundPreset, type BackgroundPreset } from './backgrounds';
import { motionStyle, motionSpeed, motionTiming, type MotionStyle, type MotionSpeed } from './motion-presets';
import { soundPreset, type SoundPreset } from '../audio/sound-presets';
import { typingStyle, type TypingStyle } from './typing-presets';
export type { SoundPreset } from '../audio/sound-presets';

export type AccentColor = keyof typeof accentPalettes;
export type MotionLevel = 'minimal' | 'standard' | 'rich';
export interface SoundPreferences { enabled: boolean; volume: number; preset?: SoundPreset; learning?: boolean; interactions?: boolean }
export interface AppearanceSettings {
  version: 1;
  accent: AccentColor;
  holiday?: boolean;
  snow?: boolean;
  motion: boolean;
  motionLevel: MotionLevel;
  motionStyle?: MotionStyle;
  motionSpeed?: MotionSpeed;
  background?: BackgroundPreset;
  typingStyle?: TypingStyle;
  typingSpeed?: MotionSpeed;
  typography: TypographyPreferences;
  sounds: SoundPreferences;
}
export const accentPalettes = {
  sage: { get title() { return t("Шалфей"); }, hue: 100, dark: ['#c1ec87', '#1b2a16', '#202f22', '#19241c'], light: ['#267044', '#ffffff', '#e9f3ec', '#f7faf8'] },
  sky: { get title() { return t("Небо"); }, hue: 205, dark: ['#92cfff', '#102b3f', '#1c2830', '#192229'], light: ['#1c5f8a', '#f6fbff', '#e1edf5', '#ebf1f5'] },
  violet: { get title() { return t("Ирис"); }, hue: 270, dark: ['#d2b8ff', '#302044', '#292233', '#211c2a'], light: ['#684294', '#fcf7ff', '#eee5f5', '#f3eef7'] },
  amber: { get title() { return t("Янтарь"); }, hue: 40, dark: ['#f2ce82', '#342810', '#302b20', '#262319'], light: ['#805514', '#fffbef', '#f1e9d8', '#f5f0e6'] },
  rose: { get title() { return t("Роза"); }, hue: 340, dark: ['#ffb5c5', '#391d25', '#302127', '#261a20'], light: ['#923e56', '#fff7f9', '#f5e2e9', '#f7edf1'] },
  cyan: { get title() { return t("Лагуна"); }, hue: 180, dark: ['#8fe5e5', '#103132', '#1c2c2d', '#172426'], light: ['#176868', '#f4ffff', '#dcefee', '#eaf5f4'] },
  indigo: { get title() { return t("Индиго"); }, hue: 235, dark: ['#bec7ff', '#202346', '#22273b', '#1b2030'], light: ['#494b9b', '#fafaff', '#e4e5f7', '#eeeef8'] },
  orange: { get title() { return t("Персик"); }, hue: 23, dark: ['#ffbd91', '#382315', '#30261e', '#261e19'], light: ['#8b461c', '#fff9f4', '#f4e5d9', '#f8efe7'] },
  white: { get title() { return t("Жемчуг"); }, hue: 0, dark: ['#f5f5f5', '#161616', '#242424', '#1b1b1b'], light: ['#292929', '#ffffff', '#e7e7e7', '#f0f0f0'] },
};
export function soundPreferences(input?: Partial<SoundPreferences>): Required<SoundPreferences> {
  return {
    enabled: input?.enabled !== false,
    volume: typeof input?.volume === 'number' && Number.isFinite(input.volume) ? Math.max(0, Math.min(1, input.volume)) : 0.35,
    preset: soundPreset(input?.preset),
    learning: input?.learning !== false,
    interactions: input?.interactions !== false,
  };
}
export function appearanceSettings(input?: Partial<AppearanceSettings>): AppearanceSettings & { background: BackgroundPreset; motionStyle: MotionStyle; motionSpeed: MotionSpeed; typingStyle: TypingStyle; typingSpeed: MotionSpeed } {
  return {
    version: 1,
    accent: input?.accent && Object.hasOwn(accentPalettes, input.accent) ? input.accent : 'sage',
    holiday: input?.holiday === true,
    snow: input?.snow === true,
    motion: typeof input?.motion === 'boolean' ? input.motion : true,
    motionLevel: 'rich',
    motionStyle: motionStyle(input?.motionStyle),
    motionSpeed: motionSpeed(input?.motionSpeed),
    background: backgroundPreset(input?.background),
    typingStyle: typingStyle(input?.typingStyle),
    typingSpeed: motionSpeed(input?.typingSpeed ?? input?.motionSpeed),
    typography: typographyPreferences(input?.typography),
    sounds: soundPreferences(input?.sounds),
  };
}
function tint(hue: number, saturation: number, lightness: number) {
  const normalizedLightness = lightness / 100;
  const amplitude = saturation / 100 * Math.min(normalizedLightness, 1 - normalizedLightness);
  const channel = (offset: number) => {
    const phase = (offset + hue / 30) % 12;
    const value = normalizedLightness - amplitude * Math.max(-1, Math.min(phase - 3, 9 - phase, 1));
    return Math.round(255 * value).toString(16).padStart(2, '0');
  };
  return '#' + channel(0) + channel(8) + channel(4);
}
export function appearanceTokens(theme: 'dark' | 'light', accent: AccentColor, holiday = false) {
  const palette = accentPalettes[accent], [color, text, hero, end] = palette[theme], dark = theme === 'dark';
  const shade = (saturation: number, lightness: number) => tint(palette.hue, accent === 'white' ? 0 : saturation, lightness);
  return {
    '--accent': color, '--accent-text': text, '--accent-soft': color + '14',
    '--hero': holiday ? dark ? '#253650' : '#e1eefc' : hero,
    '--hero-end': holiday ? dark ? '#322540' : '#f7e9f0' : end, '--accent-selection': color + '55',
    '--bg': shade(dark ? 14 : 8, dark ? 8 : 89),
    '--sidebar': shade(dark ? 16 : 7, dark ? 6.5 : 87),
    '--panel': dark ? shade(13, 11) : shade(7, 83),
    '--surface': dark ? shade(13, 11) : shade(7, 86),
    '--panel-hover': shade(dark ? 17 : 7, dark ? 15 : 81),
    '--text': shade(dark ? 12 : 4, dark ? 94 : 18),
    '--muted': shade(dark ? 10 : 4, dark ? 69 : 30),
    '--quiet': shade(dark ? 10 : 4, dark ? 65 : 33),
    '--error':dark?'#f0a598':'#96392d',
    '--border': shade(dark ? 13 : 15, dark ? 22 : 71),
    '--editor': dark ? shade(14, 8.5) : shade(6, 90),
    '--shadow': dark ? '0 12px 45px #00000024' : '0 12px 38px #25395612',
  };
}
export function resolvedTheme(theme: 'dark' | 'light' | 'system'): 'dark' | 'light' {
  return theme === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : theme;
}
export function applyAppearance(preference: 'dark' | 'light' | 'system', input: AppearanceSettings | undefined, reducedMotion: boolean) {
  const theme = resolvedTheme(preference);
  const value = appearanceSettings(input), root = document.documentElement;
  if(value.typography.font==='custom')void restoreCustomFont();
  const paletteChanged = root.dataset.theme !== theme || root.dataset.accent !== value.accent || root.dataset.holiday !== "false";
  root.dataset.theme = theme; root.dataset.accent = value.accent;
  root.dataset.background = value.background;
  root.dataset.holiday = "false";
  root.dataset.typingStyle = value.typingStyle;
  root.dataset.typingSpeed = value.typingSpeed;
  root.dataset.motion = !value.motion || reducedMotion ? 'off' : 'on';
  root.dataset.motionLevel = !value.motion || reducedMotion ? 'off' : value.motionLevel;
  root.dataset.motionStyle = value.motionStyle; root.dataset.motionSpeed = value.motionSpeed;
  root.dataset.interfaceFont = value.typography.font;
  const palette = appearanceTokens(theme, value.accent);
  for (const [key, color] of Object.entries({ ...palette, ...typographyTokens(value.typography) })) root.style.setProperty(key, color);
  const timing = motionTiming(value.motionLevel, value.motionStyle, value.motionSpeed);
  root.style.setProperty('--enter-duration', timing.duration + 'ms');
  root.style.setProperty('--surface-duration', timing.duration + 'ms');
  root.style.setProperty('--ease-surface', timing.easing);
  root.style.setProperty('--surface-distance', timing.minimal ? '0px' : timing.rich ? '6px' : '4px');
  const canvas = palette['--bg'];
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', canvas);
  if (paletteChanged || !root.dataset.canvasReady) {
    root.dataset.canvasReady = 'true';
    try {
      localStorage.setItem('codepath.startup-canvas', canvas);
      localStorage.setItem('codepath.startup-accent', palette['--accent']);
      localStorage.setItem('codepath.startup-text', palette['--text']);
      localStorage.setItem('codepath.startup-scheme', theme);
    } catch { /* Storage can be disabled. */ }
    (globalThis as typeof globalThis & { CodePathCanvas?: { postMessage: (color: string) => void } }).CodePathCanvas?.postMessage(canvas);
  (globalThis as typeof globalThis & { CodePathAppIcon?: { postMessage: (choice: string) => void } }).CodePathAppIcon?.postMessage(value.accent + '|' + theme);
  }
  if (paletteChanged && !root.dataset.paletteTransition && typeof CSSTransition !== 'undefined') {
    for (const animation of root.getAnimations({ subtree: true })) {
      if (animation instanceof CSSTransition && /color|^(fill|stroke)$/.test(animation.transitionProperty)) animation.finish();
    }
  }
}

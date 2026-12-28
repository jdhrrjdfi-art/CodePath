import { applyGlass, glassSettings, type Glass } from './glass';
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
  customAccent?: string;
  holiday?: boolean;
  snow?: boolean;
  glass?: Glass;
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
    ...(typeof input?.customAccent === 'string' && /^#[0-9a-f]{6}$/i.test(input.customAccent) ? { customAccent: input.customAccent } : {}),
    holiday: input?.holiday === true,
    snow: input?.snow === true,
    glass: glassSettings(input?.glass),
    motion: typeof input?.motion === 'boolean' ? input.motion : true,
    motionLevel: 'rich',
    motionStyle: motionStyle(input?.motionStyle),
    motionSpeed: motionSpeed(input?.motionSpeed),
    background: backgroundPreset(input?.background),
    typingStyle: typingStyle(input?.typingStyle),
    typingSpeed: motionSpeed(input?.typingSpeed ?? input?.motionSpeed),
    typography: typographyPreferences(input?.typography),
    sounds: { ...soundPreferences(input?.sounds), enabled: false },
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
function mixHex(first: string, second: string, firstWeight: number) {
  const channels = [first, second].map(hex => hex.slice(1).match(/../g)!.map(part => parseInt(part, 16)));
  return '#' + channels[0].map((channel, index) => Math.round(channel * firstWeight + channels[1][index] * (1 - firstWeight)).toString(16).padStart(2, '0')).join('');
}
function customColor(hex?: string) {
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return undefined;
  const [r, g, b] = hex.slice(1).match(/../g)!.map(part => parseInt(part, 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), delta = max - min;
  let hue = 0;
  if (delta) hue = max === r ? 60 * (((g - b) / delta) % 6) : max === g ? 60 * ((b - r) / delta + 2) : 60 * ((r - g) / delta + 4);
  const lightness = (max + min) / 2;
  // HSL saturation alone is 100% even for #feffff. Weight near-white
  // colours by their actual chroma so a single RGB step cannot recolour the UI.
  const saturation = delta === 0 ? 0 : Math.min(delta / (1 - Math.abs(2 * lightness - 1)), delta / max);
  return { hex, hue: (hue + 360) % 360, saturation: saturation * 100, lightness: lightness * 100 };
}
function relativeLuminance(hex: string) {
  const [r, g, b] = hex.slice(1).match(/../g)!.map(part => parseInt(part, 16) / 255);
  const linear = (channel: number) => channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
  return .2126 * linear(r) + .7152 * linear(g) + .0722 * linear(b);
}
function contrastRatio(first: string, second: string) {
  const values = [relativeLuminance(first), relativeLuminance(second)].sort((left, right) => right - left);
  return (values[0] + .05) / (values[1] + .05);
}
function customAccentVariant(custom: NonNullable<ReturnType<typeof customColor>>, surface: string, preferredLightness: number) {
  const saturation = Math.min(custom.saturation, 86);
  let best: { hex: string; lightness: number; distance: number } | undefined;
  // Visit the nearest lightness first, preferring the lower value on ties.
  const target = Math.max(0, Math.min(100, preferredLightness));
  let low = Math.floor(target), high = low + 1;
  while (low >= 0 || high <= 100) {
    const lightness = high > 100 || (low >= 0 && target - low <= high - target) ? low-- : high++;
    const hex = tint(custom.hue, saturation, lightness);
    if (contrastRatio(hex, surface) < 4.5) continue;
    best = { hex, lightness, distance: Math.abs(lightness - preferredLightness) };
    break;
  }
  const hex = best?.hex ?? (contrastRatio('#000000', surface) > contrastRatio('#ffffff', surface) ? '#000000' : '#ffffff');
  const text = contrastRatio(hex, '#ffffff') >= contrastRatio(hex, '#171717') ? '#ffffff' : '#171717';
  return { hex, text, lightness: best?.lightness ?? (hex === '#000000' ? 0 : 100) };
}
export function appearanceTokens(theme: 'dark' | 'light', accent: AccentColor, holiday = false, customAccent?: string) {
  const palette = accentPalettes[accent], [color, text, hero, end] = palette[theme], dark = theme === 'dark';
  const custom = customColor(customAccent), hue = custom?.hue ?? palette.hue;
  const shade = (saturation: number, lightness: number) => tint(hue, custom ? Math.min(saturation, custom.saturation) : accent === 'white' ? 0 : saturation, lightness);
  const panel = dark ? shade(13, 11) : '#d6dce5';
  const background = dark ? shade(14, 8) : '#c9cfd7';
  const contrastSurface = dark ? panel : background;
  // Use the exact RGB for paint. Map the full brightness range onto the
  // readable half of the palette for foregrounds, without clipping every dark
  // selection to the same AA boundary.
  const brightness = custom ? Math.max(...custom.hex.slice(1).match(/../g)!.map(c => parseInt(c,16))) / 255 : 0;
  const inkLevel = dark ? 48 + brightness * (52 - (custom?.saturation ?? 0) * .24) : brightness * 44;
  const customPrimary = custom ? customAccentVariant(custom, contrastSurface, inkLevel) : undefined;
  const primary = customPrimary?.hex ?? color;
  const primaryText = customPrimary?.text ?? text;
  const customHover = custom ? customAccentVariant(custom, contrastSurface, customPrimary!.lightness + (dark ? 7 : -6)).hex : primary;
  const customActive = custom ? customAccentVariant(custom, contrastSurface, customPrimary!.lightness + (dark ? 13 : -12)).hex : primary;
  return {
    '--accent': primary, '--accent-original': custom?.hex ?? color, '--accent-text': primaryText,
    '--accent-hover': customHover, '--accent-active': customActive, '--accent-focus': primary,
    '--accent-border': mixHex(primary, dark ? shade(13, 22) : '#b9c5d1', .54),
    '--accent-surface': 'color-mix(in srgb, ' + (custom?.hex ?? primary) + ' ' + (dark ? 17 : 8) + '%, ' + panel + ')',
    '--accent-soft': 'color-mix(in srgb, ' + (custom?.hex ?? primary) + ' 12%, transparent)',
    '--hero': holiday ? dark ? '#253650' : '#e1eefc' : custom ? shade(dark ? 24 : 38, dark ? 25 : 92) : hero,
    '--hero-end': holiday ? dark ? '#322540' : '#f7e9f0' : custom ? shade(dark ? 20 : 32, dark ? 20 : 96) : end,
    '--accent-selection': 'color-mix(in srgb, ' + primary + ' 34%, transparent)',
    '--bg': background,
    '--sidebar': dark ? shade(16, 6.5) : '#cdd3dd',
    '--panel': panel,
    '--surface': dark ? shade(13, 11) : '#d1d8e2',
    '--panel-hover': dark ? shade(17, 15) : custom ? shade(10, 87) : '#dce1eb',
    '--text': dark ? shade(12, 94) : '#222b36',
    '--muted': dark ? shade(10, 69) : '#424e60',
      '--quiet': dark ? shade(10, 65) : '#485465',
    '--error':dark?'#f4b2a7':'#96392d',
    '--border': dark ? shade(13, 22) : '#abb5c6',
    '--editor': dark ? shade(14, 8.5) : '#dce2eb',
    '--shadow': dark ? '0 12px 45px #00000024' : '0 12px 38px #26384a14',
  };
}
export function resolvedTheme(theme: 'dark' | 'light' | 'system'): 'dark' | 'light' {
  return theme === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : theme;
}
export function appearanceColorDuration(input: AppearanceSettings, reducedMotion: boolean) {
  const value = appearanceSettings(input), timing = motionTiming(value.motionLevel, value.motionStyle, value.motionSpeed);
  return value.motion && !reducedMotion && !timing.minimal ? Math.min(640, Math.max(280, timing.duration * 1.4)) : 0;
}
function rememberPalette(theme:'light'|'dark', palette:ReturnType<typeof appearanceTokens>){
  try {
    localStorage.setItem('codepath.startup-canvas', palette['--bg']);
    localStorage.setItem('codepath.startup-accent', palette['--accent']);
    localStorage.setItem('codepath.startup-accent-original', palette['--accent-original']);
    localStorage.setItem('codepath.startup-text', palette['--text']);
    localStorage.setItem('codepath.startup-scheme', theme);
  } catch { /* A restricted browser can still render the current profile. */ }
}

// Mirror only paint values for the synchronous first frame. This cache is
// never read into a profile, and contains neither account IDs nor credentials.
export function rememberStartupAppearance(preference:'light'|'dark'|'system', input?:AppearanceSettings) {
  const theme=resolvedTheme(preference), appearance=appearanceSettings(input);
  rememberPalette(theme,appearanceTokens(theme,appearance.accent,false,appearance.customAccent));
}

export function applyAppearance(preference: 'dark' | 'light' | 'system', input: AppearanceSettings | undefined, reducedMotion: boolean) {
  const theme = resolvedTheme(preference);
  const value = appearanceSettings(input), root = document.documentElement;
  if(value.typography.font==='custom')void restoreCustomFont();
  const paletteChanged = root.dataset.theme !== theme || root.dataset.accent !== value.accent || root.dataset.customAccent !== (value.customAccent ?? '') || root.dataset.holiday !== "false";
  // Writing an unchanged data-motion attribute still notifies observers and
  // prematurely completes open disclosures during an unrelated theme change.
  const motion = value.motion && !reducedMotion;
  applyGlass(value.glass);
  const attributes = {
    theme, accent:value.accent, customAccent:value.customAccent ?? '',
    background:value.background, holiday:'false',
    typingStyle:value.typingStyle, typingSpeed:value.typingSpeed,
    motion:motion ? 'on' : 'off', motionLevel:motion ? value.motionLevel : 'off',
    motionStyle:value.motionStyle, motionSpeed:value.motionSpeed, interfaceFont:value.typography.font,
  };
  for (const [key, next] of Object.entries(attributes)) {
    if (root.dataset[key] !== next) root.dataset[key] = next;
  }
  const palette = appearanceTokens(theme, value.accent, false, value.customAccent);
  for (const [key, color] of Object.entries({ ...palette, ...typographyTokens(value.typography) })) root.style.setProperty(key, color);
  const timing = motionTiming(value.motionLevel, value.motionStyle, value.motionSpeed);
  // Interpolating foreground and background theme tokens independently can
  // create several hundred milliseconds of unreadable contrast. Keep full
  // palette changes atomic; same-theme accent changes retain their motion.
  const colorDuration = appearanceColorDuration(value, reducedMotion);
  root.style.setProperty('--appearance-color-duration', colorDuration + 'ms');
  root.style.setProperty('--enter-duration', timing.duration + 'ms');
  root.style.setProperty('--surface-duration', timing.duration + 'ms');
  root.style.setProperty('--ease-surface', timing.easing);
  root.style.setProperty('--surface-distance', timing.minimal ? '0px' : timing.rich ? '6px' : '4px');
  root.dataset.appearanceReady = 'true';
  const canvas = palette['--bg'];
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', canvas);
  if (paletteChanged || !root.dataset.canvasReady) {
    root.dataset.canvasReady = 'true';
    rememberPalette(theme,palette);
    (globalThis as typeof globalThis & { CodePathCanvas?: { postMessage: (color: string) => void } }).CodePathCanvas?.postMessage(canvas);
  }
  // During reveals CSS already excludes colour transitions. Enumerating every
  // animation here would force synchronous style and layout on each press.
  if (paletteChanged && root.dataset.mobileReveal === undefined && !root.dataset.paletteTransition && !root.dataset.homeReveal && typeof CSSTransition !== 'undefined') {
    for (const animation of root.getAnimations({ subtree: true })) {
      if (animation instanceof CSSTransition && /color|^(fill|stroke)$/.test(animation.transitionProperty)) animation.finish();
    }
  }
}

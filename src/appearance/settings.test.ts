import { afterEach, describe, expect, it, vi } from 'vitest';
import { accentPalettes, applyAppearance, appearanceSettings, appearanceTokens, resolvedTheme, soundPreferences } from './settings';
import { typographyPreferences, typographyTokens } from './typography';

afterEach(() => vi.unstubAllGlobals());

function paletteEnvironment(theme = 'light') {
  class Transition {
    finish = vi.fn();
    constructor(public transitionProperty: string) {}
  }
  const transitions = ['background-color', 'color', 'border-top-color', 'transform', 'box-shadow'].map(property => new Transition(property));
  const motion = { finish: vi.fn() };
  const getAnimations = vi.fn(() => [...transitions, motion]);
  vi.stubGlobal('CSSTransition', Transition);
  vi.stubGlobal('document', { documentElement: { dataset: { theme, accent: 'sage', customAccent: '', holiday: 'false' }, style: { setProperty: vi.fn() }, getAnimations }, querySelector: () => null });
  return { transitions, motion, getAnimations };
}

function luminance(hex: string) {
  return hex.slice(1).match(/../g)!.map(value => parseInt(value, 16) / 255)
    .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
    .reduce((total, value, index) => total + value * [0.2126, 0.7152, 0.0722][index], 0);
}
function contrast(first: string, second: string) {
  const values = [luminance(first), luminance(second)].sort((left, right) => right - left);
  return (values[0] + 0.05) / (values[1] + 0.05);
}
describe('complete appearance palettes and compatible preferences', () => {
  it('resolves the system theme from the device preference', () => {
    vi.stubGlobal('matchMedia', vi.fn(() => ({matches:true})));
    expect(resolvedTheme('system')).toBe('dark');
    vi.stubGlobal('matchMedia', vi.fn(() => ({matches:false})));
    expect(resolvedTheme('system')).toBe('light');
  });
  it('keeps the white palette neutral in both themes rather than adding a colored surface tint', () => {
    expect(appearanceSettings({ accent: 'white' }).accent).toBe('white');
    for (const theme of ['dark', 'light'] as const) {
      const tokens = appearanceTokens(theme, 'white');
      for (const token of ['--bg', '--sidebar', '--panel', '--text', '--muted', '--quiet', '--border', '--editor', '--accent', '--accent-text', '--hero'] as const) {
        const channels = tokens[token].slice(1).match(/../g)!;
        expect(channels[0]).toBe(channels[1]); expect(channels[1]).toBe(channels[2]);
      }
    }
  });
  it('commits palette colors together without stopping spatial or action effects', () => {
    const environment = paletteEnvironment();
    applyAppearance('dark', undefined, false);
    expect(environment.getAnimations).toHaveBeenCalledWith({ subtree: true });
    expect(environment.transitions.map(animation => animation.finish.mock.calls.length)).toEqual([1, 1, 1, 0, 0]);
    expect(environment.motion.finish).not.toHaveBeenCalled();
  });
  it('does not scan or finish effects when a non-palette preference changes', () => {
    const environment = paletteEnvironment('dark');
    applyAppearance('dark', undefined, false);
    expect(environment.getAnimations).not.toHaveBeenCalled();
  });
  it('adds optional features without forcing a font or sound on an old profile', () => {
    const value = appearanceSettings();
    expect(value).toMatchObject({ version: 1, accent: 'sage', motion: true, motionLevel: 'rich', typography: { font: 'system', headingFont: 'inherit' }, sounds: { enabled: true, volume: .35, learning: true, interactions: true, preset: 'soft' } });
    for (const motionLevel of ['minimal', 'standard', 'rich'] as const) expect(appearanceSettings({ motionLevel }).motionLevel).toBe('rich');
    expect(appearanceSettings({ sounds: { enabled: true, volume: 8 } }).sounds.volume).toBe(1);
    expect(soundPreferences({ enabled: false, volume: NaN }).volume).toBe(.35);
    expect(appearanceSettings({ motion: false }).motion).toBe(false);
  });
  it('supplies AA accent, normal and secondary text contrast on every preset in both themes', () => {
    for (const accent of Object.keys(accentPalettes) as (keyof typeof accentPalettes)[]) for (const theme of ['dark', 'light'] as const) {
      const tokens = appearanceTokens(theme, accent);
      expect(contrast(tokens['--accent'], tokens['--accent-text'])).toBeGreaterThanOrEqual(4.5);
      for (const text of ['--text', '--muted', '--quiet'] as const) for (const surface of ['--bg', '--panel', '--sidebar'] as const) {
        expect(contrast(tokens[text], tokens[surface]), accent + ' ' + theme + ' ' + text + '/' + surface).toBeGreaterThanOrEqual(4.5);
      }
      expect(Object.keys(tokens).length).toBeGreaterThan(15);
    }
  });
  it('keeps accents and surroundings coherent with softly tinted reading surfaces', () => {
    for (const theme of ['light', 'dark'] as const) {
      const sage = appearanceTokens(theme, 'sage'), violet = appearanceTokens(theme, 'violet');
      for (const token of ['--panel-hover', '--hero'] as const) expect(violet[token]).not.toBe(sage[token]);
      for (const token of ['--panel', '--editor'] as const) {
        expect(violet[token]).not.toBe(sage[token]);
      }
    }
  });
  it('derives the complete light and dark palette from a saved custom accent', () => {
    for (const theme of ['light', 'dark'] as const) {
      const custom = appearanceTokens(theme, 'sage', false, '#D12F8A');
      const preset = appearanceTokens(theme, 'sage');
      expect(custom['--accent']).toBe('#D12F8A');
      expect(custom['--accent-text']).toMatch(/^#(?:ffffff|171717)$/);
      for (const token of ['--bg','--sidebar','--panel','--surface','--panel-hover','--text','--muted','--quiet','--border','--editor','--hero','--hero-end'] as const) expect(custom[token]).not.toBe(preset[token]);
      expect(contrast(custom['--accent'],custom['--accent-text'])).toBeGreaterThanOrEqual(4.5);
    }
    expect(appearanceSettings({customAccent:'#D12F8A'}).customAccent).toBe('#D12F8A');
    expect(appearanceSettings({customAccent:'red'}).customAccent).toBeUndefined();
  });
  it('uses subdued light surfaces while keeping readable text and visible borders', () => {
    for (const accent of Object.keys(accentPalettes) as (keyof typeof accentPalettes)[]) {
      const tokens = appearanceTokens('light', accent);
      for (const surface of ['--panel', '--surface', '--editor'] as const) {
        expect(luminance(tokens[surface])).toBeGreaterThan(.62);
        expect(luminance(tokens[surface])).toBeLessThan(.82);
        expect(contrast(tokens[surface], tokens['--text'])).toBeGreaterThan(4.5);
        expect(contrast(tokens[surface],tokens['--error'])).toBeGreaterThan(4.5);
        expect(contrast(tokens[surface],'#1d6533')).toBeGreaterThan(4.5);
      }
      const channels = tokens['--bg'].slice(1).match(/../g)!.map(value => parseInt(value, 16));
      expect(Math.min(...channels)).toBeGreaterThanOrEqual(218);
      expect(Math.max(...channels)).toBeLessThanOrEqual(235);
      expect(Math.max(...channels) - Math.min(...channels)).toBeLessThanOrEqual(14);
    }
  });
  it('normalizes unrecognized settings and keeps interface typography independent of editor preferences', () => {
    expect(typographyPreferences({ font: 'missing', headingFont: '__proto__', bodyWeight: 900 } as never)).toEqual(typographyPreferences());
    expect(typographyTokens({ font: 'manrope', headingFont: 'comfortaa', bodyWeight: 450, headingWeight: 700 })).toMatchObject({ '--font-sans': '"CodePath Manrope", sans-serif', '--font-heading': '"CodePath Manrope", sans-serif', '--font-body-weight': '400', '--font-heading-weight': '900' });
    expect(typographyTokens({ headingFont: 'comfortaa', headingWeight: 1500 })).toMatchObject({ '--font-heading-weight': '900' });
    expect(typographyPreferences({ headingWeight: 1500 }).headingWeight).toBe(900);
    expect(soundPreferences({ enabled: true, volume: -2, preset: 'unknown' } as never)).toMatchObject({ volume: 0, preset: 'soft' });
  });
});

it('uses a medium heading weight for Golos Text while preserving its body font',()=>{
 expect(typographyTokens({font:'golos'})).toMatchObject({'--font-heading-weight':'650','--font-body-weight':'400','--font-heading':'"CodePath Golos Text", sans-serif'});
});

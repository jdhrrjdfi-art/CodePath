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
function hue(hex: string) {
  const [r,g,b]=hex.slice(1).match(/../g)!.map(value=>parseInt(value,16)/255),max=Math.max(r,g,b),min=Math.min(r,g,b),delta=max-min;
  if(!delta)return undefined;
  const value=max===r?60*(((g-b)/delta)%6):max===g?60*((b-r)/delta+2):60*((r-g)/delta+4);
  return (value+360)%360;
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
      const accentChannels = tokens['--accent'].slice(1).match(/../g)!;
      expect(accentChannels[0]).toBe(accentChannels[1]);
      expect(accentChannels[1]).toBe(accentChannels[2]);
      expect(tokens['--panel']).toBe(theme === 'dark' ? '#1c1c1c' : '#d6dce5');
      expect(tokens['--text']).toBe(theme === 'dark' ? '#f0f0f0' : '#222b36');
    }
  });
  it('commits palette colors together without stopping spatial or action effects', () => {
    const environment = paletteEnvironment();
    applyAppearance('dark', undefined, false);
    expect(environment.getAnimations).toHaveBeenCalledWith({ subtree: true });
    expect(environment.transitions.map(animation => animation.finish.mock.calls.length)).toEqual([1, 1, 1, 0, 0]);
    expect(environment.motion.finish).not.toHaveBeenCalled();
  });
  it('does not notify motion observers when only the palette changes', () => {
    paletteEnvironment();
    applyAppearance('dark', undefined, false);
    const dataset = document.documentElement.dataset;
    const changes: string[] = [];
    for (const key of ['motion','motionStyle','motionSpeed','motionLevel']) {
      const value = dataset[key];
      Object.defineProperty(dataset,key,{get:() => value,set:() => changes.push(key)});
    }
    applyAppearance('light', undefined, false);
    expect(changes).toEqual([]);
  });
  it('switches light and dark palettes atomically to preserve text contrast', () => {
    paletteEnvironment('light');
    applyAppearance('dark', undefined, false);
    const setProperty = (document.documentElement.style.setProperty as ReturnType<typeof vi.fn>);
    expect(setProperty).toHaveBeenCalledWith('--appearance-color-duration', expect.stringMatching(/^[1-9]\d*ms$/));
    applyAppearance('dark', { ...appearanceSettings(), accent: 'violet' }, false);
    expect(setProperty.mock.calls.filter(([property]) => property === '--appearance-color-duration').map(([, duration]) => duration))
      .toEqual([expect.stringMatching(/^[1-9]\d*ms$/), expect.stringMatching(/^[1-9]\d*ms$/)]);
  });
  it('does not scan or finish effects when a non-palette preference changes', () => {
    const environment = paletteEnvironment('dark');
    applyAppearance('dark', undefined, false);
    expect(environment.getAnimations).not.toHaveBeenCalled();
  });
  it('migrates old profiles and bounds glass strength from imports', () => {
    const glass = appearanceSettings({}).glass!;
    expect(glass).toMatchObject({ enabled:true, refraction:70, frost:10, blur:0, edge:30, quality:'auto' });
    expect(appearanceSettings({glass:{...glass, enabled:false, refraction:115, frost:-9, edge:NaN}}).glass)
      .toMatchObject({enabled:false, refraction:100, frost:0, edge:30});
  });

  it('adds optional features without forcing a font or sound on an old profile', () => {
    const value = appearanceSettings();
    expect(value).toMatchObject({ version: 1, accent: 'sage', motion: true, motionLevel: 'rich', typography: { font: 'system', headingFont: 'inherit' }, sounds: { enabled: false, volume: .35, learning: true, interactions: true, preset: 'soft' } });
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
      expect(violet['--hero']).not.toBe(sage['--hero']);
      if (theme === 'dark') expect(violet['--panel-hover']).not.toBe(sage['--panel-hover']);
    }
  });
  it('derives the complete light and dark palette from a saved custom accent', () => {
    for (const theme of ['light', 'dark'] as const) {
      const custom = appearanceTokens(theme, 'sage', false, '#D12F8A');
      const preset = appearanceTokens(theme, 'sage');
      expect(custom['--accent-original']).toBe('#D12F8A');
      expect(custom['--accent']).not.toBe('#D12F8A');
      expect(custom['--accent-text']).toMatch(/^#(?:ffffff|171717)$/);
      for (const token of ['--panel-hover','--hero','--hero-end'] as const) expect(custom[token]).not.toBe(preset[token]);
      if (theme === 'dark') for (const token of ['--bg','--sidebar','--surface','--text','--muted','--quiet','--border'] as const) expect(custom[token]).not.toBe(preset[token]);
      expect(contrast(custom['--accent'],custom['--accent-text'])).toBeGreaterThanOrEqual(4.5);
      expect(contrast(custom['--accent-hover'],custom['--panel'])).toBeGreaterThanOrEqual(4.5);
      expect(contrast(custom['--accent-active'],custom['--panel'])).toBeGreaterThanOrEqual(4.5);
      expect(custom['--accent-focus']).toBe(custom['--accent']);
    }
    expect(appearanceSettings({customAccent:'#D12F8A'}).customAccent).toBe('#D12F8A');
    expect(appearanceSettings({customAccent:'red'}).customAccent).toBeUndefined();
  });
  it('preserves extreme custom HEX values and derives accessible actions for every theme', () => {
    for (const hex of ['#000000', '#FFFFFF', '#0000EF', '#F9FF00', '#FF0000', '#00FF00']) {
      for (const theme of ['dark', 'light'] as const) {
        const tokens = appearanceTokens(theme, 'sage', false, hex);
        expect(tokens['--accent-original']).toBe(hex);
        expect(contrast(tokens['--accent'], tokens['--accent-text'])).toBeGreaterThanOrEqual(4.5);
        for (const token of ['--accent', '--accent-hover', '--accent-active', '--accent-focus'] as const) {
          expect(contrast(tokens[token], tokens['--panel']), `${hex} ${theme} ${token}`).toBeGreaterThanOrEqual(4.5);
        }
        expect(tokens['--bg']).not.toBe(hex);
        expect(tokens['--panel']).not.toBe(hex);
      }
    }
  });
  it('keeps custom-color hue stable across derived shades and returns a concrete Pro border token',()=>{
    const colors=['#ff0000','#0000ef','#00ff00','#a020f0','#f9ff00','#000000','#ffffff'];
    for(const hex of colors)for(const theme of ['dark','light'] as const){
      const tokens=appearanceTokens(theme,'sage',false,hex);
      expect(tokens['--accent-original']).toBe(hex);
      expect(tokens['--accent-border']).toMatch(/^#[0-9a-f]{6}$/i);
      const sourceHue=hue(hex),derivedHue=hue(tokens['--hero']);
      if(sourceHue!==undefined&&derivedHue!==undefined){const distance=Math.abs(sourceHue-derivedHue);expect(Math.min(distance,360-distance)).toBeLessThan(8);}
    }
  });
  it('uses subdued light surfaces while keeping readable text and visible borders', () => {
    for (const accent of Object.keys(accentPalettes) as (keyof typeof accentPalettes)[]) {
      const tokens = appearanceTokens('light', accent);
      for (const surface of ['--bg', '--sidebar', '--panel', '--surface', '--editor'] as const) {
        expect(luminance(tokens[surface])).toBeGreaterThan(.57);
        expect(luminance(tokens[surface])).toBeLessThanOrEqual(.77);
        expect(contrast(tokens[surface], tokens['--text'])).toBeGreaterThan(4.5);
      }
      const channels = tokens['--bg'].slice(1).match(/../g)!.map(value => parseInt(value, 16));
      expect(Math.min(...channels)).toBeGreaterThanOrEqual(200);
      expect(Math.max(...channels)).toBeLessThanOrEqual(218);
      expect(Math.max(...channels) - Math.min(...channels)).toBeLessThanOrEqual(14);
      expect(contrast(tokens['--panel'], tokens['--bg'])).toBeGreaterThan(1);
      expect(contrast(tokens['--border'], tokens['--panel'])).toBeGreaterThan(1.3);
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

it('keeps paint separate from legible foregrounds across RGB and neutral ramps', () => {
  for (const theme of ['light','dark'] as const) {
    for (const channels of [[1,0,0],[0,1,0],[0,0,1],[1,1,1]]) {
      const surfaces = new Set<string>();
      for (const v of [0,1,8,32,64,128,160,192,224,254,255]) {
        const hex = '#' + channels.map(c=>(c*v).toString(16).padStart(2,'0')).join('');
        const tokens = appearanceTokens(theme,'sage',false,hex);
        expect(tokens['--accent-original']).toBe(hex);
        expect(contrast(tokens['--accent'],tokens['--panel']),theme+hex).toBeGreaterThanOrEqual(4.5);
        expect(contrast(tokens['--text'],tokens['--sidebar']),theme+hex).toBeGreaterThanOrEqual(4.5);
        surfaces.add(tokens['--accent-surface']);
      }
      expect(surfaces.size).toBe(11);
    }
  }
});

import { expect, it } from 'vitest';
import { appearanceSettings } from './settings';
import { insertedText, typingGlyphs, typingPlan, typingStyle } from './typing-presets';

it('normalizes four saved styles and off without changing existing appearance data', () => {
  for (const typingStyle of ['blur', 'fade', 'rise', 'glow', 'none'] as const) expect(appearanceSettings({ typingStyle, background: 'orbits', motion: false })).toMatchObject({ typingStyle, background: 'orbits', motion: false });
  expect(typingStyle('__proto__')).toBe('blur'); expect(appearanceSettings().version).toBe(1);
});
it('gives all four styles distinct finite frames and minimal no blur or spatial movement', () => {
  const styles = ['blur', 'fade', 'rise', 'glow'] as const;
  expect(new Set(styles.map(style => JSON.stringify(typingPlan(style).frames))).size).toBe(4);
  for (const style of styles) {
    expect(typingPlan(style, 'slow').options.duration).toBe(typingPlan(style).options.duration * 2);
    expect(typingPlan(style, 'fast').options.duration).toBeLessThan(typingPlan(style).options.duration);
    expect(typingPlan(style, 'slow', true).frames[0]).toMatchObject({ filter: 'blur(0px)', transform: 'translateY(0px) scale(1)' });
    expect(typingPlan(style).frames.at(-1)).toMatchObject({ opacity: 1, filter: 'blur(0px)' });
  }
});
it('preserves the previous speed until a separate typing speed is chosen', () => {
  expect(appearanceSettings({ motionSpeed: 'slow' }).typingSpeed).toBe('slow');
  expect(appearanceSettings({ motionSpeed: 'fast', typingSpeed: 'slow' }).typingSpeed).toBe('slow');
  expect(appearanceSettings().typingSpeed).toBe('normal');
  expect(typingPlan('fade', 'fast').options.duration).toBe(147);
  expect(typingPlan('fade', 'normal').options.duration).toBe(300);
});
it('finds the actual insertion or replacement without changing existing text', () => {
  expect(insertedText('abcd', 'abXcd')).toEqual({ start: 2, text: 'X' });
  expect(insertedText('abc', 'aЖc')).toEqual({ start: 1, text: 'Ж' });
  expect(insertedText('abc', 'ac').text).toBe('');
  expect(insertedText('😀x', '😁x')).toEqual({ start: 0, text: '😁' });
});
it('keeps Unicode graphemes together and caps paste/whitespace work', () => {
  expect(typingGlyphs('Ж👩‍💻é').map(glyph => glyph.text)).toEqual(['Ж', '👩‍💻', 'é']);
  expect(typingGlyphs('a'.repeat(33))).toEqual([]);
  expect(typingGlyphs(' \n\t')).toEqual([]);
});

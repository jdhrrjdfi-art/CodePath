import { expect, it } from 'vitest';
import { editorOptions, editorPreferences } from './preferences';
it('migrates optional editor preferences without duplicating old font and wrap settings, and maps every option', () => {
  const defaults = editorOptions({ fontSize: 14, wordWrap: true });
  expect(defaults.fontSize).toBe(14); expect(defaults.lineHeight).toBe(24); expect(defaults.wordWrap).toBe('on');
  const value = editorOptions({ fontSize: 28, wordWrap: false, editor: { version: 1, font: 'jetbrains', lineSpacing: 1.8, tabSize: 8, lineNumbers: false, minimap: true, activeLine: false, whitespace: 'all', ligatures: false, cursor: 'block', blink: 'solid' } });
  expect(value).toMatchObject({ fontSize: 28, lineHeight: 50, tabSize: 8, detectIndentation: false, lineNumbers: 'off', minimap: { enabled: true }, renderLineHighlight: 'none', renderWhitespace: 'all', fontLigatures: false, cursorStyle: 'block', cursorBlinking: 'solid', wordWrap: 'off' });
  expect(value.fontFamily).toContain('CodePath JetBrains Mono');
  expect(editorPreferences({ lineSpacing: NaN }).lineSpacing).toBe(1.7); expect(editorPreferences({ lineSpacing: 10 }).lineSpacing).toBe(2);
});

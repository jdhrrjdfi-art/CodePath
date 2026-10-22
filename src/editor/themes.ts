import type { editor } from 'monaco-editor/editor/editor.api';
import { appearanceTokens, type AccentColor } from '../appearance/settings';
export function editorTheme(theme: 'dark' | 'light', accent: AccentColor): editor.IStandaloneThemeData {
  const tokens = appearanceTokens(theme, accent), dark = theme === 'dark';
  return {
    base: dark ? 'vs-dark' : 'vs', inherit: true,
    rules: dark ? [
      { token: 'tag', foreground: 'd6a2b6' }, { token: 'attribute.name', foreground: 'd3c69c' },
      { token: 'attribute.value', foreground: 'b2ce95' }, { token: 'string', foreground: 'b2ce95' },
      { token: 'comment', foreground: tokens['--quiet'].slice(1), fontStyle: 'italic' },
      { token: 'keyword', foreground: 'cea1cc' },
    ] : [{ token: 'comment', foreground: tokens['--quiet'].slice(1), fontStyle: 'italic' }],
    colors: {
      'editor.background': '#00000000', 'editor.foreground': tokens['--text'],
      'editorLineNumber.foreground': tokens['--quiet'], 'editorLineNumber.activeForeground': tokens['--text'],
      'editor.lineHighlightBackground': tokens['--panel-hover'] + '55', 'editor.lineHighlightBorder': '#00000000', 'editor.selectionBackground': tokens['--accent-selection'],
      'editorCursor.foreground': tokens['--accent'], 'editorIndentGuide.background1': tokens['--border'],
      'editorWidget.background': tokens['--panel'], 'editorWidget.border': tokens['--border'],
      'editorGutter.background': '#00000000', 'minimap.background': '#00000000',
    },
  };
}

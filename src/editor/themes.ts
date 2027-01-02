import type { editor } from 'monaco-editor/editor/editor.api';
import { appearanceTokens, type AccentColor } from '../appearance/settings';
export function editorTheme(theme: 'dark' | 'light', accent: AccentColor, customAccent?: string): editor.IStandaloneThemeData {
  const tokens = appearanceTokens(theme, accent, false, customAccent), dark = theme === 'dark';
  const glass = tokens['--panel'] + '24';
  return {
    base: dark ? 'vs-dark' : 'vs', inherit: true,
    rules: dark ? [
      { token: 'tag', foreground: 'd6a2b6' }, { token: 'attribute.name', foreground: 'd3c69c' },
      { token: 'attribute.value', foreground: 'b2ce95' }, { token: 'string', foreground: 'b2ce95' },
      { token: 'comment', foreground: tokens['--quiet'].slice(1), fontStyle: 'italic' },
      { token: 'keyword', foreground: 'cea1cc' },
    ] : [
      { token: 'comment', foreground: tokens['--quiet'].slice(1), fontStyle: 'italic' },
      { token: 'attribute.name', foreground: '9D2543' }, { token: 'number', foreground: '086640' },
      { token: 'attribute.value.number', foreground: '086640' }, { token: 'attribute.value.unit', foreground: '086640' },
    ],
    colors: {
      'editor.background': '#00000000', 'editor.foreground': tokens['--text'],
      'editorLineNumber.foreground': tokens['--quiet'], 'editorLineNumber.activeForeground': tokens['--text'],
      'editor.lineHighlightBackground': '#00000000', 'editor.lineHighlightBorder': '#00000000', 'editor.selectionBackground': tokens['--accent-selection'],
      'editorCursor.foreground': tokens['--accent'], 'editorIndentGuide.background1': tokens['--border'],
      'editorWidget.background': glass, 'editorWidget.border': tokens['--border'],
      'editorSuggestWidget.background': glass, 'editorSuggestWidget.border': '#00000000',
      'editorSuggestWidget.foreground': tokens['--text'], 'editorSuggestWidget.selectedBackground': tokens['--accent'] + '14',
      'editorSuggestWidget.selectedForeground': tokens['--text'], 'editorSuggestWidget.highlightForeground': tokens['--accent'],
      'editorSuggestWidget.focusHighlightForeground': tokens['--accent'],
      'editorHoverWidget.background': glass, 'editorHoverWidget.foreground': tokens['--text'],
      'editorHoverWidget.border': '#00000000', 'editorHoverWidget.statusBarBackground': '#00000000',
      'editorGutter.background': '#00000000', 'minimap.background': '#00000000',
    },
  };
}

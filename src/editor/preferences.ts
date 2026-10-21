export interface EditorPreferences {
  version: 1;
  font: 'system' | 'jetbrains' | 'courier';
  lineSpacing: number;
  tabSize: 2 | 4 | 8;
  lineNumbers: boolean;
  minimap: boolean;
  activeLine: boolean;
  whitespace: 'none' | 'boundary' | 'all';
  ligatures: boolean;
  cursor: 'line' | 'block' | 'underline';
  blink: 'blink' | 'smooth' | 'solid';
}
export const editorFonts = {
  system: '"Cascadia Code", "SFMono-Regular", Consolas, monospace',
  jetbrains: '"CodePath JetBrains Mono", monospace',
  courier: '"Courier New", monospace',
};
export function editorPreferences(input?: Partial<EditorPreferences>): EditorPreferences {
  return { version: 1, font: input?.font && Object.hasOwn(editorFonts, input.font) ? input.font : 'system',
    lineSpacing: typeof input?.lineSpacing === 'number' && Number.isFinite(input.lineSpacing) ? Math.max(1.2, Math.min(2, input.lineSpacing)) : 1.7,
    tabSize: input?.tabSize === 2 || input?.tabSize === 8 ? input.tabSize : 4,
    lineNumbers: input?.lineNumbers !== false, minimap: input?.minimap === true, activeLine: input?.activeLine !== false,
    whitespace: input?.whitespace === 'all' || input?.whitespace === 'boundary' ? input.whitespace : 'none',
    ligatures: input?.ligatures !== false, cursor: input?.cursor === 'block' || input?.cursor === 'underline' ? input.cursor : 'line',
    blink: input?.blink === 'smooth' || input?.blink === 'solid' ? input.blink : 'blink' };
}
export function editorOptions(settings: { fontSize: number; wordWrap: boolean; editor?: Partial<EditorPreferences> }) {
  const value = editorPreferences(settings.editor), fontSize = Math.max(12, Math.min(28, settings.fontSize));
  return { fontSize, fontFamily: editorFonts[value.font], lineHeight: Math.round(fontSize * value.lineSpacing), fontLigatures: value.ligatures,
    minimap: { enabled: value.minimap }, wordWrap: settings.wordWrap ? 'on' as const : 'off' as const, tabSize: value.tabSize, detectIndentation: false,
    lineNumbers: value.lineNumbers ? 'on' as const : 'off' as const, renderLineHighlight: value.activeLine ? 'line' as const : 'none' as const,
    renderWhitespace: value.whitespace, cursorStyle: value.cursor, cursorBlinking: value.blink };
}

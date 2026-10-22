import { lazy, Suspense, useEffect, useState } from 'react';
import { useLearning } from '../state/learning-context';
import { editorPreferences, type EditorPreferences } from '../editor/preferences';
import { Button, Loading, SectionTitle } from './ui';
import { SlidersHorizontal } from 'lucide-react';
import { Sheet } from './Sheet';
import { Select } from './Select';
import { usesNativeCodeInput } from '../editor/platform';

const PreviewEditor = lazy(() => import('../editor/CodeEditor').then(module => ({ default: module.SourceEditor })));

export function EditorSettingsAccess() {
  const [open, setOpen] = useState(false);
  return <><button type="button" className="editor-settings-access" onClick={() => setOpen(true)} aria-label="Шрифт и вид · настройки редактора" title="Настройки редактора"><SlidersHorizontal size={15} />Шрифт и вид</button>
    <Sheet open={open} title="Настройки редактора" onClose={() => setOpen(false)} className="editor-settings-sheet"><EditorSettings /><Button variant="secondary" onClick={() => setOpen(false)}>Вернуться к моему коду</Button></Sheet>
  </>;
}

export function EditorSettings() {
  const { profile, updateSettings } = useLearning();
  const preferences = editorPreferences(profile.settings.editor);
  const mobileInput = usesNativeCodeInput();
  const [courier, setCourier] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(true);
  const [previewSource, setPreviewSource] = useState('name = "CodePath"\nprint("Привет,", name)');
  useEffect(() => {
    const canvas = document.createElement('canvas'), context = canvas.getContext('2d');
    if (!context) return;
    context.font = '16px "Courier New", monospace'; const first = context.measureText('mmmmWWii_123').width;
    context.font = '16px "Courier New", serif'; setCourier(Math.abs(context.measureText('mmmmWWii_123').width - first) < 0.1);
  }, []);
  const change = (update: Partial<EditorPreferences>) => updateSettings({ editor: editorPreferences({ ...preferences, ...update }) });
  const toggle = (key: 'lineNumbers' | 'minimap' | 'activeLine' | 'ligatures', label: string) => <label className="editor-option-check"><input type="checkbox" disabled={mobileInput && (key === 'minimap' || key === 'activeLine')} checked={preferences[key]} onChange={event => change({ [key]: event.target.checked })} />{label}</label>;
  return <section className="settings-section editor-settings"><SectionTitle title="Шрифт твоего кода" /><p>Изменения сразу видны в примере и твоём редакторе. Они общие для уроков и песочниц. JetBrains Mono встроен в приложение. Код не меняется.</p>
    {mobileInput && <p>На Android включён совместимый ввод для экранной клавиатуры. Мини-карта, подсветка кода и активной строки, отображение пробелов и оформление курсора доступны в Monaco на ПК. Их настройки сохранены.</p>}
    <div className="editor-settings-grid">
      <label>Размер шрифта редактора<Select label="Размер шрифта редактора" value={String(profile.settings.fontSize)} onChange={fontSize => updateSettings({ fontSize: Number(fontSize) })} options={Array.from({ length: 17 }, (_, index) => ({ value: String(index + 12), label: index + 12 + ' px' }))} /></label>
      <label>Шрифт редактора<Select label="Шрифт редактора" value={preferences.font} onChange={font => change({ font: font as EditorPreferences['font'] })} options={[{ value: 'system', label: 'Системный моноширинный' }, { value: 'jetbrains', label: 'JetBrains Mono · встроенный' }, { value: 'courier', label: 'Courier New' + (courier ? '' : ' · не установлен'), disabled: !courier }]} /></label>
      <label>Межстрочный интервал<Select label="Межстрочный интервал" value={String(preferences.lineSpacing)} onChange={lineSpacing => change({ lineSpacing: Number(lineSpacing) })} options={[1.2, 1.4, 1.6, 1.7, 1.8, 2].map(value => ({ value: String(value), label: String(value) }))} /></label>
    </div>
    <details className="editor-font-preview" open={previewOpen} onToggle={event => setPreviewOpen(event.currentTarget.open)}><summary>Живой пример · {profile.settings.fontSize} px</summary><p>{mobileInput ? 'Мобильный редактор' : 'Настоящий Monaco'}: попробуй размер, шрифт и ввод текста. Здесь только оформление, без запуска. Текст образца не сохраняется и не заменяет твои программы.</p>{previewOpen && <div className="editor-preview-canvas"><Suspense fallback={<Loading text="Загружаем образец…" />}><PreviewEditor path="settings/appearance-preview.py" language="python" value={previewSource} onChange={setPreviewSource} /></Suspense></div>}</details>
    <details className="editor-settings-disclosure"><summary>Дополнительные настройки редактора</summary><div className="editor-settings-grid">
      <label>Размер табуляции<Select label="Размер табуляции" value={String(preferences.tabSize)} onChange={tabSize => change({ tabSize: Number(tabSize) as 2 | 4 | 8 })} options={[2, 4, 8].map(value => ({ value: String(value), label: value + ' пробела' }))} /></label>
      <label>Показывать пробелы<Select disabled={mobileInput} label="Показывать пробелы" value={preferences.whitespace} onChange={whitespace => change({ whitespace: whitespace as EditorPreferences['whitespace'] })} options={[{ value: 'none', label: 'Не показывать' }, { value: 'boundary', label: 'На границах' }, { value: 'all', label: 'Все' }]} /></label>
      <label>Стиль курсора<Select disabled={mobileInput} label="Стиль курсора" value={preferences.cursor} onChange={cursor => change({ cursor: cursor as EditorPreferences['cursor'] })} options={[{ value: 'line', label: 'Линия' }, { value: 'block', label: 'Блок' }, { value: 'underline', label: 'Подчёркивание' }]} /></label>
      <label>Мигание курсора<Select disabled={mobileInput} label="Мигание курсора" value={preferences.blink} onChange={blink => change({ blink: blink as EditorPreferences['blink'] })} options={[{ value: 'blink', label: 'Обычное' }, { value: 'smooth', label: 'Плавное' }, { value: 'solid', label: 'Без мигания' }]} /></label>
    </div>
    <div className="editor-option-list"><label className="editor-option-check"><input type="checkbox" role="switch" aria-checked={profile.settings.wordWrap} aria-label="Перенос длинных строк" checked={profile.settings.wordWrap} onChange={event => updateSettings({ wordWrap: event.target.checked })} />Перенос длинных строк</label>{toggle('lineNumbers', 'Номера строк')}{toggle('minimap', 'Мини-карта')}{toggle('activeLine', 'Подсветка активной строки')}{toggle('ligatures', 'Лигатуры шрифта')}</div>
    <p>Лигатуры видны у поддерживающих их шрифтов, например JetBrains Mono. Системное уменьшение движения отключает мигание курсора независимо от выбранного режима.</p>
    </details>
    <Button variant="secondary" onClick={() => updateSettings({ fontSize: 14, wordWrap: true, editor: editorPreferences() })}>Восстановить настройки редактора</Button>
  </section>;
}

import { isAndroidPreview } from '../platform/environment';
import { LiquidSwitch } from './LiquidSwitch';
import { t } from "../i18n/locale";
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
  if (isAndroidPreview()) return null;
  return <><button type="button" className="editor-settings-access" onClick={() => setOpen(true)} aria-label={t("Шрифт и вид · настройки редактора")} title={t("Настройки редактора")}><SlidersHorizontal size={15} />{t("Шрифт и вид")}</button>
    <Sheet open={open} title={t("Настройки редактора")} onClose={() => setOpen(false)} className="editor-settings-sheet"><EditorSettings /><Button variant="secondary" onClick={() => setOpen(false)}>{t("Вернуться к моему коду")}</Button></Sheet>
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
  const toggle = (key: 'lineNumbers' | 'minimap' | 'activeLine' | 'ligatures', label: string) => <label className="editor-option-check"><LiquidSwitch label={label} disabled={mobileInput && (key === 'minimap' || key === 'activeLine')} checked={preferences[key]} onChange={next => change({ [key]: next })} />{label}</label>;
  return <section className="settings-section editor-settings"><SectionTitle title={t("Шрифт твоего кода")} /><p>{t("Изменения сразу видны в примере и твоём редакторе. Они общие для уроков и песочниц. JetBrains Mono встроен в приложение. Код не меняется.")}</p>
    {mobileInput && <p>{t("На Android включён совместимый ввод для экранной клавиатуры. Мини-карта, подсветка кода и активной строки, отображение пробелов и оформление курсора доступны в Monaco на ПК. Их настройки сохранены.")}</p>}
    <div className="editor-settings-grid">
      <label>{t("Размер шрифта редактора")}<Select label={t("Размер шрифта редактора")} value={String(profile.settings.fontSize)} onChange={fontSize => updateSettings({ fontSize: Number(fontSize) })} options={Array.from({ length: 17 }, (_, index) => ({ value: String(index + 12), label: index + 12 + ' px' }))} /></label>
      <label>{t("Шрифт редактора")}<Select label={t("Шрифт редактора")} value={preferences.font} onChange={font => change({ font: font as EditorPreferences['font'] })} options={[{ value: 'system', label: t("Системный моноширинный") }, { value: 'jetbrains', label: t("JetBrains Mono · встроенный") }, { value: 'courier', label: 'Courier New' + (courier ? '' : t(" · не установлен")), disabled: !courier }]} /></label>
      <label>{t("Межстрочный интервал")}<Select label={t("Межстрочный интервал")} value={String(preferences.lineSpacing)} onChange={lineSpacing => change({ lineSpacing: Number(lineSpacing) })} options={[1.2, 1.4, 1.6, 1.7, 1.8, 2].map(value => ({ value: String(value), label: String(value) }))} /></label>
    </div>
    <details className="editor-font-preview" open={previewOpen} onToggle={event => setPreviewOpen(event.currentTarget.open)}><summary>{t("Живой пример · ")}{profile.settings.fontSize} px</summary><p>{mobileInput ? t("Мобильный редактор") : t("Настоящий Monaco")}{t(": попробуй размер, шрифт и ввод текста. Здесь только оформление, без запуска. Текст образца не сохраняется и не заменяет твои программы.")}</p>{previewOpen && <div className="editor-preview-canvas"><Suspense fallback={<Loading text={t("Загружаем образец…")} />}><PreviewEditor path="settings/appearance-preview.py" language="python" value={previewSource} onChange={setPreviewSource} /></Suspense></div>}</details>
    <details className="editor-settings-disclosure"><summary>{t("Дополнительные настройки редактора")}</summary><div className="editor-settings-grid">
      <label>{t("Размер табуляции")}<Select label={t("Размер табуляции")} value={String(preferences.tabSize)} onChange={tabSize => change({ tabSize: Number(tabSize) as 2 | 4 | 8 })} options={[2, 4, 8].map(value => ({ value: String(value), label: value + t(" пробела") }))} /></label>
      <label>{t("Показывать пробелы")}<Select disabled={mobileInput} label={t("Показывать пробелы")} value={preferences.whitespace} onChange={whitespace => change({ whitespace: whitespace as EditorPreferences['whitespace'] })} options={[{ value: 'none', label: t("Не показывать") }, { value: 'boundary', label: t("На границах") }, { value: 'all', label: t("Все") }]} /></label>
      <label>{t("Стиль курсора")}<Select disabled={mobileInput} label={t("Стиль курсора")} value={preferences.cursor} onChange={cursor => change({ cursor: cursor as EditorPreferences['cursor'] })} options={[{ value: 'line', label: t("Линия") }, { value: 'block', label: t("Блок") }, { value: 'underline', label: t("Подчёркивание") }]} /></label>
      <label>{t("Мигание курсора")}<Select disabled={mobileInput} label={t("Мигание курсора")} value={preferences.blink} onChange={blink => change({ blink: blink as EditorPreferences['blink'] })} options={[{ value: 'blink', label: t("Обычное") }, { value: 'smooth', label: t("Плавное") }, { value: 'solid', label: t("Без мигания") }]} /></label>
    </div>
    <div className="editor-option-list"><label className="editor-option-check"><LiquidSwitch label={t("Перенос длинных строк")} checked={profile.settings.wordWrap} onChange={wordWrap => updateSettings({wordWrap})} />{t("Перенос длинных строк")}</label>{toggle('lineNumbers', t("Номера строк"))}{toggle('minimap', t("Мини-карта"))}{toggle('activeLine', t("Подсветка активной строки"))}{toggle('ligatures', t("Лигатуры шрифта"))}</div>
    <p>{t("Лигатуры видны у поддерживающих их шрифтов, например JetBrains Mono. Системное уменьшение движения отключает мигание курсора независимо от выбранного режима.")}</p>
    </details>
    <Button variant="secondary" onClick={() => updateSettings({ fontSize: 14, wordWrap: true, editor: editorPreferences() })}>{t("Восстановить настройки редактора")}</Button>
  </section>;
}

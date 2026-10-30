import { t } from "../i18n/locale";
import { isAndroidPreview } from '../platform/environment';
import { lazy, Suspense } from 'react';
import { Download, FileCode } from 'lucide-react';
import { useSourceDraft } from '../editor/useSourceDraft';
import { sourceFormats } from '../editor/languages';
import { downloadJson } from './Workspace';
import { EditorSettingsAccess } from './EditorSettings';
import { Loading } from './ui';

const SourceEditor = lazy(() => import('../editor/CodeEditor').then((module) => ({ default: module.SourceEditor })));

export function SourceDraftWorkspace({ languageId, title }: { languageId: string; title: string }) {
  const format = sourceFormats[languageId];
  const draft = useSourceDraft(languageId, 'playground', format.starter);
  if (!draft.loaded) return <Loading text={t("Открываем черновик…")} />;
  return <div className="learning-page free-workspace">
    <div className="workspace-heading"><div className="workspace-title"><FileCode size={24} /><div><p className="workspace-eyebrow">{t("ЧЕРНОВИК · ИСПОЛНИТЕЛЬ В РАЗРАБОТКЕ")}</p><h1>{title}</h1></div></div>{!isAndroidPreview() && (<button className="icon-button" aria-label={t("Скачать код")} onClick={() => downloadJson('codepath-' + languageId + '-playground.json', { language: languageId, source: draft.source })}><Download size={18} /></button>)}</div>
    <p className="playground-support">{t("Код можно писать, сохранять и скачать. Выполнение ")}{title}{t(" пока недоступно — другой язык не запускается вместо него.")}</p>
    <section className="code-panel draft-only-panel" aria-label={t("Редактор черновика")}><div className="editor-toolbar"><span className="python-file">{format.fileName}</span><EditorSettingsAccess /></div>
      <div className="monaco-container"><Suspense fallback={<Loading text={t("Загружаем редактор…")} />}><SourceEditor language={format.language} path={languageId + '/playground/' + format.fileName} value={draft.source} onChange={draft.update} /></Suspense></div>
      <div className="editor-status" role="status"><span>{draft.status}</span><span>{title} · UTF-8</span></div>
    </section>
  </div>;
}

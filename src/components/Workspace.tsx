import { t, useInterfaceLanguage } from "../i18n/locale";
import { isAndroidPreview } from '../platform/environment';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { ArrowLeft, BookOpen, CheckCheck, CodeXml, Download, Eye, LoaderCircle, Play, RotateCcw, ShieldCheck, Sparkles } from 'lucide-react';
import type { CodeFiles, FileName, Lesson, TestResult } from '../domain/types';
import { loadDraft, saveDraft } from '../storage/database';
import { useLearning } from '../state/learning-context';
import { useRuntime } from '../runtime/useRuntime';
import { courseHref, getCourse, getCourseLessons } from '../content/catalog';
import { Button, Loading } from './ui';
import { EditorSettingsAccess } from './EditorSettings';
import { TutorPanel } from './TutorPanel';
import { skillForLesson } from '../learning/skills';
import { TaskPanel } from './TaskPanel';
import { RuntimePreview } from './RuntimePreview';
import { TheoryReference } from './TheoryReference';
import { getLessonFlow } from '../content/lesson-flows';
import { appearanceSettings } from '../appearance/settings';
import { saveDeviceJson } from '../ai/android-assistant';
import { prepareSound, playSound } from '../audio/interface-sounds';
import { useWorkbenchLayout } from './WorkbenchOptions';

const CodeEditor = lazy(() => import('../editor/CodeEditor'));
const fileNames: Record<FileName, string> = { html: 'index.html', css: 'style.css', javascript: 'script.js' };

export function downloadJson(name: string, data: unknown) {
  const json = JSON.stringify(data, null, 2);
  if (typeof window !== 'undefined' && window.CodePathDeviceAssistant) { void saveDeviceJson(name, json).catch(() => {}); return; }
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

interface WorkspaceProps { id: string; starter: CodeFiles; lesson?: Lesson; mode?: 'javascript' }
export function Workspace(props: WorkspaceProps) {
  return <LoadedWorkspace key={props.id} {...props} />;
}

function LoadedWorkspace({ id, starter, lesson, mode }: WorkspaceProps) {
  const [initial, setInitial] = useState<{ files: CodeFiles; temporary: boolean } | null>(null);
  const { notifyStorageError } = useLearning();
  useEffect(() => {
    let disposed = false;
    loadDraft(id).then(stored => {
      if (disposed) return;
      if (stored !== undefined && (!stored || typeof stored.html !== 'string' || typeof stored.css !== 'string' || typeof stored.javascript !== 'string')) {
        throw new Error('Unreadable web draft');
      }
      setInitial({ files: stored ?? { ...starter }, temporary: false });
    }).catch(() => {
      if (disposed) return;
      notifyStorageError();
      setInitial({ files: { ...starter }, temporary: true });
    });
    return () => { disposed = true; };
  }, [id, starter, notifyStorageError]);
  return initial ? <WorkspaceEditor initial={initial.files} temporary={initial.temporary} id={id} starter={starter} lesson={lesson} mode={mode} /> : <Loading text={t("Открываем ваши файлы…")} />;
}

function WorkspaceEditor({ initial, temporary, id, starter, lesson, mode }: WorkspaceProps & { initial: CodeFiles; temporary: boolean }) {
  const language = useInterfaceLanguage();
  const temporaryWarning = language === 'en'
    ? 'Could not open the saved files. Edits are temporary; copy them before reloading.'
    : 'Не удалось открыть сохранённые файлы. Правки временные; скопируй их перед обновлением.';
  const { recordAttempt, profile, notifyStorageError } = useLearning();
  const workbenchLayout = useWorkbenchLayout();
  const [files, setFiles] = useState(initial);
  const [file, setFile] = useState<FileName>(lesson?.topic === 'CSS' ? 'css' : lesson?.topic === 'JavaScript' || mode === 'javascript' ? 'javascript' : 'html');
  const panelTabs = useRef<HTMLDivElement>(null);
  const [mobileView, setMobileView] = useState<'task' | 'code' | 'preview' | 'mentor'>('code');
  const [resetOpen, setResetOpen] = useState(false);
  const [saveStatus, setSaveStatus] = useState(t("Все изменения сохранены"));
  const saveRevision = useRef(0);
  const onChecked = (results: TestResult[]) => {
    if (lesson) {
      recordAttempt(lesson.id, results);
      if (results.length && results.every(result => result.passed)) playSound(profile.completed[lesson.id] ? 'exercise' : 'lesson');
      else if (results.some(result => !result.passed)) playSound('error');
    }
  };
  const runtime = useRuntime(onChecked);
  const course = lesson ? getCourse(lesson.courseId) : undefined;
  const courseLessons = lesson ? getCourseLessons(lesson.courseId) : [];
  const lessonIndex = courseLessons.findIndex((item) => item.id === lesson?.id);
  const next = lesson ? courseLessons[lessonIndex + 1] : undefined;

  useEffect(() => { runtime.run(initial); }, [initial, runtime.run]);
  useEffect(() => {
    if (!resetOpen) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setResetOpen(false);
      if (event.key === 'Tab') {
        const buttons = document.querySelectorAll<HTMLButtonElement>('.confirm-dialog button');
        const first = buttons[0];
        const last = buttons[buttons.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    window.addEventListener('keydown', close);
    return () => { window.removeEventListener('keydown', close); document.querySelector<HTMLButtonElement>('[data-reset-code]')?.focus(); };
  }, [resetOpen]);

  function updateFiles(nextFiles: CodeFiles) {
    setFiles(nextFiles);
    runtime.invalidate();
    // An unsuccessful read is not an empty workspace: never replace the unread bundle.
    if (temporary) return;
    setSaveStatus(t("Сохраняем…"));
    const revision = ++saveRevision.current;
    void saveDraft(id, nextFiles).then(() => { if (saveRevision.current === revision) setSaveStatus(t("Все изменения сохранены")); }).catch(() => { if (saveRevision.current === revision) setSaveStatus(t("Не удалось сохранить")); notifyStorageError(); });
  }
  function execute(check = false) {
    void prepareSound(appearanceSettings(profile.settings.appearance).sounds);
    runtime.run(files, check ? lesson?.tests : []);
    if (panelTabs.current?.offsetWidth) setMobileView('preview');
  }
  return <div data-workbench-layout={workbenchLayout} className={`learning-page practice-studio ${lesson ? '' : 'free-workspace'}`}>
    <div className="workspace-heading"><div className="workspace-title"><a href={course ? courseHref(course.id) : '#/'} className="icon-button" aria-label={t("Назад")}><ArrowLeft size={19} /></a><div><div className="workspace-eyebrow">{lesson ? ["", (course?.title.toLocaleUpperCase('ru')), t(" / ЗАНЯТИЕ "), (lessonIndex + 1), t(" ИЗ "), (courseLessons.length), ""].join('') : 'HTML / CSS / JAVASCRIPT'}</div><h1>{lesson?.title ?? (mode === 'javascript' ? t("Песочница JavaScript") : t("Веб-песочница"))}</h1></div></div><div className="workspace-actions studio-header-actions">{!isAndroidPreview() && (<button className="icon-button" aria-label={t("Скачать код")} title={t("Скачать все файлы в JSON")} onClick={() => downloadJson(`codepath-${id}.json`, files)}><Download size={18} /></button>)}<Button variant="secondary" onClick={() => setMobileView("mentor")}><Sparkles size={16} />{t("Спросить ИИ")}</Button></div></div>

    {lesson && !getLessonFlow(lesson.id) && <div className="workspace-theory-access"><TheoryReference title={lesson.title} theory={lesson.theory} /></div>}
    {!lesson && <p className="playground-support">{mode === 'javascript' ? t("JavaScript выполняется в веб-среде. HTML и CSS доступны для страницы; этот черновик независим от общей веб-песочницы.") : t("Эта песочница выполняет только HTML, CSS и JavaScript. Python доступен отдельно в выборе среды.")}</p>}
    <div ref={panelTabs} className="mobile-workspace-tabs" aria-label={t("Панели рабочего пространства")}>{lesson && <button aria-pressed={mobileView === 'task'} onClick={() => setMobileView('task')}><BookOpen size={16} />{t("Задание")}</button>}<button data-guide-panel="code" aria-pressed={mobileView === 'code'} onClick={() => setMobileView('code')}><CodeXml size={16} />{t("Код")}</button><button data-guide-panel="preview" aria-pressed={mobileView === 'preview'} onClick={() => setMobileView('preview')}><Eye size={16} />{t("Результат")}</button><button aria-pressed={mobileView === "mentor"} onClick={() => setMobileView("mentor")}><Sparkles size={16} />{t("ИИ")}</button></div>
    <div className="workspace-layout practice-grid" data-mobile-view={mobileView}>
      {lesson && <TaskPanel lesson={lesson} onEdit={() => setMobileView('code')} />}
      <section className="code-panel" aria-label={t("Редактор кода")}>
        <div className="editor-toolbar">
          <div data-guide-target="files" className="editor-tabs" role="tablist" aria-label={t("Файлы проекта")} onKeyDown={(event) => {
            const order: FileName[] = ['html', 'css', 'javascript'];
            if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
            event.preventDefault();
            const index = event.key === 'Home' ? 0 : event.key === 'End' ? 2 : (order.indexOf(file) + (event.key === 'ArrowRight' ? 1 : 2)) % 3;
            setFile(order[index]);
            event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[index].focus();
          }}>
            {(['html', 'css', 'javascript'] as const).map((item) => <button key={item} id={`tab-${item}`} role="tab" aria-controls="editor-panel" aria-selected={file === item} tabIndex={file === item ? 0 : -1} onClick={() => setFile(item)}><span className={`file-dot file-${item}`} />{fileNames[item]}</button>)}
          </div>
          <EditorSettingsAccess /><button className="reset-button" data-reset-code aria-label={t("Вернуть исходный код")} title={t("Вернуть исходный код")} onClick={() => setResetOpen(true)}><RotateCcw size={15} /></button>
        </div>
        <div data-guide-target="editor" className="monaco-container" id="editor-panel" role="tabpanel" aria-labelledby={`tab-${file}`}>
          <Suspense fallback={<Loading text={t("Загружаем редактор…")} />}><CodeEditor files={files} file={file} id={id} onChange={(value) => updateFiles({ ...files, [file]: value })} onRun={() => execute()} /></Suspense>
        </div>
        <div className="practice-runbar"><p>{t("Запусти код, затем проверь решение.")}</p><div className="workspace-actions"><Button aria-label={t("Запустить")} data-feedback="run" data-guide-target="run" variant="secondary" onClick={() => execute()} disabled={runtime.status === 'running'}><Play size={15} />{t("Запустить")}<span className="keyboard-hint">⌘ ↵</span></Button>{lesson && <Button data-feedback="check" data-guide-target="check" onClick={() => execute(true)} disabled={runtime.status === 'running'}>{runtime.status === 'running' ? <LoaderCircle size={16} className="spin" /> : <CheckCheck size={16} />}{t("Проверить")}</Button>}</div></div>
        <div className="editor-status" role="status"><span>{temporary ? temporaryWarning : saveStatus !== t('Все изменения сохранены') && <><span className={saveStatus === t("Не удалось сохранить") ? 'status-dot error-dot' : 'status-dot'} />{saveStatus}</>}</span><span>UTF-8<span className="status-spacer">·</span>{file === 'javascript' ? 'JavaScript' : file.toUpperCase()}</span></div>
      </section>
      <RuntimePreview runtime={runtime} onRun={() => execute()} next={next} />
      <aside className="practice-mentor-panel"><TutorPanel compact workbench languageId={lesson ? skillForLesson(lesson.id)?.languageId ?? lesson.topic.toLowerCase() : mode ?? "html"} exercise={lesson ? { lessonId: lesson.id, exerciseId: lesson.id, task: lesson.intro, code: JSON.stringify(files), stdout: runtime.logs.map(log => log.message).join("\n"), error: runtime.logs.filter(log => log.level === "error").map(log => log.message).join("\n"), helpLevel: 0, solutionViewed: false } : undefined} /></aside>
    </div>
    {mobileView === 'preview' && <div className="result-mobile-actions mobile-panel-action"><Button variant="secondary" onClick={() => setMobileView('code')}>{t("Вернуться к коду")}</Button></div>}
    <div className="workspace-footer"><span><ShieldCheck size={13} />{t("Изолированная среда · HTML / CSS / JavaScript")}</span>{!temporary && <span>{lesson && profile.completed[lesson.id] ? t("Занятие завершено ✓") : t("Ваш код сохраняется автоматически")}</span>}</div>
    {resetOpen && <div className="modal-backdrop" onClick={() => setResetOpen(false)}><div className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="reset-title" onClick={(event) => event.stopPropagation()}><RotateCcw size={25} /><h2 id="reset-title">{t("Начнём с чистого листа?")}</h2><p>{t("Код этого занятия заменится исходной заготовкой. Завершённые занятия и история сохранятся.")}</p><div><Button variant="secondary" autoFocus onClick={() => setResetOpen(false)}>{t("Оставить мой код")}</Button><Button onClick={() => { updateFiles({ ...starter }); setResetOpen(false); }}>{t("Вернуть заготовку")}</Button></div></div></div>}
  </div>;
}

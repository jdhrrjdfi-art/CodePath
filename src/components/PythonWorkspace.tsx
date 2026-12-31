import { t } from "../i18n/locale";
import { isAndroidPreview } from '../platform/environment';
import { variableSyntaxNote } from '../content/variable-contracts.mjs';
import { prepareSound } from '../audio/interface-sounds';
import { appearanceSettings } from '../appearance/settings';
import { calculationSyntaxNote } from '../content/calculation-contracts.mjs';
import { EditorSettingsAccess } from './EditorSettings';
import { useSurfaceMotion } from '../appearance/motion';
import { useRef } from 'react';
import { flushSync } from 'react-dom';
import { TutorPanel } from './TutorPanel';
import { failureFromAssessment, type TutorFailure } from '../ai/error-help';
import { lazy, Suspense, useEffect, useState } from 'react';
import { ArrowLeft, BookOpen, CheckCheck, CodeXml, Download, Eye, Play, Sparkles, Square } from 'lucide-react';
import type { PythonExercise, PythonLesson } from '../domain/python';
import { useSourceDraft } from '../editor/useSourceDraft';
import { useLearning } from '../state/learning-context';
import { useExerciseRuntime } from '../learning/useExerciseRuntime';
import { practiceProgress } from '../learning/practice-progress';
import { rawPythonProblem } from '../learning/exercise-feedback';
import { courseHref } from '../content/catalog';
import { Button, Loading } from './ui';
import { TaskPanel } from './TaskPanel';
import {LastRun} from './LastRun';
import { PythonResult } from './PythonResult';
import { usePythonGuide } from './PythonGuide';
import { downloadJson } from './Workspace';
import { useWorkbenchLayout } from './WorkbenchOptions';
import { PythonTracePanel } from './PythonTracePanel';
import { LiveDebuggerPanel } from './LiveDebuggerPanel';
import { useRuntimeCatalog } from '../runtime/useRuntimeCatalog';
import { usePythonDiagnostics } from '../editor/usePythonDiagnostics';

const SourceEditor = lazy(() => import('../editor/CodeEditor').then((module) => ({ default: module.SourceEditor })));

interface WorkspaceProps { onBusyChange?: (busy: boolean) => void; variantId?: string; id: string; starter: string; lesson?: PythonLesson; exercise?: PythonExercise; next?: () => void; nextLabel?: string; reinforcementOf?: string; onReinforce?: () => void }

export function PythonWorkspace({ id, starter, ...props }: WorkspaceProps) {
  const draft = useSourceDraft('python', id, starter);
  if(id==='playground')return <PythonPlayground draft={draft} id={id} {...props}/>;
  return draft.loaded ? <PythonEditor draft={draft} id={id} {...props} /> : <Loading text={t("Открываем код…")} />;
}

function PythonPlayground(props:Omit<WorkspaceProps,'starter'> & {draft:ReturnType<typeof useSourceDraft>}){
  const input=useSourceDraft('python','playground-stdin','');
  return input.loaded&&props.draft.loaded?<PythonEditor {...props} input={input}/>:<Loading text={t("Открываем код…")}/>;
}

function PythonEditor({ draft, input, id, lesson, exercise, next, nextLabel, reinforcementOf, variantId, onBusyChange }: Omit<WorkspaceProps, 'starter'> & { draft: ReturnType<typeof useSourceDraft>;input?:ReturnType<typeof useSourceDraft> }) {
  const { checkExercise, checkVariant, requestVariantHelp, profile, requestExerciseHelp } = useLearning();
  const surface = useRef<HTMLDivElement>(null);
  const sourceEditor = useRef<HTMLDivElement>(null);
  const workbenchLayout = useWorkbenchLayout();
  useSurfaceMotion(surface, id, 'reveal');
  const source = draft.source;
  const runtimes = useRuntimeCatalog();
  const syntax = usePythonDiagnostics({ 'main.py': source });
  const saveStatus = draft.status;
  const [mobileView, setMobileView] = useState<'task' | 'code' | 'preview' | 'mentor'>('code');
  const [failure, setFailure] = useState<TutorFailure | null>(null);
  const [lessonInput, setStdin] = useState('');
  const stdin=input?.source??lessonInput;
  const runtime = useExerciseRuntime(assessment => {
    if (variantId) checkVariant(variantId, assessment); else checkExercise(assessment);
    setFailure(failureFromAssessment(assessment, crypto.randomUUID()));
  });
  useEffect(() => { onBusyChange?.(runtime.busy); }, [runtime.busy, onBusyChange]);
  useEffect(() => () => onBusyChange?.(false), [onBusyChange]);
  const rawFailure = useRef<string | null>(null);
  useEffect(() => {
    if (!failure || window.innerWidth > 760) return;
    const frame = requestAnimationFrame(() => surface.current?.querySelector('.result-panel')?.scrollIntoView({ block: 'start', behavior: 'instant' }));
    return () => cancelAnimationFrame(frame);
  }, [failure?.id]);
  const guide = usePythonGuide();
  const exerciseProgress = lesson && exercise ? practiceProgress(profile, lesson).exercises[reinforcementOf ?? exercise.id] : undefined;
  const help = (variantId ? profile.exerciseVariants?.items[variantId]?.help : reinforcementOf ? exerciseProgress?.reinforcement?.help : exerciseProgress?.help) ?? { hintLevel: 0 };

  useEffect(() => {
    if (!lesson || !exercise || runtime.busy || runtime.assessment || !runtime.execution || !rawPythonProblem(runtime.execution)) return;
    const signature = source + '\0' + runtime.execution.error;
    if (rawFailure.current === signature) return;
    rawFailure.current = signature;
    setFailure({ id: crypto.randomUUID(), exercise: { lessonId: lesson.id, exerciseId: exercise.id, task: exercise.prompt, code: source, stdout: runtime.execution.stdout, error: runtime.execution.error ?? '', helpLevel: help.hintLevel, solutionViewed: Boolean(help.solutionViewedAt || help.relatedSolutionViewedAt) } });
  }, [runtime.execution, runtime.busy, runtime.assessment, lesson, exercise, source, help]);

  function updateSource(value: string) {
    if (draft.update(value)) { rawFailure.current = null; setFailure(null); runtime.invalidate(); }
  }
  function execute(check = false) {
    if (runtime.busy) return;
    setFailure(null);
    rawFailure.current = null;
    prepareSound(appearanceSettings(profile.settings.appearance).sounds);
    runtime.run(source, check && lesson && exercise ? { lesson, exercise, help, reinforcementOf } : undefined, stdin);
    if (window.innerWidth <= 760) setMobileView('preview');
  }
  function edit() {
    // Reveal the hidden panel before focusing, within the user's tap.
    if (mobileView !== 'code') flushSync(() => setMobileView('code'));
    sourceEditor.current?.querySelector<HTMLElement>('textarea.mobile-code-input, [role="textbox"]')?.focus();
  }
  return <div ref={surface} data-workbench-layout={workbenchLayout} className={'learning-page python-workspace practice-studio' + (lesson ? '' : ' free-workspace')}>
    <div className="workspace-heading"><div className="workspace-title"><a href={lesson ? courseHref(lesson.courseId) : '#/playground'} className="icon-button" aria-label={t("Назад")}><ArrowLeft size={19} /></a><div><div className="workspace-eyebrow">PYTHON / {lesson ? t("ПЕРВЫЕ ШАГИ") : t("СВОБОДНАЯ ПРАКТИКА")}</div><h1>{lesson?.title ?? (isAndroidPreview() ? "Python" : t("Песочница Python"))}</h1></div></div>
      <div className="workspace-actions studio-header-actions">{!isAndroidPreview() && <button className="icon-button" aria-label={t("Скачать код")} onClick={() => downloadJson('codepath-python-' + id + '.json', { language: 'python', source })}><Download size={18} /></button>}<Button variant="secondary" onClick={() => { setMobileView("mentor"); requestAnimationFrame(() => surface.current?.querySelector(".practice-mentor-panel")?.scrollIntoView({ block: "nearest", behavior: "smooth" })); }}><Sparkles size={16} />{t("Спросить ИИ")}</Button></div>
    </div>
    <div className="mobile-workspace-tabs" aria-label={t("Панели рабочего пространства")}>{lesson && <button aria-pressed={mobileView === 'task'} onClick={() => setMobileView('task')}><BookOpen size={16} />{t("Задание")}</button>}<button data-guide-panel="code" aria-pressed={mobileView === 'code'} onClick={edit}><CodeXml size={16} />{t("Мой код")}</button><button data-guide-panel="preview" aria-pressed={mobileView === 'preview'} onClick={() => setMobileView('preview')}><Eye size={16} />{t("Результат")}</button><button aria-pressed={mobileView === 'mentor'} onClick={() => setMobileView('mentor')}><Sparkles size={16} />{t("ИИ")}</button></div>
    {lesson && exercise?.id === lesson.exercises[0].id && <p className="panel-step-note">{mobileView === 'task' ? t("Здесь цель упражнения. Прочитай её, затем перейди к своему коду.") : mobileView === 'code' ? t("В main.py ты пишешь программу. «Запустить» показывает, что она делает.") : t("Здесь вывод программы. «Проверить» сравнивает результат с условием задания.")}</p>}
    <div className="workspace-layout practice-grid" data-mobile-view={mobileView}>
      {lesson && exercise && <TaskPanel help={false} verificationNote={exercise.rule.kind === 'calculation' && exercise.rule.contract ? calculationSyntaxNote : (exercise.rule.kind === 'variable' || exercise.rule.kind === 'state-sequence') ? variableSyntaxNote : undefined} title={exercise.title} onEdit={edit} lesson={{ ...lesson, intro: exercise.prompt, objectives: exercise.objectives.filter(item => item !== exercise.prompt).length ? exercise.objectives.filter(item => item !== exercise.prompt) : exercise.rule.kind === 'calculation' ? [exercise.rule.contract?.expression ? t("Используй данные из условия в расчёте.") : t("Выбери свои числа и арифметические действия."), t("Покажи числовой результат одной строкой.")] : exercise.rule.kind === 'variable' ? [t("Сохрани значение под понятным именем."), t("Выведи значение через это имя.")] : exercise.rule.kind === 'two-lines' ? [t("Две непустые строки."), t("Два вызова print, по одному на строку.")] : [t("Одна непустая строка через print.")] }} />}
      <section className="code-panel" aria-label={t("Редактор кода")}><div className="editor-toolbar"><div data-guide-target="files" className="editor-tabs"><span className="python-file"><CodeXml size={14} />main.py</span></div><EditorSettingsAccess /></div>
        {(guide.target === 'files' || guide.target === 'editor') && guide.content}
        <div ref={sourceEditor} data-guide-target="editor" className="monaco-container"><Suspense fallback={<Loading text={t("Загружаем редактор…")} />}><SourceEditor path={'python/' + id + '/main.py'} language="python" value={source} onChange={updateSource} onRun={() => execute()} diagnostics={syntax.diagnostics} /></Suspense></div>
        {(guide.target === 'run' || guide.target === 'check') && <div className="python-action-guide">{guide.content}</div>}
        <div className="practice-runbar">{!isAndroidPreview() && <p>{t('Запусти код, затем проверь решение.')}</p>}<div className="workspace-actions">
        {runtime.busy ? <Button variant="secondary" onClick={runtime.stop}><Square size={14} />{t("Остановить")}</Button> : <Button data-feedback="run" data-guide-target="run" variant="secondary" onClick={() => execute()}><Play size={15} />{t("Запустить")}</Button>}
        {exercise && <Button data-feedback="check" data-guide-target="check" onClick={() => execute(true)} disabled={runtime.busy}><CheckCheck size={16} />{t("Проверить")}</Button>}
      </div></div>
        <details className="python-input"><summary>{t('Ввод программы · input()')}</summary><label>{t('Строки для input()')}<textarea aria-label={t('Строки для input()')} maxLength={16000} value={stdin} onChange={event => { if(input)input.update(event.target.value);else setStdin(event.target.value); runtime.invalidate(); }} /></label><p>{t('Каждый input() читает следующую строку. После последней строки — конец ввода.')}</p></details>
        {input&&<LastRun language="python" busy={runtime.busy} result={runtime.execution}/>}
        {runtimes?.languages.find(item=>item.id==='python')?.debugger&&<LiveDebuggerPanel project={{language:'python',entry:'main.py',files:{'main.py':source},stdin}}/>}
        <PythonTracePanel source={source} options={{ stdin }} disabled={runtime.busy} />
        <details className="python-input"><summary>{t('Диагностика Python')}</summary><Button variant="secondary" disabled={syntax.busy || runtime.busy} onClick={() => void syntax.check()}>{t('Проверить синтаксис')}</Button><p role="status">{syntax.status}</p>{syntax.diagnostics.map(item => <p key={item.file}>{item.file}:{item.line}:{item.column} · {item.message}</p>)}</details>
        <div className="editor-status" role="status"><span>{saveStatus !== t('Все изменения сохранены') && <><span className={saveStatus === t("Не удалось сохранить") ? 'status-dot error-dot' : 'status-dot'} />{saveStatus}</>}</span><span>Python · UTF-8</span></div>
      </section>
      <PythonResult nextLabel={nextLabel} runtime={runtime} source={source} exercise={exercise} help={help} onRun={() => execute()} onNext={next} onEdit={edit} onCheck={exercise ? () => execute(true) : undefined} reinforcement={Boolean(reinforcementOf || variantId)} guide={guide.target === 'preview' ? guide.content : null}
        mentor={failure ? <Button variant="secondary" className="mobile-panel-action" onClick={() => setMobileView('mentor')}><Sparkles size={16} />{t("Спросить ИИ")}</Button> : undefined} />
      <aside className="practice-mentor-panel">{lesson && exercise ? <TutorPanel compact workbench failure={failure} languageId="python" exercise={{ lessonId: lesson.id, exerciseId: exercise.id, task: exercise.prompt, code: source, stdout: runtime.execution?.stdout ?? '', error: runtime.execution?.error ?? '', helpLevel: help.hintLevel, solutionViewed: Boolean(help.solutionViewedAt || help.relatedSolutionViewedAt), checks: runtime.assessment ? [...runtime.assessment.results.map(result => ({ id: result.id, passed: result.passed, message: result.message })), ...(runtime.assessment.contract?.checks.map(check => ({ id: check.kind, passed: check.passed, message: check.message })) ?? [])].slice(0, 10) : undefined }} onHelp={solution => variantId ? requestVariantHelp(variantId, solution ? 'solution' : 'hint') : requestExerciseHelp(lesson.id, reinforcementOf ?? exercise.id, solution ? 'solution' : 'hint', Boolean(reinforcementOf))} /> : <TutorPanel compact workbench languageId="python" />}</aside>
    </div>
    <div className="workspace-footer"><span>{t("Код сохраняется на этом устройстве")}</span>{exercise && <span>{t("Можно вернуться к любому пройденному упражнению")}</span>}</div>
  </div>;
}

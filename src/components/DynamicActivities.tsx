import {ReviewedCodeActivity} from './ReviewedCodeActivity';
import {preparedCourseId} from '../content/prepared/catalog';
import { t } from "../i18n/locale";
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { DynamicActivity, DynamicProgram, FormulaCheck, PythonPractice, GeneratedMaterial } from '../domain/dynamic';
import type { TutorExercise } from '../ai/contracts';
import type { TutorFailure } from '../ai/error-help';
import { activityProgress, dynamicProgress } from '../learning/dynamic';
import { codeActivity } from '../content/dynamic-activities.mjs';
import { formulaLabel } from '../content/dynamic-contract.mjs';
import { checkPractice } from '../learning/dynamic-runtime';
import { useSourceDraft } from '../editor/useSourceDraft';
import { PythonSession } from '../runtime/python/session';
import type { ConsoleExecution } from '../runtime/contracts';
import { useLearning } from '../state/learning-context';
import { useSurfaceMotion } from '../appearance/motion';
import { surfaceMotion } from '../appearance/motion';
import { LessonText } from './LessonText';
import { editorOptions } from '../editor/preferences';
import type { CSSProperties } from 'react';
import { EditorSettingsAccess } from './EditorSettings';
import { TutorPanel } from './TutorPanel';
import { Button, Loading, ProgressBar } from './ui';
import { useWorkbenchLayout } from './WorkbenchOptions';
const visibleOutput = (value: string) => value.replaceAll(' ', '·').replaceAll('\t', '⇥').replaceAll('\n', '⏎\n');

const SourceEditor = lazy(() => import('../editor/CodeEditor').then(module => ({ default: module.SourceEditor })));
const labels = { 'single-choice': 'Один ответ', 'multiple-choice': 'Несколько ответов', 'find-error': 'Найди ошибку', 'write-code': 'Напиши код', 'repair-code': 'Исправь код', 'remove-line': 'Убери лишнюю строку' };

export function DynamicActivities({ material, program, nodeId }: { material: GeneratedMaterial; program: DynamicProgram; nodeId: string }) {
  const { profile, dispatchDynamic } = useLearning();
  const items = material.content.activitySet!.items;
  const state = dynamicProgress(program, nodeId).activities;
  const index = Math.max(0, items.findIndex(item => item.id === state?.currentId));
  const activity = items[index];
  const progress = activityProgress(program, nodeId, activity.id);
  const passed = progress.attempts.some(attempt => attempt.passed);
  const done = items.filter(item => activityProgress(program, nodeId, item.id).attempts.some(attempt => attempt.passed)).length;
  const surface = useRef<HTMLElement>(null);
  const previousActivity = useRef(activity.id);
  useEffect(() => {
    if (previousActivity.current === activity.id) return;
    previousActivity.current = activity.id;
    surface.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
  }, [activity.id]);
  useSurfaceMotion(surface, activity.id, 'page');
  const title = activity.options.some(option => option.trim() === activity.title.trim()) ? t(labels[activity.kind]) : activity.title;
  const props = { activity, material, program, nodeId };
  return <section className="dynamic-activities panel" aria-label={t("Задания персональной темы")} tabIndex={-1} ref={surface} style={{'--lesson-code-font':editorOptions(profile.settings).fontFamily} as CSSProperties}>
    <header><p className="eyebrow">{t("ЗАДАНИЕ ")}{index + 1}{t(" ИЗ ")}{items.length} · {t(labels[activity.kind])}</p><h2>{title}</h2><div className="dynamic-task"><LessonText text={activity.prompt}/></div></header>
    <ProgressBar value={done / items.length * 100} label={t("Задания этой темы")} />
    <p className="sr-only">{done}{t(" из ")}{items.length}{t(" выполнено")}</p>
    {codeActivity(activity) && material.content.practice.kind === 'model-review-v1' ? <ReviewedCodeActivity key={activity.id} {...props}/> : codeActivity(activity) && material.content.practice.kind !== 'unavailable' ? <CodeActivity key={activity.id} {...props} spec={material.content.practice as PythonPractice} /> : <QuestionActivity key={activity.id} {...props} />}
    {passed && <div className="test-success" role="status"><p>{codeActivity(activity) ? material.content.practice.kind === 'model-review-v1' ? material.content.practice.verification ? t("Программа прошла реальные тесты на сервере") : t("Решение принято ИИ. Это оценка модели, не результат выполнения программы") : t("Программа прошла реальные тесты Python.") : t(program.providerKind==='prepared'?"Ответ совпал с ключом готового курса":"Ответ совпал с ключом модели. Это самопроверка теории, не подтверждение практического навыка.")}</p>{progress.solutionViewedAt || progress.hintLevel > 0 || progress.attempts.some(attempt => attempt.passed && attempt.assisted) ? <p>{t("Помощь учтена отдельно от самостоятельного решения.")}</p> : null}
      {index < items.length - 1 ? <Button onClick={() => dispatchDynamic({ kind: 'activity-select', programId: program.id, nodeId, activityId: items[index + 1].id })}>{t("Следующее задание")}</Button> : done === items.length ? <a className="button button-primary" href={program.providerKind==='prepared'?'#/prepared/'+preparedCourseId:'#/studio/' + program.id}>{t("Вернуться к программе")}</a> : <p>{t("Остались задания. Выбери их в списке ниже.")}</p>}</div>}
    <nav className="dynamic-activity-navigation" aria-label={t("Задания темы")}>{items.map((item, position) => <Button variant="ghost" key={item.id} aria-label={t('Задание')+' '+(position+1)+': '+t(labels[item.kind])} aria-current={item.id === activity.id ? 'step' : undefined} onClick={() => dispatchDynamic({ kind: 'activity-select', programId: program.id, nodeId, activityId: item.id })}>{position + 1}{activityProgress(program, nodeId, item.id).attempts.some(attempt => attempt.passed) ? ' ✓' : ''}</Button>)}</nav>
  </section>;
}
interface ActivityProps { activity: DynamicActivity; material: GeneratedMaterial; program: DynamicProgram; nodeId: string }
function QuestionActivity({ activity, program, nodeId }: ActivityProps) {
  const { dispatchDynamic } = useLearning();
  const progress = activityProgress(program, nodeId, activity.id);
  const [answers, setAnswers] = useState<number[]>(progress.attempts.at(-1)?.answers ?? []);
  const [submitted, setSubmitted] = useState(false);
  const multiple = activity.kind === 'multiple-choice';
  const last = progress.attempts.at(-1);
  const help: TutorExercise = { lessonId: nodeId, exerciseId: activity.id, task: t("Самопроверка теории по ключу модели, не выполнение Python. ") + activity.prompt + t("\nВарианты: ") + activity.options.join('; '), code: '', stdout: t("Выбрано: ") + answers.map(answer => activity.options[answer]).join('; '), error: submitted && !last?.passed ? t("Ответ не совпал с ключом модели; ключ не прошёл независимую предметную проверку.") : '', helpLevel: progress.hintLevel, solutionViewed: Boolean(progress.solutionViewedAt) };
  const [failure, setFailure] = useState<TutorFailure | null>(null);
  return <div className="dynamic-question">
    {multiple && <p className="lesson-choice-note">{t('Выбери все подходящие варианты')}</p>}
    <fieldset><legend className="sr-only">{multiple ? t("Подходящие ответы") : t("Твой ответ")}</legend>{activity.options.map((option, index) => <label className="choice-card" data-motion-item key={index}>
      <input type={multiple ? 'checkbox' : 'radio'} name={'activity-' + activity.id} checked={answers.includes(index)} onChange={event => { surfaceMotion(event.currentTarget.closest('label'),'select'); setSubmitted(false); setFailure(null); setAnswers(multiple ? answers.includes(index) ? answers.filter(answer => answer !== index) : [...answers, index] : [index]); }} /><LessonText text={option} pairedOutput={activity.kind==='find-error'}/>
    </label>)}</fieldset>
    <Button disabled={!answers.length || progress.attempts.length >= 200} onClick={() => { dispatchDynamic({ kind: 'activity-answer', programId: program.id, nodeId, activityId: activity.id, answers }); setSubmitted(true); setFailure(answers.length === activity.answers.length && answers.every(answer => activity.answers.includes(answer)) ? null : { id: crypto.randomUUID(), exercise: { ...help, error: t("Ответ не совпал с ключом модели. Объясни тему без готового ответа; сам ключ тоже может ошибаться.") } }); }}>{t("Проверить ответ")}</Button>
    {progress.attempts.length >= 200 && <p role="alert">{t("Для этого задания сохранено 200 попыток. Прежняя история не удалена.")}</p>}
    {submitted && last && <p role="status">{last.passed ? activity.explanation : t("Ответ пока не совпал с ключом. Сравни каждый вариант с объяснением в теории. Готовый ответ можно открыть отдельно.")}</p>}
    <Button variant="ghost" className="lesson-reveal" onClick={() => dispatchDynamic({ kind: 'activity-solution', programId: program.id, nodeId, activityId: activity.id })}>{t("Показать разбор и ответ")}</Button>
    {progress.solutionViewedAt && <div className="revealed-solution"><p>{activity.explanation}</p><p>{t(program.providerKind==='prepared'?"Ответ курса: ":"По ключу модели: ")}{activity.answers.map(answer => activity.options[answer]).join('; ')}</p><p>{t("Разбор отмечен как помощь. Попробуй затем объяснить ответ своими словами.")}</p></div>}
    {program.providerKind!=='prepared'&&<TutorPanel languageId="dynamic" compact exercise={help} failure={failure} dynamicStudy={{ subject: program.request.subject, nodeId, title: activity.title }} onHelp={solution => dispatchDynamic({ kind: solution ? 'activity-solution' : 'activity-hint', programId: program.id, nodeId, activityId: activity.id })} />}
  </div>;
}
function CodeActivity({ activity, material, program, nodeId, spec }: ActivityProps & { spec: PythonPractice }) {
  const { profile, dispatchDynamic } = useLearning();
  const workbenchLayout = useWorkbenchLayout();
  const [mobileView, setMobileView] = useState<'task' | 'code' | 'preview' | 'mentor'>('code');
  const progress = activityProgress(program, nodeId, activity.id);
  const output = spec.kind === 'python-output-v1';
  const starter = activity.starter ?? (output ? '' : 'def solve(' + spec.parameters.join(', ') + '):\n    pass\n');
  const draft = useSourceDraft('python', 'dynamic:' + program.id + ':' + nodeId + ':' + material.id + ':activity-v1:' + activity.id, starter);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [check, setCheck] = useState<FormulaCheck | null>(progress.attempts.at(-1)?.check ?? null);
  const [checkedCode, setCheckedCode] = useState(progress.attempts.at(-1)?.code ?? '');
  const [execution, setExecution] = useState<ConsoleExecution | null>(null);
  const [failure, setFailure] = useState<TutorFailure | null>(null);
  const request = useRef<AbortController | null>(null), session = useRef<PythonSession | null>(null);
  const result = useRef<HTMLDivElement>(null);
  useSurfaceMotion(result, check ?? execution ?? error, check?.passed ? 'success' : 'result', Boolean(check || execution || error));
  useEffect(() => () => { request.current?.abort(); session.current?.dispose(); }, []);
  useEffect(() => { setFailure(null); }, [draft.source]);
  const task = activity.prompt + (output ? t("\nНужен точный вывод: ") + JSON.stringify(spec.lines.join('\n') + '\n') : t("\nКонтракт: solve(") + spec.parameters.join(', ') + t(") возвращает ") + formulaLabel(spec) + t(". Используй return. Проверяются 8 наборов, а не произвольная семантическая эквивалентность."));
  const help: TutorExercise = { lessonId: nodeId, exerciseId: activity.id, task, code: draft.source, stdout: execution?.stdout ?? '', error: check?.error ?? execution?.error ?? '', helpLevel: progress.hintLevel, solutionViewed: Boolean(progress.solutionViewedAt), checks: check?.rows.map((row, index) => ({ id: 'case-' + index, passed: row.passed, message: t("Вход ") + row.input.join(', ') + t("; ожидалось ") + row.expected + t("; вернулось ") + row.actual })) ?? [] };
  async function run(grade: boolean) {
    if (busy || !draft.loaded || !material.validation?.activitySetVersion) return;
    if (grade && progress.attempts.length >= 200) { setError(t("Для этого задания сохранено 200 попыток. Код и история не удалены.")); return; }
    if (draft.source.length > 12000) { setError(t("Код должен быть короче 12 000 символов. Черновик сохранён.")); return; }
    const controller = new AbortController(); request.current = controller;
    const source = draft.source;
    if (window.innerWidth <= 760) setMobileView('preview');
    setBusy(true); setError(''); setFailure(null); setExecution(null); setCheck(null);
    try {
      if (grade) {
        const assessment = await checkPractice(source, spec, { signal: controller.signal });
        controller.signal.throwIfAborted();
        dispatchDynamic({ kind: 'activity-attempt', programId: program.id, nodeId, activityId: activity.id, code: source, check: assessment });
        setCheckedCode(source); setCheck(assessment);
        if (!assessment.passed) setFailure({ id: crypto.randomUUID(), exercise: { ...help, code: source, error: assessment.error ?? '', stdout: '', checks: assessment.rows.map((row, index) => ({ id: 'case-' + index, passed: row.passed, message: t("Вход ") + row.input.join(', ') + t("; ожидалось ") + row.expected + t("; вернулось ") + row.actual })) } });
      } else {
        session.current = new PythonSession();
        const output = await session.current.run(source, () => {});
        controller.signal.throwIfAborted(); setExecution(output);
      }
    } catch (problem) { setError(controller.signal.aborted ? t("Остановлено. Код сохранён, зачёта нет.") : (problem as Error).message); }
    finally { session.current?.dispose(); session.current = null; request.current = null; setBusy(false); }
  }
  return <div className="dynamic-workbench practice-studio" data-workbench-layout={workbenchLayout}>
    <div className="dynamic-workbench-toolbar"><p>{t("Запусти код, затем проверь решение.")}</p><Button variant="secondary" onClick={() => setMobileView("mentor")}>{t("Спросить ИИ")}</Button></div>
    <div className="mobile-workspace-tabs" aria-label={t('Панели рабочего пространства')}>
      {(['task', 'code', 'preview', 'mentor'] as const).map(view => <button type="button" key={view} aria-pressed={mobileView === view} onClick={() => setMobileView(view)}>{t(view === 'task' ? 'Задание' : view === 'code' ? 'Мой код' : view === 'mentor' ? 'ИИ' : 'Результат')}</button>)}
    </div>
    <div className="workspace-layout practice-grid" data-mobile-view={mobileView}>
    <aside className="task-panel" aria-label={t('Условие задания')}>
    {output ? <><p className="dynamic-task">{t("Нужен точный вывод:")}</p><pre>{spec.lines.join('\n')}</pre><p>{t("Проверяется фактический вывод программы. Пробелы и переносы строк важны.")}</p></> : <><p className="dynamic-task">{t("Точный контракт: ")}<code>solve({spec.parameters.join(', ')})</code>{t(" должна ")}<strong>{t("вернуть")}</strong> <code>{formulaLabel(spec)}</code>{t(". Не только вывести через print.")}</p>
    <p>{t("Эти задания тренируют разные действия с одной функцией. Проверка запускает Python на восьми входах; она не доказывает корректность произвольного кода на всех возможных данных.")}</p></>}
    <details className="dynamic-task-hints"><summary>{t("Постепенные подсказки")}</summary>{spec.hints.slice(0, progress.hintLevel).map((hint, index) => <p key={index}>{hint}</p>)}<div className="action-group"><Button variant="secondary" disabled={progress.hintLevel >= 3} onClick={() => dispatchDynamic({ kind: 'activity-hint', programId: program.id, nodeId, activityId: activity.id })}>{t("Следующая подсказка")}</Button><Button variant="ghost" onClick={() => dispatchDynamic({ kind: 'activity-solution', programId: program.id, nodeId, activityId: activity.id })}>{t("Показать решение")}</Button></div>{progress.solutionViewedAt && <><pre><code>{spec.reference}</code></pre><p>{t("Просмотр сохранён как помощь. Код не вставлен в редактор; попробуй затем написать его самостоятельно.")}</p></>}</details>
    <Button variant="secondary" className="mobile-panel-action" onClick={() => setMobileView('code')}>{t('Перейти к моему коду')}</Button>
    </aside>
    <section className="code-panel" aria-label={t('Редактор кода')}>
    <div className="editor-toolbar"><span className="python-file">main.py</span><EditorSettingsAccess /></div>
    {!material.validation?.activitySetVersion ? <p role="alert">{t("Этот набор не прошёл проверку настоящим Python. Редактор заблокирован без удаления кода.")}</p> : <>
      {activity.kind === 'remove-line' && <details><summary>{t("Выбрать строку для удаления")}</summary><p>{t("Нажатие удалит только выбранную строку текущего черновика. Проверить результат нужно отдельно.")}</p>{draft.source.split('\n').map((line, index) => <Button key={index} variant="ghost" disabled={busy} onClick={() => draft.update(draft.source.split('\n').filter((_, position) => position !== index).join('\n'))}>{t("Убрать строку ")}{index + 1}: <code>{line || t("пустая")}</code></Button>)}</details>}
      <div className="dynamic-editor monaco-container"><Suspense fallback={<Loading text={t("Загружаем редактор…")} />}>{draft.loaded ? <SourceEditor path={'dynamic/' + program.id + '/' + nodeId + '/' + activity.id + '/main.py'} language="python" value={draft.source} onChange={draft.update} onRun={() => run(false)} /> : <Loading />}</Suspense></div>
      <div className="dynamic-actions practice-runbar"><Button disabled={busy || !draft.loaded} data-feedback="run" onClick={() => void run(false)}>{t("Запустить")}</Button><Button disabled={busy || !draft.loaded} variant="secondary" data-feedback="check" onClick={() => void run(true)}>{t("Проверить")}</Button>{busy && <Button variant="ghost" onClick={() => { request.current?.abort(); session.current?.dispose(); }}>{t("Остановить")}</Button>}</div>
    </>}
    <p role="status">{draft.status}</p>
    </section>
    <section className="result-panel" aria-label={t('Результат выполнения Python')}>
    <div className="preview-toolbar"><strong>{t('Результат')}</strong></div>
    <div ref={result} className="dynamic-workbench-result" aria-live="polite">
      {!busy && !execution && !check && !error && <p>{t('Здесь появится результат запуска или проверки твоего кода.')}</p>}
      {busy && <p role="status">{t("Настоящий Python выполняет программу…")}</p>}{error && <p role="alert">{error}</p>}
      {execution && <div role="log" aria-label={t("Вывод задания")}><pre>{execution.stdout || t("Выполнение без вывода.")}</pre>{execution.error && <details><summary>{t("Ошибка Python")}</summary><pre>{execution.error}</pre></details>}</div>}
      {check && <div className={check.passed ? 'test-success' : 'dynamic-feedback'}><p>{checkedCode !== draft.source ? t("Код изменён после этой проверки. Проверь новую версию.") : check.passed ? t(output ? "Вывод совпал с условием." : "Восемь тестовых входов пройдены.") : check.error ? t("Python не завершил проверку. Посмотри сообщение и строку ошибки.") : t(output ? "Вывод отличается от условия. Сравни текст и переносы строк." : "Программа работает, но возвращает другое значение. Сравни вход и результат.")}</p>{check.error && <><p>{check.error.trim().split('\n').at(-1)}</p><details><summary>{t("Технические подробности")}</summary><pre>{check.error}</pre></details></>}
        {output && <p>{t("В сравнении · обозначает пробел, ⏎ — перевод строки.")}</p>}<ul>{check.rows.map((row, index) => <li key={index}>{row.passed ? '✓' : '✗'}{t(typeof row.expected === "string" ? " Вывод " : " Вход ")}{row.input.join(', ')}{t(": ожидалось ")}{typeof row.expected === "string" ? <pre>{visibleOutput(row.expected)}</pre> : row.expected}{t(", вернулось ")}{typeof row.actual === "string" ? <pre>{visibleOutput(row.actual)}</pre> : row.actual ?? t("не число")}</li>)}</ul></div>}
    </div>
    <Button variant="secondary" className="mobile-panel-action" onClick={() => setMobileView('code')}>{t('Вернуться к коду')}</Button>
    {!profile.aiConsent?.enabled && <p>{t("Без разрешения ИИ не получает код. Обычные проверки и черновик продолжают работать.")}</p>}
    </section><aside className="practice-mentor-panel"><TutorPanel languageId="dynamic" compact workbench exercise={help} failure={failure} dynamicStudy={{ subject: program.request.subject, nodeId, title: program.accepted?.curriculum.nodes.find(node => node.id === nodeId)?.title ?? activity.title }} onHelp={solution => dispatchDynamic({ kind: solution ? 'activity-solution' : 'activity-hint', programId: program.id, nodeId, activityId: activity.id })} /></aside></div>
  </div>;
}

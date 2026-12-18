import { interfaceText, t, useInterfaceLanguage, type InterfaceLanguage } from "../i18n/locale";
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, CircleHelp, Play, Square } from 'lucide-react';
import type { TutorStatus } from '../ai/contracts';
import { generationPending, generationTargetKey } from '../ai/generation-jobs';
import { useGeneration } from '../state/generation-context';
import { GenerationProgress } from '../components/GenerationProgress';
import { Button, Loading } from '../components/ui';
import type { DynamicProgram, FormulaCheck, GeneratedMaterial, TheoryVisualization as TheoryVisualizationData } from '../domain/dynamic';
import { formulaLabel, isComputedQuestion } from '../content/dynamic-contract.mjs';
import { dynamicMaterial, dynamicProgress, dynamicReady, emptyDynamic } from '../learning/dynamic';
import { checkFormula } from '../learning/dynamic-runtime';
const SourceEditor = lazy(() => import('../editor/CodeEditor').then(module => ({ default: module.SourceEditor })));
import { EditorSettingsAccess } from '../components/EditorSettings';
import { useSurfaceMotion } from '../appearance/motion';
import type { CSSProperties } from 'react';
import { editorOptions } from '../editor/preferences';
import { appearanceSettings } from '../appearance/settings';
import { playSound, prepareSound } from '../audio/interface-sounds';
import { useSourceDraft } from '../editor/useSourceDraft';
import type { ConsoleExecution, ExecutionPhase } from '../runtime/contracts';
import { PythonSession } from '../runtime/python/session';
import { useLearning } from '../state/learning-context';
import { DynamicActivities } from '../components/DynamicActivities';
import { practicePace, studyFacts } from '../learning/dynamic-memory';
import { GuidedCourseStatus } from '../components/GuidedLearning';
import { WorkbenchOptions, useWorkbenchLayout } from '../components/WorkbenchOptions';
import { TheoryVisualization } from '../components/TheoryVisualization';
import { HighlightedCode } from '../components/HighlightedCode';
import { preparedCourseId } from '../content/prepared/catalog';
import { originalCourseSuffix } from '../learning/original-course-navigation';
import '../styles/study-flow.css';

const comparableTitle = (value: string) => t(value).normalize('NFKC').toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// Only mark saved text as source-language when the displayed text is still
// the source rather than an incidental dictionary translation.
const sourceTextLang = (text: string, language?: InterfaceLanguage) =>
  t(text) === interfaceText(text) ? language : undefined;

export function DynamicStudy({ program, nodeId, status, mode }: { program: DynamicProgram; nodeId: string; status: TutorStatus; mode?: string }) {
  const { profile } = useLearning();
  const state = profile.dynamicLearning ?? emptyDynamic();
  const material = dynamicMaterial(state, program, nodeId);
  const nodes = program.accepted?.curriculum.nodes ?? [];
  const nodeIndex = nodes.findIndex(item => item.id === nodeId);
  const node = nodes[nodeIndex];
  const sourceLanguage = program.providerKind === 'prepared' ? undefined : program.request.locale;
  const locale = useInterfaceLanguage();
  const generation = useGeneration();
  const target = { kind: 'material' as const, programId: program.id, nodeId };
  const busy = generation.jobs.some(job => generationPending(job) && generationTargetKey(job.target) === generationTargetKey(target));
  async function generate() {
    if (!node || !program.accepted || !status.session || !profile.aiConsent?.enabled || busy) return;
    await generation.start({ intent: 'curriculum-material', request: program.request, curriculum: program.accepted.curriculum, nodeId, revisionNote: practicePace(program), lessonFormat: 'activities-v2', ...(program.personalization?.enabled ? { studyFacts: studyFacts(program,state) } : {}) }, target, status.session);
  }
  return <div className="course-page dynamic-page animate-in">
    <a className="subtle-link" href={'#/studio/' + program.id + originalCourseSuffix(program.id)}><ArrowLeft size={15} />{t("К программе")}</a>
    <header className="page-intro study-flow-intro">
      {node && <p className="study-flow-kicker">{locale === 'en' ? 'Lesson' : 'Урок'} {nodeIndex + 1} / {nodes.length}</p>}
      <h1 lang={node ? sourceTextLang(node.title, sourceLanguage) : undefined}>{t(node?.title ?? 'Тема не найдена')}</h1>
      {node && comparableTitle(node.outcome) !== comparableTitle(node.title) && <p lang={sourceTextLang(node.outcome, sourceLanguage)}>{t(node.outcome)}</p>}
    </header>
    {!node || !dynamicReady(program, nodeId) ? <p>{t("Эта тема пока не открыта: сначала подготовься по её зависимостям. Другой курс вместо неё не назначается.")}</p> : material ? <MaterialStudy key={material.id} material={material} program={program} nodeId={nodeId} mode={mode} /> : program.guide?.enabled ? null : <section className="dynamic-form panel">
      {!status.available&&<p role="status">{t('Помощник не подключён')} <a href="#/settings?section=ai">{t('Настройки ИИ')}</a></p>}
      {!profile.aiConsent?.enabled&&<p><a href="#/settings?section=ai">{t('Настройки ИИ')}</a></p>}
      <Button disabled={busy || !status.available || !profile.aiConsent?.enabled} onClick={generate}>{busy ? (locale === 'en' ? 'Preparing lesson…' : 'Готовим занятие…') : (locale === 'en' ? 'Prepare this lesson' : 'Подготовить занятие')}</Button>
      <GenerationProgress target={target}/>
    </section>}
    {(!material || Boolean(dynamicProgress(program, nodeId).activities?.completedAt)) && <GuidedCourseStatus program={program} /> }
  </div>;
}

export function MaterialStudy({ material, program, nodeId, mode }: { material: GeneratedMaterial; program: DynamicProgram; nodeId: string; mode?: string }) {
  const { profile, dispatchDynamic } = useLearning();
  const workbenchLayout = useWorkbenchLayout();
  const locale = useInterfaceLanguage();
  const content = material.content;
  const sourceLanguage = program.providerKind === 'prepared' ? undefined : program.request.locale;
  const progress = dynamicProgress(program, nodeId);
  // Reader position belongs to this browser history entry, not the learner's progress.
  const storedChapter = window.history.state?.codePathChapter;
  const restoredIndex = storedChapter?.materialId === material.id
    ? Math.max(0, content.sections.findIndex(section => section.id === storedChapter.sectionId)) : 0;
  const [theoryIndex, setTheoryIndex] = useState(restoredIndex);
  useEffect(() => { setTheoryIndex(restoredIndex); }, [restoredIndex, material.id, mode]);
  const theorySection = useRef<HTMLElement>(null);
  const chapterHeading = useRef<HTMLHeadingElement>(null);
  const focusChapter = useRef(false);
  useSurfaceMotion(theorySection, theoryIndex, 'reveal');
  useEffect(() => {
    if (!focusChapter.current) return;
    focusChapter.current = false;
    const heading = chapterHeading.current;
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }, [theoryIndex]);
  function showTheorySection(index: number) {
    if (index === theoryIndex) return;
    const section = content.sections[index];
    if (!section) return;
    try {
      window.history.replaceState({ ...window.history.state, codePathChapter: { materialId: material.id, sectionId: section.id } }, '');
    } catch { /* The current visit still works if the host cannot save history state. */ }
    focusChapter.current = true;
    setTheoryIndex(index);
  }
  const [answer, setAnswer] = useState(-1);
  const [answered, setAnswered] = useState(false);
  const [tab, setTab] = useState<'theory' | 'code' | 'result'>('theory');
  function openTab(next: 'theory' | 'code' | 'result') {
    setTab(next);
    requestAnimationFrame(() => {
      const panel = document.querySelector<HTMLElement>(next === 'code' ? '.dynamic-code' : next === 'result' ? '.dynamic-result' : '.dynamic-theory');
      panel?.scrollIntoView({ block: 'start', behavior: 'instant' });
      if (next === 'code') document.querySelector<HTMLElement>('.dynamic-code [role="textbox"]')?.focus({ preventScroll: true });
      else panel?.focus({ preventScroll: true });
    });
  }
  if (content.activitySet) {
    const rootHref = program.providerKind === 'prepared' ? '#/prepared/' + preparedCourseId : '#/studio/' + program.id;
    const query = new URLSearchParams(window.location.hash.split('?')[1] ?? '');
    const suffix = query.get('original') === '1' ? '?original=1' : '';
    const theoryHref = rootHref + '/' + nodeId;
    const lessonTitle = program.accepted?.curriculum.nodes.find(item => item.id === nodeId)?.title ?? content.title;
    const chapterCount = content.sections.length;
    if (mode === 'practice') return <div className="lesson-content dynamic-practice-page" style={{'--lesson-code-font':editorOptions(profile.settings).fontFamily} as CSSProperties}>
      <a className="button button-secondary dynamic-return-theory" href={theoryHref + suffix}><BookOpen size={17} />{t('Вернуться к теории')}</a>
      {content.practice.kind === 'unavailable' && <p className="dynamic-availability"><strong>{t('Только теория и самопроверка')}</strong> <span lang={sourceLanguage}>{content.practice.reason}</span>{t(' Запустить код для этой темы нельзя, а ответы на вопросы не подтверждают выполнение программы.')}</p>}
      <DynamicActivities material={material} program={program} nodeId={nodeId} />
    </div>;
    return <div className="lesson-content dynamic-theory-page" style={{'--lesson-code-font':editorOptions(profile.settings).fontFamily} as CSSProperties}>
      <article className="dynamic-theory panel study-chapter-card" aria-label={t('Теория персональной темы')}>
        <header className="study-chapter-bar">
          <div className="study-chapter-label"><BookOpen size={17} aria-hidden="true" />
            <span className="learning-source-label">{t(material.providerKind === 'prepared' ? 'Готовый курс' : 'Теория')}</span>
            {chapterCount > 1 && <span className="study-chapter-count">{locale === 'en' ? 'Chapter' : 'Глава'} {theoryIndex + 1} / {chapterCount}</span>}
          </div>
          {chapterCount > 1 && <nav className="theory-chapters" aria-label={t('Содержание теории')}>
            {content.sections.map((section, index) => <button type="button" key={section.id} aria-label={t(section.title)}
              aria-current={index === theoryIndex ? 'step' : undefined} onClick={() => showTheorySection(index)}>{index + 1}</button>)}
          </nav>}
        </header>
        {content.sections.slice(theoryIndex, theoryIndex + 1).map(section => {
          const genericTitle = comparableTitle(section.title) === comparableTitle(lessonTitle);
          const shortTitle = genericTitle ? (locale === 'en' ? 'Key idea' : 'Главная идея') : t(section.title);
          return <section ref={theorySection} key={section.id} id={'dynamic-' + section.id} data-motion-item>
            <h2 className="study-chapter-heading" ref={chapterHeading} tabIndex={-1} lang={genericTitle ? undefined : sourceTextLang(section.title, sourceLanguage)}>{shortTitle}</h2>
            <p className="study-chapter-copy" lang={sourceTextLang(section.body, sourceLanguage)}>{t(section.body)}</p>
            {section.example && <HighlightedCode code={section.example} />}
            {section.stdin && <><p className="study-example-label">{t('Входные данные примера')}</p><pre aria-label={t('Входные данные примера')}><code>{section.stdin}</code></pre></>}
            {section.visualization && <TheoryVisualization data={section.visualization as TheoryVisualizationData} />}
            {section.explanation && comparableTitle(section.explanation) !== comparableTitle(section.body) && <p className="study-chapter-copy" lang={sourceTextLang(section.explanation, sourceLanguage)}>{t(section.explanation)}</p>}
          </section>;
        })}
        <footer className="theory-chapter-actions study-chapter-footer">
          {theoryIndex > 0 && <Button variant="secondary" onClick={() => showTheorySection(theoryIndex - 1)}><ArrowLeft size={17} aria-hidden="true" />{t('Назад')}</Button>}
          {theoryIndex < chapterCount - 1 ? <Button onClick={() => showTheorySection(theoryIndex + 1)}>{t('Продолжить')}<ArrowRight size={17} aria-hidden="true" /></Button> :
            <a className="button button-primary dynamic-theory-next" href={theoryHref + '/practice' + suffix}>{t('Перейти к заданиям')}<ArrowRight size={17} aria-hidden="true" /></a>}
        </footer>
      </article>
      {content.practice.kind === 'unavailable' && <p className="dynamic-availability"><strong>{t('Только теория и самопроверка')}</strong> <span lang={sourceLanguage}>{content.practice.reason}</span>{t(' Запустить код для этой темы нельзя, а ответы на вопросы не подтверждают выполнение программы.')}</p>}
    </div>;
  }
  return <>
    <details className="learning-extra-options"><summary>{t("О занятии")}</summary><p className="dynamic-disclosure">{t("Материал создан настоящей ")}{material.providerKind === 'local' ? t("локальной") : t("облачной")}{t(" моделью. Объяснения и предложенные источники не прошли независимый фактчекинг. ")}{isComputedQuestion(content) ? t("Числовой вопрос и его ответ составлены приложением по проверяемой формуле.") : t("Вопрос и ответ предложены моделью без независимой предметной проверки. Это самопроверка, не подтверждённое знание.")}{t(" Этап подготовки не доказывает владение всей темой.")}</p></details>
    <nav className="dynamic-tabs" aria-label={t("Разделы темы")}><Button variant={tab === 'theory' ? 'primary' : 'secondary'} onClick={() => openTab('theory')}>{t("Теория")}</Button>{content.practice.kind !== 'unavailable' && <><Button variant={tab === 'code' ? 'primary' : 'secondary'} onClick={() => openTab('code')}>{t("Мой код")}</Button><Button variant={tab === 'result' ? 'primary' : 'secondary'} onClick={() => openTab('result')}>{t("Результат")}</Button></>}</nav>
    {content.practice.kind !== 'unavailable' && !progress.quizPassedAt && <p className="dynamic-unlock-note">{t("Сначала короткий вопрос в теории, затем редактор main.py. Если открыть «Мой код» сейчас, там будет переход к вопросу.")}</p>}
    <div className="dynamic-study-grid" data-tab={tab} data-workbench-layout={workbenchLayout}>
      <article tabIndex={-1} className="dynamic-theory panel" aria-label={t("Теория персональной темы")}>
        <h2 lang={sourceTextLang(content.title, sourceLanguage)}>{t(content.title)}</h2>
        <nav className="dynamic-topics" aria-label={t("Содержание теории")}>{content.sections.map(section => <Button key={section.id} variant="ghost" onClick={() => document.getElementById('dynamic-' + section.id)?.scrollIntoView({ behavior: 'instant', block: 'center' })}><BookOpen size={14} />{t(section.title)}</Button>)}</nav>
        {content.sections.map(section => <section key={section.id} id={'dynamic-' + section.id}><h3 lang={sourceTextLang(section.title, sourceLanguage)}>{t(section.title)}</h3><p lang={sourceTextLang(section.body, sourceLanguage)}>{t(section.body)}</p>{section.example && <HighlightedCode code={section.example} />}{section.stdin && <><p>{t("Входные данные примера")}</p><pre aria-label={t("Входные данные примера")}><code>{section.stdin}</code></pre></>}{section.visualization && <TheoryVisualization data={section.visualization} />}<p lang={sourceTextLang(section.explanation, sourceLanguage)}>{t(section.explanation)}</p></section>)}
        <fieldset id="dynamic-understanding" className="dynamic-question"><legend lang={sourceLanguage}>{content.question.prompt}</legend>{content.question.options.map((option, index) => <label key={index}><input type="radio" name="dynamic-understanding" checked={answer === index} onChange={() => { setAnswer(index); setAnswered(false); }} /><span lang={sourceLanguage}>{option}</span></label>)}<Button disabled={answer < 0} onClick={() => { dispatchDynamic({ kind: 'quiz', programId: program.id, nodeId, answer }); setAnswered(true); }}>{t("Проверить понимание")}</Button>
          {answered && <p role="status">{answer === content.question.answer ? t("Ответ подходит. ") : t("Попробуй ещё раз. ")}<span lang={sourceLanguage}>{content.question.explanation}</span></p>}
          {progress.quizPassedAt ? <p role="status">{t("Вопрос пройден. Редактор открыт: нажми «К практике». К теории можно возвращаться без потери кода.")}</p> : <p>{t("Чтобы открыть редактор, выбери ответ и нажми «Проверить понимание». Это подготовка к практике, не проверка твоего кода.")}</p>}
        </fieldset>
        {content.practice.kind === 'unavailable' ? <p className="dynamic-availability"><strong>{t("Практика пока недоступна.")}</strong> <span lang={sourceLanguage}>{content.practice.reason}</span>{t(" Этот материал не получает фиктивный зачёт за код.")}</p> : <Button disabled={!progress.quizPassedAt} onClick={() => openTab('code')}>{t("К практике")}<ArrowLeft className="dynamic-next-icon" size={15} /></Button>}
      </article>
      {content.practice.kind === 'python-formula-v1' && <FormulaWorkspace material={material} program={program} nodeId={nodeId} onTab={openTab} />}
    </div>
  </>;
}

function FormulaWorkspace({ material, program, nodeId, onTab }: { material: GeneratedMaterial; program: DynamicProgram; nodeId: string; onTab: (tab: 'theory' | 'code' | 'result') => void }) {
  const { dispatchDynamic, profile } = useLearning();
  const resultSurface = useRef<HTMLElement>(null);
  const spec = material.content.practice;
  const progress = dynamicProgress(program, nodeId);
  const python = spec.kind === 'python-formula-v1';
  const starter = python ? 'def solve(' + spec.parameters.join(', ') + '):\n    pass\n' : '';
  const draft = useSourceDraft('python', 'dynamic:' + program.id + ':' + nodeId + ':' + material.id, starter);
  const [phase, setPhase] = useState<ExecutionPhase>('idle');
  const [busy, setBusy] = useState(false);
  const [execution, setExecution] = useState<ConsoleExecution | null>(null);
  const [check, setCheck] = useState<FormulaCheck | null>(progress.attempts.at(-1)?.check ?? null);
  const [error, setError] = useState('');
  const [checkedCode, setCheckedCode] = useState(progress.attempts.at(-1)?.code ?? '');
  const [solution, setSolution] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const session = useRef<PythonSession | null>(null);
  useSurfaceMotion(resultSurface, busy ? phase : check ?? execution ?? error, check?.passed ? 'success' : busy ? 'run' : 'result', busy || Boolean(check || execution || error));
  useEffect(() => () => { controller.current?.abort(); session.current?.dispose(); }, []);
  if (!python) return null;
  const locked = !progress.quizPassedAt || !material.validation;
  async function run(grade: boolean) {
    if (!python || locked || busy || !draft.loaded) return;
    if (draft.source.length > 12000) { setError(t("Для этой практики нужен код короче 12 000 символов. Черновик не удалён.")); return; }
    void prepareSound(appearanceSettings(profile.settings.appearance).sounds);
    const request = new AbortController(); controller.current = request;
    setBusy(true); setError(''); setCheck(null); setExecution(null); onTab('result');
    try {
      if (grade) {
        const result = await checkFormula(draft.source, spec, { signal: request.signal, phase: setPhase });
        request.signal.throwIfAborted(); setCheck(result); setExecution(null); setCheckedCode(draft.source);
        dispatchDynamic({ kind: 'attempt', programId: program.id, nodeId, code: draft.source, check: result });
        playSound(result.passed ? 'exercise' : 'error');
      } else {
        session.current = new PythonSession();
        const result = await session.current.run(draft.source, setPhase);
        request.signal.throwIfAborted(); setExecution(result); setCheck(null);
      }
    } catch (problem) { setError(request.signal.aborted ? t("Выполнение остановлено. Код сохранён; результат не засчитан.") : problem instanceof Error ? problem.message : t("Не удалось проверить код")); }
    finally { session.current?.dispose(); session.current = null; controller.current = null; setBusy(false); }
  }
  function stop() { controller.current?.abort(); session.current?.dispose(); }
  return <div className="dynamic-practice">
    <section className="dynamic-code panel" aria-label={t("Редактор персональной практики")}>
      <header><h2>{t("Верни значение из функции")}</h2><WorkbenchOptions /><Button variant="ghost" onClick={() => { const help = document.getElementById('dynamic-help'); if (help instanceof HTMLDetailsElement) { help.open = true; help.scrollIntoView({ block: 'center' }); } }}><CircleHelp size={17} />{t("Помощь")}</Button></header>
      <p className="dynamic-task">{t("Напиши функцию ")}<code>solve({spec.parameters.join(', ')})</code>{t(". Для любых целых входных значений она должна ")}<strong>{t("вернуть")}</strong>{t(" результат: ")}<code>{formulaLabel(spec)}</code>.</p>
      <p>{t("Используй return, а не только print. Проверяется поведение функции на 8 наборах, а не способ вычисления или владение всем навыком. Условия и ожидаемые значения задаёт формула; ИИ не выставляет оценку.")}</p>
      {locked ? <div className="dynamic-editor-locked" role="status"><h3>{t("Редактор пока закрыт")}</h3>{!material.validation ? <p>{t("У этого материала нет подтверждённой проверки практики. Он не получает зачёт; сохранившийся код не изменён.")}</p> : <><p>{t("Пройди короткий вопрос в теории, чтобы подготовиться к этому заданию. После ответа здесь появится main.py.")}</p><Button variant="secondary" onClick={() => { onTab('theory'); requestAnimationFrame(() => { document.getElementById('dynamic-understanding')?.scrollIntoView({ block: 'center' }); document.querySelector<HTMLInputElement>('#dynamic-understanding input')?.focus(); }); }}>{t("Открыть вопрос в теории")}</Button></>}</div> : <>
        <EditorSettingsAccess /><p><strong>main.py</strong>{t(" · Здесь можно писать и менять Python-код. «Запустить» выполняет программу, «Проверить» вызывает твою функцию на тестовых входах.")}</p><div className="dynamic-editor"><Suspense fallback={<Loading text={t("Загружаем редактор…")} />}>{!draft.loaded ? <Loading text={t("Открываем сохранённый код…")} /> : <SourceEditor path={'dynamic/' + program.id + '/' + nodeId + '/main.py'} language="python" value={draft.source} onChange={draft.update} onRun={() => run(false)} />}</Suspense></div>
        <div className="dynamic-actions"><Button data-feedback="run" disabled={!draft.loaded || busy} onClick={() => run(false)}><Play size={15} />{t("Запустить")}</Button><Button data-feedback="check" disabled={!draft.loaded || busy} variant="secondary" onClick={() => run(true)}>{t("Проверить")}</Button>{busy && <Button variant="secondary" onClick={stop}><Square size={14} />{t("Остановить")}</Button>}</div>
      </>}
      {draft.status!==t('Все изменения сохранены')&&<small role="status">{draft.status}</small>}<p>{t("«Запустить» выполняет main.py. Если в нём только определение функции, вывода не будет. «Проверить» вызывает solve с разными входами и сравнивает возвращаемые значения.")}</p>
      <details id="dynamic-help"><summary>{t("Подсказки к этой практике")}</summary><p>{t("Подсказки от модели, без гарантии правильности. Их просмотр учитывается отдельно от самостоятельных попыток.")}</p>{spec.hints.slice(0, progress.hintLevel).map((hint, index) => <p key={index}>{index + 1}. {hint}</p>)}
        <Button variant="secondary" disabled={progress.hintLevel >= 3} onClick={() => dispatchDynamic({ kind: 'hint', programId: program.id, nodeId })}>{t("Следующая подсказка")}</Button>
        <Button variant="ghost" onClick={() => { dispatchDynamic({ kind: 'solution', programId: program.id, nodeId }); setSolution(true); }}>{t("Показать решение")}</Button>
        {solution && <><pre><code>{spec.reference}</code></pre><p>{t("Этот код прошёл тестовые входы. Он не вставляется в редактор. Затем попробуй написать решение самостоятельно; история просмотра сохранится.")}</p></>}
      </details>
    </section>
    <section ref={resultSurface} tabIndex={-1} className="dynamic-result panel" aria-label={t("Результат персональной практики")} aria-live="polite">
      <h2>{t("Что получилось")}</h2>{busy && <p role="status">{phase === 'loading' ? t("Загружаем настоящий Python…") : t("Python выполняет код…")}</p>}
      {error && <p role="alert">{error}</p>}
      {execution && <><pre>{execution.stdout || (execution.status === 'success' ? t("Программа завершилась без вывода.") : t("Выполнение не завершилось."))}</pre>{execution.error && <details><summary>{t("Ошибка Python")}</summary><pre>{execution.error}</pre></details>}</>}
      {check && <>{checkedCode !== draft.source && <p>{t("Этот результат относится к предыдущей версии кода. После изменений проверь программу ещё раз.")}</p>}<p className={check.passed ? 'test-success' : 'dynamic-feedback'}>{check.passed ? t("Все тестовые входы прошли. Это фактический результат Python, не оценка ИИ.") : check.error ? t("Python не смог завершить проверку.") : t("Функция вернула другое значение. Сравни вход, ожидаемое и фактическое значение.")}</p>
        {check.error && <><p>{check.error.trim().split('\n').at(-1)}</p><details><summary>{t("Техническая ошибка Python")}</summary><pre>{check.error}</pre></details></>}
        <ul className="dynamic-cases">{check.rows.map((row, index) => <li key={index}>{row.passed ? '✓' : '✗'}{t(" Вход: ")}{row.input.join(', ')}{t(" · ожидается ")}{row.expected}{t(" · получилось ")}{row.actual ?? t("не число")}</li>)}</ul></>}
      {!busy && !execution && !check && <p>{locked ? t("Результат появится после открытия практики и запуска кода.") : t("Напиши код во вкладке «Мой код», затем нажми «Запустить» или «Проверить».")}</p>}
      <div className="action-group"><Button variant="secondary" onClick={() => onTab('code')}>{t("Вернуться к коду")}</Button><Button variant="ghost" onClick={() => onTab('theory')}>{t("Теория под рукой")}</Button></div>
    </section>
  </div>;
}

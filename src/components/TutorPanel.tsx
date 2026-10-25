import { t } from "../i18n/locale";
import { useEffect, useRef, useState } from 'react';
import { tutorApi, watchTutorStatus } from '../ai/client';
import type { DynamicStudyContext, TutorExercise, TutorResponse, TutorStatus } from '../ai/contracts';
import { languageSkills, readySkills, skillReport } from '../learning/skills';
import { useLearning } from '../state/learning-context';
import { AiConnection, modelLabel } from './AiConnection';
import { programPreparedLessonIds } from '../learning/program-practice';
import { Button } from './ui';
import { isAndroidPreview } from '../platform/environment';
import { AndroidAssistant } from './AndroidAssistant';
import { AutomaticErrorGate, automaticHelpEnabled, boundedTutorExercise, errorHelpQuestion, type TutorFailure } from '../ai/error-help';
import { sameTutorPermission } from '../domain/ai-consent';
import { tutorClientTimeoutMs } from '../ai/request-timeout';
import { loadProfile } from '../storage/database';

export function AiConsentControl() {
  const { profile, setAiConsent } = useLearning();
  return <label className="tutor-choice"><input type="checkbox" checked={profile.aiConsent?.enabled ?? false} onChange={event => setAiConsent(event.target.checked)} />{t("Разрешаю ИИ-обработку отправляемых мной запросов. Можно отключить в любое время.")}</label>;
}
interface TutorPanelProps { languageId: string; exercise?: TutorExercise; dynamicStudy?: DynamicStudyContext; onHelp?: (solution: boolean) => void; initialQuestion?: string; suggestion?: 'recommend' | 'map-goal' | 'report' | 'explain'; compact?: boolean; failure?: TutorFailure | null; revealQuestion?: number }
export function TutorPanel(props: TutorPanelProps) {
  return isAndroidPreview() ? <AndroidAssistant languageId={props.languageId} exercise={props.exercise} onHelp={props.onHelp} /> : <ServerTutorPanel {...props} />;
}
function ServerTutorPanel({ languageId, exercise, dynamicStudy, onHelp, suggestion, initialQuestion, compact = false, failure, revealQuestion = 0 }: TutorPanelProps) {
  const { profile, setAutomaticErrorHelp, saveState } = useLearning();
  const [status, setStatus] = useState<TutorStatus>({ available: false, session: null });
  const [checkingStatus, setCheckingStatus] = useState(false);
  const statusRequest = useRef<AbortController | null>(null);
  const [question, setQuestion] = useState('');
  const [intent, setIntent] = useState('help');
  const [includeProgress, setIncludeProgress] = useState(false);
  const [includeGoal, setIncludeGoal] = useState(false);
  const [includeCode, setIncludeCode] = useState(false);
  const [solution, setSolution] = useState(false);
  const [answer, setAnswer] = useState<TutorResponse | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  const gate = useRef(new AutomaticErrorGate());
  const [manualOpen, setManualOpen] = useState(false);
  const [helpDecision, setHelpDecision] = useState<{ id: string; accepted: boolean } | null>(null);
  const [answerEngine, setAnswerEngine] = useState<TutorStatus['engine']>();
  const latestConsent = useRef(profile.aiConsent);
  latestConsent.current = profile.aiConsent;
  const automatic = automaticHelpEnabled(profile.aiConsent);
  // The selected assistant handles failed checks without an extra lesson-level switch.
  useEffect(() => {
    if (compact && profile.aiConsent?.enabled && profile.aiConsent.automaticErrors === undefined && profile.aiSetup?.mode !== 'none') setAutomaticErrorHelp(true);
  }, [compact, profile.aiConsent, profile.aiSetup, setAutomaticErrorHelp]);
  useEffect(() => { if (revealQuestion > 0) { setManualOpen(true); setQuestion(errorHelpQuestion); } }, [revealQuestion]);
  useEffect(() => { if (suggestion) { setIntent(suggestion === 'explain' ? 'help' : suggestion); setQuestion(suggestion === 'explain' ? t("Объясни ошибку по фактическому запуску. Если я не разрешил отправить код и результат, попроси разрешение, не выдумывай причину.") : suggestion === 'recommend' ? t("Какой конкретный навык этого языка выбрать дальше? Используй только переданные факты.") : suggestion === 'report' ? t("Разбери мой прогресс по переданным фактам: что получается и что стоит повторить?") : ''); } }, [suggestion]);
  useEffect(() => { if (initialQuestion !== undefined) setQuestion(initialQuestion); }, [initialQuestion]);
  async function refreshStatus() {
    statusRequest.current?.abort();
    const controller = new AbortController(); statusRequest.current = controller; setCheckingStatus(true);
    try { await watchTutorStatus(setStatus, controller.signal); }
    catch { if (!controller.signal.aborted) setStatus({ available: false, session: null }); }
    finally { if (!controller.signal.aborted) setCheckingStatus(false); }
  }
  useEffect(() => { void refreshStatus(); return () => { statusRequest.current?.abort(); request.current?.abort(); }; }, []);
  useEffect(() => { request.current?.abort(); setAnswer(null); setError(''); setNotice(''); }, [profile.aiConsent?.at]);
  useEffect(() => { request.current?.abort(); setAnswer(null); setError(''); setNotice(''); }, [failure?.id]);
  useEffect(() => { if (!automatic && compact) request.current?.abort(); }, [automatic, compact]);
  useEffect(() => {
    if ((!compact || helpDecision?.id === failure?.id && helpDecision?.accepted) && profile.aiSetup?.mode !== 'none' && saveState === 'saved' && !request.current && !busy && gate.current.take(failure, status, profile.aiConsent)) void ask(failure!);
  }, [failure, status, profile.aiConsent, profile.aiSetup?.mode, busy, saveState, compact, helpDecision]);
  async function ask(automaticFailure?: TutorFailure) {
    if (profile.aiSetup?.mode === 'none' || saveState !== 'saved' || !latestConsent.current?.enabled || !status.session || request.current || busy || (automaticFailure && !automaticHelpEnabled(latestConsent.current))) return;
    const permission = latestConsent.current;
    const controller = new AbortController(); request.current = controller;
    const timer = setTimeout(() => {
      if (controller.signal.aborted) return;
      setError(t("Наставник не успел ответить. Код сохранён; можешь продолжать или отправить вопрос вручную."));
      controller.abort();
    }, tutorClientTimeoutMs(status.engine));
    setBusy(true); setError(''); setNotice(''); setAnswer(null);
    const facts = !automaticFailure && includeProgress ? languageSkills(languageId).map(skill => {
      const report = skillReport(profile, skill);
      return { skillId: skill.id, passed: report.passed, independent: report.independent, assisted: report.assisted, difficulties: report.difficulties, evidenceIds: report.evidence.map(item => item.source).filter(id => !id.startsWith('lessonLearning:')).slice(-30) };
    }) : [];
    const completedLessonIds = !automaticFailure && includeProgress ? languageSkills(languageId).filter(skill => skill.lessonId && profile.completed[skill.lessonId]).map(skill => skill.lessonId) : [];
    const helpExercise = automaticFailure?.exercise ?? (includeCode ? exercise : undefined);
    const requestedSolution = !automaticFailure && solution;
    async function confirmPermission() {
      const stored = await loadProfile();
      controller.signal.throwIfAborted();
      if (stored?.version !== 1 || !sameTutorPermission(stored.aiConsent, permission, Boolean(automaticFailure))) throw new Error(t("Разрешение на ИИ изменилось или не сохранено. Проверь его перед новым запросом."));
    }
    try {
      await confirmPermission();
      const output = await tutorApi.ask({ consent: true, intent: automaticFailure ? 'help' : intent, languageId, question: automaticFailure ? errorHelpQuestion : question, facts, completedLessonIds, preparedLessonIds: !automaticFailure && includeProgress ? programPreparedLessonIds(profile, languageId) : [],
        goal: !automaticFailure && includeGoal ? [profile.languageLearning?.[languageId]?.goal?.kind ?? '', profile.languageLearning?.[languageId]?.goal?.description ?? ''].join(': ') : undefined,
        exercise: helpExercise ? boundedTutorExercise(helpExercise) : undefined,
        ...(dynamicStudy ? { dynamicStudy } : {}),
        solutionRequested: requestedSolution,
      }, status.session, controller.signal);
      await confirmPermission();
      if (controller.signal.aborted || !latestConsent.current?.enabled || (automaticFailure && !automaticHelpEnabled(latestConsent.current))) return;
      const allowed = readySkills(profile, languageId);
      if (output.recommendations.some(item => !allowed.some(skill => skill.id === item.skillId && skill.lessonId === item.lessonId))) throw new Error(t("Рекомендация не соответствует доступному пути. Выбери навык в дереве."));
      setAnswer(output); setAnswerEngine(status.engine); if (exercise) onHelp?.(requestedSolution);
    } catch (problem) { if (!controller.signal.aborted && latestConsent.current?.enabled) setError(problem instanceof Error ? problem.message : t("Не удалось получить ответ")); }
    finally { clearTimeout(timer); setBusy(false); request.current = null; }
  }
  const form = <>
    {status.available && <>
      <p>{t("Вопрос и язык отправятся всегда; остальные данные только по твоему выбору. Не пиши пароли и личные сведения. Сервер CodePath не сохраняет беседу; у выбранного провайдера могут быть свои журналы.")}</p>
      <AiConsentControl />
      <label>{t("Что обсудим?")}<select aria-label={t("Задача наставника")} value={intent} onChange={event => { setIntent(event.target.value); setQuestion(''); }}>
        <option value="help">{t("Вопрос по теме")}</option>{!dynamicStudy && <><option value="recommend">{t("Посоветуй, что дальше")}</option><option value="map-goal">{t("Хочу научиться…")}</option><option value="report">{t("Проанализируй мой прогресс")}</option></>}
      </select></label>
      <label>{t("Твой вопрос")}<textarea maxLength={1000} value={question} onChange={event => setQuestion(event.target.value)} /></label>
      {!dynamicStudy && <><label className="tutor-choice"><input type="checkbox" checked={includeProgress} onChange={event => setIncludeProgress(event.target.checked)} />{t("Отправить сводку проверок и завершений только этого языка (без исходников)")}</label>
      <label className="tutor-choice"><input type="checkbox" checked={includeGoal} onChange={event => setIncludeGoal(event.target.checked)} />{t("Отправить учебную цель этого языка")}</label></>}
      {exercise && <><label className="tutor-choice"><input type="checkbox" checked={includeCode} onChange={event => setIncludeCode(event.target.checked)} />{t("Отправить условие, текущий код, последний реальный вывод/ошибку результаты проверок и уровень использованной помощи (код до 6000 символов)")}</label>
      <label className="tutor-choice"><input type="checkbox" checked={solution} onChange={event => setSolution(event.target.checked)} />{t("Явно прошу подробный вариант решения. Такой ответ отмечается как помощь, не самостоятельное решение.")}</label></>}
      <Button disabled={saveState !== 'saved' || !profile.aiConsent?.enabled || !question.trim() || busy} onClick={() => void ask()}>{busy ? t("Жду ответ…") : t("Отправить наставнику")}</Button>
    </>}
  </>;
  if (compact && failure && automatic && profile.aiSetup?.mode !== 'none' && helpDecision?.id !== failure.id && !busy && !answer) return <aside className="tutor-panel tutor-inline" role="status">
    <h3>{t("Давай я помогу?")}</h3>
    <p>{t("Могу дать подсказку по этой ошибке")}</p>
    <div className="tutor-help-actions">
      <Button disabled={!status.available || saveState !== 'saved'} onClick={() => setHelpDecision({ id: failure.id, accepted: true })}>{t("Да, подскажи")}</Button>
      <Button variant="ghost" onClick={() => setHelpDecision({ id: failure.id, accepted: false })}>{t("Попробую сам")}</Button>
    </div>
  </aside>;
  if (compact && !busy && !answer && !error && !notice && !manualOpen) return null;
  return <section className={'tutor-panel' + (compact ? ' tutor-inline' : '')} aria-label={t("ИИ-наставник")}>
    <h2>{compact ? failure ? t("Разберём ошибку вместе") : t("Наставник рядом") : t("Спросить наставника")}</h2>
    {!compact && <><p>{t("Модель может ошибаться. Её ответ — помощь, а не проверка кода. Упражнения засчитывают только реальные тесты.")}</p><AiConnection status={status} refresh={() => void refreshStatus()} checking={checkingStatus} /></>}
    {busy && <p role="status" className="tutor-pending">{t("ИИ разбирает запрос… Можно продолжать работать с кодом.")}</p>}
    {busy && <Button variant="ghost" onClick={() => { request.current?.abort(); setNotice(t("Запрос отменён. Код и результат проверки сохранены.")); }}>{t("Отменить запрос")}</Button>}
    {notice && <p role="status">{notice}</p>}
    {saveState === 'error' && <p role="alert">{t("ИИ-запросы приостановлены: не удалось подтвердить сохранение разрешения. Код не отправлен автоматически.")}</p>}
    {error && <p role="alert">{error}{t(" Автоматического повтора не будет; можно задать вопрос вручную.")}</p>}
    {answer && <div className="tutor-answer" aria-live="polite"><h3>{t("Ответ ИИ · ")}{modelLabel(answer.providerKind ?? status.providerKind, answerEngine)}</h3><p>{answer.text}</p>{answer.recommendations.map(item => <article key={item.skillId}><h4>{languageSkills(languageId).find(skill => skill.id === item.skillId)?.title}</h4><p>{item.reason}</p><p>{t("Основания: ")}{item.evidenceIds.length ? item.evidenceIds.join(', ') : t("общая последовательность, без заявления о твоих знаниях")}</p><a className="button button-secondary" href={'#/skills/' + languageId}>{t("Посмотреть и выбрать самому")}</a></article>)}</div>}
    {compact ? manualOpen && <div className="tutor-manual">{form}</div> : form}
  </section>;
}

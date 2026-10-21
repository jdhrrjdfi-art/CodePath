import { useEffect, useRef, useState } from 'react';
import { tutorApi } from '../ai/client';
import type { TutorExercise, TutorResponse, TutorStatus } from '../ai/contracts';
import { languageSkills, readySkills, skillReport } from '../learning/skills';
import { useLearning } from '../state/learning-context';
import { AiConnection, modelLabel } from './AiConnection';
import { programPreparedLessonIds } from '../learning/program-practice';
import { Button } from './ui';
import { isAndroidPreview } from '../platform/environment';
import { AndroidAssistant } from './AndroidAssistant';

export function AiConsentControl() {
  const { profile, setAiConsent } = useLearning();
  return <label className="tutor-choice"><input type="checkbox" checked={profile.aiConsent?.enabled ?? false} onChange={event => setAiConsent(event.target.checked)} />Разрешаю ИИ-обработку отправляемых мной запросов. Можно отключить в любое время.</label>;
}
export function TutorPanel({ languageId, exercise, onHelp, suggestion }: { languageId: string; exercise?: TutorExercise; onHelp?: (solution: boolean) => void; suggestion?: 'recommend' | 'map-goal' | 'report' | 'explain' }) {
  return isAndroidPreview() ? <AndroidAssistant languageId={languageId} exercise={exercise} onHelp={onHelp} /> : <ServerTutorPanel languageId={languageId} exercise={exercise} onHelp={onHelp} suggestion={suggestion} />;
}
function ServerTutorPanel({ languageId, exercise, onHelp, suggestion }: { languageId: string; exercise?: TutorExercise; onHelp?: (solution: boolean) => void; suggestion?: 'recommend' | 'map-goal' | 'report' | 'explain' }) {
  const { profile } = useLearning();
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
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => { if (suggestion) { setIntent(suggestion === 'explain' ? 'help' : suggestion); setQuestion(suggestion === 'explain' ? 'Объясни ошибку по фактическому запуску. Если я не разрешил отправить код и результат, попроси разрешение, не выдумывай причину.' : suggestion === 'recommend' ? 'Какой конкретный навык этого языка выбрать дальше? Используй только переданные факты.' : suggestion === 'report' ? 'Разбери мой прогресс по переданным фактам: что получается и что стоит повторить?' : ''); } }, [suggestion]);
  async function refreshStatus() {
    statusRequest.current?.abort();
    const controller = new AbortController(); statusRequest.current = controller; setCheckingStatus(true);
    try { const result = await tutorApi.status(controller.signal); if (!controller.signal.aborted) setStatus(result); }
    catch { if (!controller.signal.aborted) setStatus({ available: false, session: null }); }
    finally { if (!controller.signal.aborted) setCheckingStatus(false); }
  }
  useEffect(() => { void refreshStatus(); return () => { statusRequest.current?.abort(); request.current?.abort(); }; }, []);
  useEffect(() => { if (!profile.aiConsent?.enabled) { request.current?.abort(); setAnswer(null); } }, [profile.aiConsent?.enabled]);
  async function ask() {
    if (!profile.aiConsent?.enabled || !status.session || busy) return;
    const controller = new AbortController(); request.current = controller; const timer = setTimeout(() => controller.abort(), 25000);
    setBusy(true); setError(''); setAnswer(null);
    const facts = includeProgress ? languageSkills(languageId).map(skill => {
      const report = skillReport(profile, skill);
      return { skillId: skill.id, passed: report.passed, independent: report.independent, assisted: report.assisted, difficulties: report.difficulties, evidenceIds: report.evidence.map(item => item.source).filter(id => !id.startsWith('lessonLearning:')).slice(-30) };
    }) : [];
    const completedLessonIds = includeProgress ? languageSkills(languageId).filter(skill => skill.lessonId && profile.completed[skill.lessonId]).map(skill => skill.lessonId) : [];
    try {
      const output = await tutorApi.ask({ consent: true, intent, languageId, question, facts, completedLessonIds, preparedLessonIds: includeProgress ? programPreparedLessonIds(profile, languageId) : [],
        goal: includeGoal ? [profile.languageLearning?.[languageId]?.goal?.kind ?? '', profile.languageLearning?.[languageId]?.goal?.description ?? ''].join(': ') : undefined,
        exercise: includeCode && exercise ? { ...exercise, code: exercise.code.slice(0,6000), stdout: exercise.stdout.slice(0,2000), error: exercise.error.slice(-2000) } : undefined,
        solutionRequested: solution,
      }, status.session, controller.signal);
      if (controller.signal.aborted) return;
      const allowed = readySkills(profile, languageId);
      if (output.recommendations.some(item => !allowed.some(skill => skill.id === item.skillId && skill.lessonId === item.lessonId))) throw new Error('Рекомендация не соответствует доступному пути. Выбери навык в дереве.');
      setAnswer(output); if (exercise) onHelp?.(solution);
    } catch (problem) { if (profile.aiConsent?.enabled) setError(controller.signal.aborted ? 'Запрос отменён. Обычное обучение доступно.' : problem instanceof Error ? problem.message : 'Не удалось получить ответ'); }
    finally { clearTimeout(timer); setBusy(false); request.current = null; }
  }
  return <section className="tutor-panel" aria-label="ИИ-наставник">
    <h2>Спросить наставника</h2><p>Модель может ошибаться. Её ответ — помощь, а не проверка кода. Упражнения засчитывают только реальные тесты.</p>
    <AiConnection status={status} refresh={() => void refreshStatus()} checking={checkingStatus} />
    {status.available && <>
      <p>Вопрос и язык отправятся всегда; остальные данные только по твоему выбору. Не пиши пароли и личные сведения. Сервер CodePath не сохраняет беседу; у выбранного провайдера могут быть свои журналы.</p>
      <AiConsentControl />
      <label>Что обсудим?<select aria-label="Задача наставника" value={intent} onChange={event => { setIntent(event.target.value); setQuestion(''); }}>
        <option value="help">Вопрос по теме</option><option value="recommend">Посоветуй, что дальше</option><option value="map-goal">Хочу научиться…</option><option value="report">Проанализируй мой прогресс</option>
      </select></label>
      <label>Твой вопрос<textarea maxLength={1000} value={question} onChange={event => setQuestion(event.target.value)} /></label>
      <label className="tutor-choice"><input type="checkbox" checked={includeProgress} onChange={event => setIncludeProgress(event.target.checked)} />Отправить сводку проверок и завершений только этого языка (без исходников)</label>
      <label className="tutor-choice"><input type="checkbox" checked={includeGoal} onChange={event => setIncludeGoal(event.target.checked)} />Отправить учебную цель этого языка</label>
      {exercise && <><label className="tutor-choice"><input type="checkbox" checked={includeCode} onChange={event => setIncludeCode(event.target.checked)} />Отправить условие, текущий код, последний реальный вывод/ошибку результаты проверок и уровень использованной помощи (код до 6000 символов)</label>
      <label className="tutor-choice"><input type="checkbox" checked={solution} onChange={event => setSolution(event.target.checked)} />Явно прошу подробный вариант решения. Такой ответ отмечается как помощь, не самостоятельное решение.</label></>}
      <Button disabled={!profile.aiConsent?.enabled || !question.trim() || busy} onClick={() => void ask()}>{busy ? 'Жду ответ…' : 'Отправить наставнику'}</Button>
      {busy && <Button variant="ghost" onClick={() => request.current?.abort()}>Отменить запрос</Button>}
    </>}
    {error && <p role="alert">{error}</p>}
    {answer && <div className="tutor-answer"><h3>Ответ ИИ · {modelLabel(answer.providerKind ?? status.providerKind)}</h3><p>{answer.text}</p>{answer.recommendations.map(item => <article key={item.skillId}><h4>{languageSkills(languageId).find(skill => skill.id === item.skillId)?.title}</h4><p>{item.reason}</p><p>Основания: {item.evidenceIds.length ? item.evidenceIds.join(', ') : 'общая последовательность, без заявления о твоих знаниях'}</p><a className="button button-secondary" href={'#/skills/' + languageId}>Посмотреть и выбрать самому</a></article>)}</div>}
  </section>;
}

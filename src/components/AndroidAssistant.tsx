import { useEffect, useRef, useState } from 'react';
import type { TutorExercise } from '../ai/contracts';
import { askDeviceAssistant, hasDeviceAssistant, type DeviceReply } from '../ai/android-assistant';
import { useLearning } from '../state/learning-context';
import { Button } from './ui';

export function AndroidAssistant({ languageId, exercise, onHelp }: { languageId: string; exercise?: TutorExercise; onHelp?: (solution: boolean) => void }) {
  const { profile, setAiConsent } = useLearning();
  const [question, setQuestion] = useState('');
  const [includeCode, setIncludeCode] = useState(false);
  const [reply, setReply] = useState<DeviceReply | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const cancel = useRef<(() => void) | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useRef(true);
  function stop() {
    cancel.current?.(); cancel.current = null;
    if (timer.current) clearTimeout(timer.current);
    setBusy(false);
  }
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; cancel.current?.(); if (timer.current) clearTimeout(timer.current); }; }, []);
  useEffect(() => { if (!profile.aiConsent?.enabled) { stop(); setReply(null); } }, [profile.aiConsent?.enabled]);
  function ask() {
    if (busy || !profile.aiConsent?.enabled) return;
    setError(''); setReply(null); setBusy(true);
    const context = includeCode && exercise ? JSON.stringify({ language: languageId, task: exercise.task.slice(0, 500), code: exercise.code.slice(0, 700), stdout: exercise.stdout.slice(0, 200), error: exercise.error.slice(-250) }).slice(0, 1800) : 'Language: ' + languageId;
    try {
      cancel.current = askDeviceAssistant(question, context, true, output => {
        if (!mounted.current) return;
        setReply(output);
        if (['complete','error','cancelled'].includes(output.state)) {
          if (timer.current) clearTimeout(timer.current);
          cancel.current = null; setBusy(false);
          if (output.state === 'complete' && exercise) onHelp?.(true);
        }
      });
      timer.current = setTimeout(() => { stop(); if (mounted.current) setError('Время ожидания истекло. Можно попробовать более короткий вопрос.'); }, 95000);
    } catch (problem) { setBusy(false); setError(problem instanceof Error ? problem.message : 'Не удалось запустить модель.'); }
  }
  return <section className="tutor-panel" aria-label="Встроенный помощник">
    <h2>Встроенный помощник · эксперимент</h2>
    <p>Компактная модель работает на этом телефоне без сети и скачиваний. Она часто ошибается, особенно на русском. Это не полноценный наставник: создание курсов и зачёт заданий ей не поручаются.</p>
    {!hasDeviceAssistant() ? <p role="status">Нативный помощник недоступен в этой сборке или версии WebView. Подготовленные уроки работают.</p> : <>
      <p>Модель получит только вопрос и указанный язык. Она не читает файлы, профиль и другие приложения. Беседа не сохраняется. Примеры из ответа не запускаются автоматически.</p>
      <label className="tutor-choice"><input type="checkbox" checked={profile.aiConsent?.enabled ?? false} onChange={event => setAiConsent(event.target.checked)} />Разрешаю локальную ИИ-обработку моих запросов</label>
      <label>Короткий вопрос<textarea aria-label="Вопрос встроенной модели" maxLength={600} value={question} onChange={event => setQuestion(event.target.value)} /></label>
      {exercise && <label className="tutor-choice"><input type="checkbox" checked={includeCode} onChange={event => { if (busy) stop(); setIncludeCode(event.target.checked); }} />Добавить условие, код и фактический результат этого упражнения (сокращённый контекст до 1800 символов)</label>}
      <p>Полученный ответ отмечается как помощь, не как самостоятельное решение: маленькая модель может раскрыть ответ даже без просьбы.</p>
      <Button disabled={busy || !profile.aiConsent?.enabled || !question.trim()} onClick={ask}>Спросить встроенную модель</Button>
      {busy && <Button variant="ghost" onClick={() => { stop(); setReply({ id: '', state: 'cancelled' }); }}>Остановить</Button>}
    </>}
    {busy && <p role="status">{reply?.state === 'generating' ? 'Модель пишет ответ…' : reply?.state === 'loading' ? 'Загружаем модель…' : 'Проверяем встроенные веса…'}</p>}
    {(error || reply?.state === 'error') && <p role="alert">{error || reply?.error || 'Модель не смогла ответить. Обычное обучение доступно.'}</p>}
    {reply?.state === 'cancelled' && <p role="status">Запрос остановлен.</p>}
    {reply?.state === 'complete' && <div className="tutor-answer"><h3>Ответ локальной модели · не проверка кода</h3><p style={{ whiteSpace: 'pre-wrap' }}>{reply.text}</p><p>Сверяй ответ с теорией и настоящим запуском. Русский язык и структурированный JSON ненадёжны.</p></div>}
  </section>;
}

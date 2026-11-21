import { useCallback, useEffect, useRef, useState } from 'react';
import { askDeviceAssistant, hasDeviceAssistant, type DeviceReply } from '../ai/android-assistant';
import { LessonProgressRing } from '../components/LessonProgressRing';
import { AnimatedTitle } from '../components/AnimatedTitle';
import { LessonInline, LessonText } from '../components/LessonText';
import { Button } from '../components/ui';
import { useInterfaceLanguage, t } from '../i18n/locale';
import { useLearning } from '../state/learning-context';
import { getCourse, getLesson } from '../content/catalog';
import { loadSourceDraft, saveSourceDraft } from '../storage/database';
import { PythonSession } from '../runtime/python/session';
import { useRuntime } from '../runtime/useRuntime';
import { nativeTheory, practiceKinds, practiceInstruction, practiceMatchesTheory, readPractice, type NativePractice } from '../learning/native-lesson';

const exerciseTitles = { C: 'Один ответ', M: 'Выбери три ответа', E: 'Найди ошибку', F: 'Исправь решение', W: 'Напиши своё решение' };

export function NativeLesson({ topic, subject }: { topic: string; subject: string }) {
  const { profile, setAiConsent, updateSettings } = useLearning();
  const locale = useInterfaceLanguage();
  const consent = profile.aiConsent?.enabled === true;
  const assistant = hasDeviceAssistant();
  const subjectKey = subject || topic;
  const language = subject === 'python' || subject === 'javascript' ? subject : undefined;
  const [progress, setProgress] = useState<number | null>(assistant && consent && topic ? 0 : null);
  const [theory, setTheory] = useState('');
  const [tasks, setTasks] = useState<NativePractice[]>([]);
  const [index, setIndex] = useState(0);
  const [review, setReview] = useState(false);
  const [error, setError] = useState('');
  const [completed, setCompleted] = useState(false);
  const abort = useRef<(() => void) | null>(null);
  const checks = useRef(new Map<number, boolean>());
  const profileRef = useRef(profile);
  profileRef.current = profile;

  const stop = useCallback(() => {
    if (!abort.current) return;
    abort.current();
    abort.current = null;
    setProgress(null);
    setError('Подготовка остановлена');
  }, []);

  const generate = useCallback(() => {
    if (abort.current || !consent || !topic || !assistant) return;
    setError(''); setTheory(''); setTasks([]); setIndex(0); setProgress(0); setReview(false); setCompleted(false);
    checks.current.clear();
    const title = t(topic).slice(0, 100);
    const localeName = locale === 'en' ? 'English' : 'Russian';
    const preferences = profileRef.current.settings.nativePractice ?? [];
    const history = preferences.filter(entry => entry.subject === subjectKey).slice(-4)
      .map(entry => ({ ...entry, subject: undefined, topic: entry.topic.slice(0, 60) }));
    const verified = profileRef.current.attempts.filter(attempt => {
      const item = getLesson(attempt.lessonId);
      return item && (subject === 'course:' + item.courseId || getCourse(item.courseId)?.languageIds.includes(subject));
    }).slice(-5).map(attempt => ({ lesson: getLesson(attempt.lessonId)?.title.slice(0, 60), passed: attempt.passed }));

    function ask(question: string, context: string, from: number, to: number, next: (text: string) => void, failure?: () => void) {
      try {
        abort.current = askDeviceAssistant('/no_think\n' + question, context, true, (reply: DeviceReply) => {
          const percent = reply.progress;
          if (typeof percent === 'number') setProgress(previous => Math.max(previous ?? from, from + percent * (to - from) / 100));
          if (!['complete', 'error', 'cancelled'].includes(reply.state)) return;
          abort.current = null;
          if (reply.state === 'complete') next(reply.text ?? '');
          else if (failure) failure();
          else { setProgress(null); setError(reply.error || 'Не удалось подготовить занятие'); }
        }, { lesson: true });
      } catch { if (failure) failure(); else { setProgress(null); setError('Не удалось подготовить занятие'); } }
    }

    function preparePractice(value: string, existing: NativePractice[] = [], repair = false) {
      const missing = practiceKinds.filter(kind => !existing.some(task => task.kind === kind));
      const output = language ? 'E,F,W use ' + language + '. F/W expected is exact printed output. '
        : 'E,F,W use short pseudocode or symbolic rule. F/W prompts require one exact short answer. ';
      const question = 'In ' + localeName + ', write varied tasks for the given theory. Keep them short and concrete. ' + output
        + practiceInstruction + ' Return only ' + missing.join(',') + '.';
      function finish(result: NativePractice[]) {
        setProgress(null);
        if (result.length < 3) setError('Не удалось подготовить упражнения по теории');
        else setTasks(result);
      }
      ask(question, JSON.stringify({ theory: value.slice(0, 1000), topic: title,
        recent: history.slice(-2), used: existing.map(task => task.prompt.slice(0, 44)) }), repair ? 80 : 43, repair ? 99 : 80, text => {
        const prompts = new Set(existing.map(task => task.prompt.toLowerCase()));
        const additions = readPractice(text, missing).filter(task => !prompts.has(task.prompt.toLowerCase())
          && practiceMatchesTheory(task, value, title));
        const combined = [...existing, ...additions].sort((a, b) => practiceKinds.indexOf(a.kind) - practiceKinds.indexOf(b.kind));
        if (!repair && combined.length < practiceKinds.length) preparePractice(value, combined, true);
        else finish(combined);
      }, () => { if (!repair) preparePractice(value, existing, true); else finish(existing); });
    }

    ask('Explain ' + title + ' in ' + localeName + ' only. Write two short paragraphs and one concrete worked example. No English labels, title, quiz or answer key. Use the context to revisit missed skills and increase difficulty after strong results.',
      JSON.stringify({ verified, history }), 0, 43, text => {
        const value = nativeTheory(text, title, t('Пример'));
        if (value.length < 35 || /^Модель не сформировала ответ/u.test(value)) {
          setProgress(null); setError('Не удалось подготовить теорию'); return;
        }
        setTheory(value);
        preparePractice(value);
      });
  }, [assistant, consent, language, locale, subject, subjectKey, topic]);

  useEffect(() => {
    if (!assistant || !consent || !topic) return;
    const frame = requestAnimationFrame(generate);
    const hide = () => { if (document.hidden) stop(); };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', stop);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', stop);
      abort.current?.();
      abort.current = null;
    };
  }, [assistant, consent, generate, stop, topic]);

  function finishPractice() {
    const answered = checks.current.size;
    const correct = [...checks.current.values()].filter(Boolean).length;
    updateSettings({ nativeLessonCompletedAt: new Date().toISOString(), nativePractice: [
      ...(profile.settings.nativePractice ?? []), { subject: subjectKey, topic, answered, correct, total: tasks.length, review },
    ].slice(-20) });
    setCompleted(true);
  }

  const task = tasks[index];
  return <div className="course-page">
    <header className="page-intro"><h1><AnimatedTitle key={locale} text={t(topic)} /></h1></header>
    {!assistant ? <p role="status">{t('Локальная модель недоступна')}</p>
      : !consent ? <Button onClick={() => setAiConsent(true)}>{t('Разрешить локальному ИИ создавать занятия')}</Button>
      : progress !== null ? <div className="native-lesson-pending">
          <div className="lesson-progress-loading"><LessonProgressRing progress={progress} /><Button variant="secondary" onClick={stop}>{t('Остановить')}</Button></div>
        </div> : null}
    {(theory || error) && <article className="native-lesson">
      {theory && <section className="native-lesson-panel"><h2>{t('Теория')}</h2><p><LessonText text={theory} inlineMarkup /></p></section>}
      {error && <section className="native-lesson-panel"><p role="alert">{t(error)}</p><Button onClick={generate}>{t('Повторить')}</Button></section>}
      {task && !completed && <section className="native-lesson-panel native-lesson-practice">
        <p>{t('Задание')} {index + 1} / {tasks.length}</p>
        <PracticeQuestion key={locale + ':' + index + ':' + task.prompt} task={task} language={language} index={index}
          draftId={JSON.stringify([subjectKey, topic, task.prompt])} onChecked={passed => checks.current.set(index, passed)}
          last={index + 1 === tasks.length} onNext={() => index + 1 < tasks.length ? setIndex(index + 1) : finishPractice()}
          review={review} onReview={setReview} />
      </section>}
      {completed && <p role="status">{t('Занятие завершено ✓')}</p>}
    </article>}
  </div>;
}

function normalizeOutput(value: string) {
  return value.replace(/\r\n/g, '\n').replace(/\n$/, '');
}

function PracticeQuestion({ task, language, index, draftId, onChecked, last, onNext, review, onReview }: {
  task: NativePractice; language?: 'python' | 'javascript'; index: number; draftId: string;
  onChecked: (passed: boolean) => void; last: boolean; onNext: () => void; review: boolean; onReview: (review: boolean) => void;
}) {
  const [selected, setSelected] = useState<number[]>([]);
  const [answer, setAnswer] = useState('expected' in task && language ? task.code ?? '' : '');
  const [feedback, setFeedback] = useState<{ passed: boolean; error?: string } | null>(null);
  const [checking, setChecking] = useState(false);
  const python = useRef<PythonSession | null>(null);
  const draftEdited = useRef(false);
  const active = useRef(true);
  const runtime = useRuntime(() => {});
  function checked(passed: boolean, error?: string) {
    setChecking(false); setFeedback({ passed, error }); onChecked(passed);
  }
  useEffect(() => {
    active.current = true;
    if ('expected' in task) void loadSourceDraft('native-practice', draftId).then(saved => {
      if (active.current && !draftEdited.current && saved) setAnswer(saved.source);
    }).catch(() => {});
    return () => { active.current = false; python.current?.dispose(); };
  }, [draftId, task]);
  useEffect(() => {
    if (!checking || language !== 'javascript' || !('expected' in task)) return;
    if (runtime.status === 'ready') {
      checked(normalizeOutput(runtime.logs.filter(entry => entry.level === 'log').map(entry => entry.message).join('\n')) === normalizeOutput(task.expected));
    } else if (runtime.status === 'error') checked(false, runtime.logs.find(entry => entry.level === 'error')?.message);
  }, [checking, language, runtime.status, runtime.logs, task]);
  async function check() {
    if ('options' in task) {
      checked(task.options.every((option, i) => option.correct === selected.includes(i)));
    } else if (language === 'python') {
      setChecking(true);
      python.current ??= new PythonSession();
      const result = await python.current.run(answer, () => {});
      if (active.current) checked(result.status === 'success' && normalizeOutput(result.stdout) === normalizeOutput(task.expected), result.error);
    } else if (language === 'javascript') {
      setChecking(true);
      runtime.run({ html: '', css: '', javascript: answer });
    } else {
      checked(answer.trim() === task.expected.trim());
    }
  }
  const canCheck = 'options' in task ? selected.length === (task.kind === 'M' ? 3 : 1) : Boolean(answer.trim());
  return <>
    <h2>{t(exerciseTitles[task.kind])}</h2>
    <p><LessonInline text={task.prompt} /></p>
    {task.code && ('options' in task || !language) && <pre>{task.code}</pre>}
    {'options' in task ? <div role="group" aria-label={t(exerciseTitles[task.kind])} className="native-practice-options">
      {task.options.map(({text, correct}, i) => <button type="button" key={text} className="button button-secondary"
        aria-pressed={selected.includes(i)} data-correct={feedback && correct || undefined} onClick={() => {
          setFeedback(null);
          setSelected(previous => task.kind !== 'M' ? [i] : previous.includes(i) ? previous.filter(value => value !== i) : [...previous, i].slice(-3));
        }}><LessonInline text={text} /></button>)}
    </div> : <>
      {language && <p>{t('Ожидаемый вывод')}: <code>{task.expected}</code></p>}
      <textarea rows={language ? 5 : 3} spellCheck={false} maxLength={6000} disabled={checking}
        aria-label={t('Ответ к заданию') + ' ' + (index + 1)} value={answer} onChange={event => {
          draftEdited.current = true; setFeedback(null); setAnswer(event.currentTarget.value);
        }} onBlur={() => { void saveSourceDraft('native-practice', draftId, answer).catch(() => {}); }} />
    </>}
    {language === 'javascript' && <iframe title={t('Изолированный исполнитель JavaScript')} ref={runtime.frameRef}
      sandbox="allow-scripts" srcDoc={runtime.document} hidden />}
    {feedback && <p role="status">{t(feedback.passed ? 'Правильно' : 'Пока неверно')}{feedback.error && <code> {feedback.error}</code>}</p>}
    {feedback && last && <label className="native-practice-review">
      <button type="button" role="switch" aria-checked={review} aria-label={t('Нужно повторить')} onClick={() => onReview(!review)} className="native-practice-switch"><span /></button>
      {t('Нужно повторить')}
    </label>}
    <div className="native-lesson-actions">
      <Button variant={feedback ? 'secondary' : 'primary'} disabled={!canCheck || checking} onClick={() => void check()}>
        {t(checking ? 'Проверяем…' : 'Проверить ответ')}
      </Button>
      {feedback && <Button onClick={onNext}>{t(last ? 'Завершить занятие' : 'Следующее задание')}</Button>}
    </div>
  </>;
}

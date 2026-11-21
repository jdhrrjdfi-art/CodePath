import { t } from "../i18n/locale";
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Check, CodeXml } from 'lucide-react';
import type { LessonFlowDefinition } from '../domain/lesson-flow';
import { canPractice, getLearningProgress, shouldShowPractice } from '../learning/lesson-flow';
import { useLearning } from '../state/learning-context';
import { HtmlExample } from './TheoryExample';
import { TheoryReference } from './TheoryReference';
import { EditorGuide } from './EditorGuide';
import { Button } from './ui';
import { LessonGuideContext } from './lesson-guide-context';
import { getPythonLesson } from '../content/catalog';
import { practiceProgress } from '../learning/practice-progress';
import { useSurfaceMotion } from '../appearance/motion';


export function LessonFlow({ flow, title, courseLink, mode, children, routeBase, preparation = 'required', practiceLabel, onGuideClose }: { flow: LessonFlowDefinition; title: string; courseLink: string; mode?: string; children: ReactNode; routeBase?: string; preparation?: 'required' | 'optional'; practiceLabel?: string; onGuideClose?: (status: 'completed' | 'skipped') => void }) {
  const { profile, updateLessonLearning, saveState } = useLearning();
  const progress = getLearningProgress(profile, flow);
  const unlocked = preparation === 'optional' || canPractice(profile, flow);
  const showPractice = shouldShowPractice(profile, flow, mode, preparation);
  const [guideOpen, setGuideOpen] = useState(false);
  const [selectedAnswer, setSelectedAnswer] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const currentIndex = Math.max(0, flow.steps.findIndex((step) => step.id === progress.currentStepId));
  const step = flow.steps[currentIndex];
  const checkpoint = progress.phase === 'understanding';
  const surface = useRef<HTMLElement>(null);
  useSurfaceMotion(surface, step.id + ':' + checkpoint, 'reveal', !showPractice);
  const answer = flow.question.options.find((option) => option.id === progress.lastAnswer);
  const automaticGuide = showPractice && !profile.completed[flow.lessonId] && !progress.editorGuide && !(flow.editorKind === 'python' && profile.languageLearning?.python?.program?.editorGuide);
  const python = flow.editorKind === 'python';
  const practiceLesson = python ? getPythonLesson(flow.lessonId) : undefined;
  const practice = practiceLesson ? practiceProgress(profile, practiceLesson) : undefined;
  const closeGuide = useCallback((status: 'completed' | 'skipped') => {
    if (onGuideClose) onGuideClose(status);
    else updateLessonLearning(flow.lessonId, { type: 'guide', status });
    setGuideOpen(false);
  }, [flow.lessonId, updateLessonLearning, onGuideClose]);
  const base = routeBase ?? '#/learn/' + flow.lessonId;
  const navigate = (destination: 'theory' | 'practice') => { window.location.hash = base + '/' + destination; };

  useEffect(() => {
    if (mode === 'practice' && !unlocked) window.location.replace(base + '/theory');
  }, [mode, unlocked, base]);

  useEffect(() => {
    if (mode === 'practice' && unlocked && !progress.practiceOpenedAt) updateLessonLearning(flow.lessonId, { type: 'practice' });
  }, [mode, unlocked, progress.practiceOpenedAt, flow.lessonId, updateLessonLearning]);

  useEffect(() => {
    if (!showPractice) heading.current?.focus();
  }, [showPractice, progress.currentStepId, progress.phase]);

  if (showPractice) return <>
    <div className="lesson-flow-strip">
      <span><Check size={15} />{practiceLabel ?? (python ? practice?.completedAt ? t("Три упражнения пройдены. Можно повторить любое.") : practice?.legacyCompleted ? t("Прошлый результат сохранён · новая практика отдельно") : t("С теорией разобрались. Попробуй в коде.") : profile.completed[flow.lessonId] ? t("Урок уже пройден — можно повторить") : t("Подготовка завершена · ваша практика"))}</span>
      <div><TheoryReference flow={flow} title={title} /><Button variant="ghost" aria-label={t("Как пользоваться редактором")} onClick={() => setGuideOpen(true)}>{t("Как работать")}</Button></div>
    </div>
    {!python && (automaticGuide || guideOpen) && <EditorGuide onClose={(status) => { updateLessonLearning(flow.lessonId, { type: 'guide', status }); setGuideOpen(false); }} />}
    <LessonGuideContext.Provider value={python ? { open: automaticGuide || guideOpen, close: closeGuide } : null}>{children}</LessonGuideContext.Provider>
  </>;

  return <div className="theory-page">
    <a href={courseLink} className="theory-back"><ArrowLeft size={16} />{t("К занятиям курса")}</a>
    <div className="theory-heading"><p className="eyebrow">{t("ТЕОРИЯ → ПОНИМАНИЕ → ПРАКТИКА")}</p><h1>{title}</h1><p className="muted">{flow.introduction ?? t("Сначала разберёмся на маленьких примерах. Затем соберём свою страницу.")}</p></div>
    <div className="theory-layout">
      <nav className="theory-steps" aria-label={t("Шаги теории")}>
        {flow.steps.map((item, index) => <button key={item.id} disabled={!flow.steps.slice(0, index).every((previous) => progress.completedStepIds.includes(previous.id))} aria-current={!checkpoint && step.id === item.id ? 'step' : undefined} onClick={() => { setSelectedAnswer(null); updateLessonLearning(flow.lessonId, { type: 'visit', stepId: item.id }); }}>
          <span>{progress.completedStepIds.includes(item.id) ? <Check size={14} /> : index + 1}</span>{item.title}
        </button>)}
        <div className={'theory-checkpoint-label' + (checkpoint ? ' active' : '')}><span>{flow.steps.length + 1}</span>{t("Проверка понимания")}</div>
        <p className="muted">{python ? t("К любому прочитанному шагу можно вернуться. После теории попробуешь написать код сам.") : t("Можно вернуться к любому прочитанному шагу. Теория не заменяет проверку вашего кода.")}</p>
      </nav>
      <section ref={surface} className="theory-content" aria-label={checkpoint ? t("Проверка понимания") : t("Материал урока")}>
        <p className="eyebrow">{checkpoint ? t("КОРОТКИЙ ВОПРОС") : t("ШАГ ") + (currentIndex + 1) + t(" ИЗ ") + flow.steps.length}</p>
        <h2 ref={heading} tabIndex={-1}>{checkpoint ? t("Проверим идею, не память") : step.title}</h2>
        {!checkpoint ? <>
          {step.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
          {step.code && <pre className="theory-code"><code>{step.code}</code></pre>}
          {step.example && <HtmlExample key={step.id} examples={step.example} />}
          <div className="theory-actions"><Button variant="secondary" disabled={currentIndex === 0} onClick={() => updateLessonLearning(flow.lessonId, { type: 'visit', stepId: flow.steps[currentIndex - 1].id })}><ArrowLeft size={15} />{t("Назад")}</Button><Button onClick={() => { setSelectedAnswer(null); updateLessonLearning(flow.lessonId, { type: 'read', stepId: step.id }); }}>{currentIndex === flow.steps.length - 1 ? t("Проверить понимание") : t("Далее")}<ArrowRight size={15} /></Button></div>
        </> : <>
          <p>{flow.question.prompt}</p><pre className="theory-code"><code>{flow.question.code}</code></pre>
          <form onSubmit={(event) => { event.preventDefault(); if (selectedAnswer) updateLessonLearning(flow.lessonId, { type: 'answer', optionId: selectedAnswer }); }}>
            <fieldset className="understanding-options"><legend>{python ? t("Выбери один ответ") : t("Выберите один ответ")}</legend>{flow.question.options.map((option) => <label key={option.id}><input type="radio" name="understanding" value={option.id} checked={selectedAnswer === option.id} onChange={() => setSelectedAnswer(option.id)} /><span>{option.text}</span></label>)}</fieldset>
            <Button type="submit" disabled={!selectedAnswer}>{t("Ответить")}</Button>
          </form>
          {answer && <div role="status" className={'understanding-feedback' + (progress.lastAnswer === flow.question.correctOptionId ? ' correct' : '')}><strong>{progress.lastAnswer === flow.question.correctOptionId ? python ? t("Да, верно.") : t("Вы поняли главное.") : t("Разберём ещё раз.")}</strong><p>{answer.explanation}</p>{progress.lastAnswer !== flow.question.correctOptionId && <Button variant="ghost" onClick={() => { setSelectedAnswer(null); updateLessonLearning(flow.lessonId, { type: 'visit', stepId: flow.steps[1].id }); }}>{flow.reviewLabel ?? t("Вернуться к примеру с тегами")}</Button>}</div>}
          <div className="theory-actions"><Button variant="secondary" onClick={() => updateLessonLearning(flow.lessonId, { type: 'visit', stepId: flow.steps[flow.steps.length - 1].id })}><ArrowLeft size={15} />{t("К объяснению")}</Button>{unlocked && <Button onClick={() => navigate('practice')}><CodeXml size={16} />{t("Перейти к практике")}</Button>}</div>
        </>}
        {unlocked && !checkpoint && <p className="theory-practice-link"><button className="text-link" onClick={() => navigate('practice')}>{t("Вернуться к доступной практике")}<ArrowRight size={15} /></button></p>}
        <p className="theory-save" role="status">{saveState === 'error' ? t("Сохранение недоступно: этот шаг останется только до закрытия страницы.") : saveState === 'saving' ? t("Сохраняем шаг…") : t("Прогресс теории сохраняется на этом устройстве.")}</p>
      </section>
    </div>
  </div>;
}

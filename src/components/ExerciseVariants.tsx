import { t } from "../i18n/locale";
import { useEffect, useRef, useState } from 'react';
import type { TutorStatus, ModelLocation } from '../ai/contracts';
import { tutorApi, watchTutorStatus } from '../ai/client';

import type { PythonLesson, PythonExercise } from '../domain/python';
import type { ExerciseVariant, VariantSpec, PreflightReceipt } from '../domain/variants';
import { useLearning } from '../state/learning-context';
import { lessonVariants, nextPreparedSpec, rejectRepeatedVariant } from '../learning/variants';
import { skillForLesson, skillReport } from '../learning/skills';
import { creatorPreparedSpecs } from '../content/creator-templates.mjs';
import { buildVariantExercise } from '../content/exercise-templates.mjs';
import { preflightVariant } from '../learning/variant-preflight';
import { AiConsentControl } from './TutorPanel';
import { tutorClientTimeoutMs } from '../ai/request-timeout';
import { Sheet } from './Sheet';
import { Button } from './ui';
import type { ProgramReference } from '../domain/program';
import { programPreparedPool } from '../content/program-tasks.mjs';
import { nextProgramSpec, programStepContext, programVariants, validateProgramVariant } from '../learning/program-practice';

export function ExerciseVariants({ lesson, parentId, purpose, setPurpose, disabled = false, program, createLabel = t("Другое задание") }: { lesson: PythonLesson; parentId: string; purpose: ExerciseVariant['purpose'] | null; setPurpose: (value: ExerciseVariant['purpose'] | null) => void; disabled?: boolean; program?: ProgramReference; createLabel?: string }) {
  const { profile, addVariant, selectVariant, selectProgramVariant } = useLearning();
  const [status, setStatus] = useState<TutorStatus>({ available: false, session: null });
  const [includeProgress, setIncludeProgress] = useState(false);
  const [includeGoal, setIncludeGoal] = useState(false);
  const [templateId, setTemplateId] = useState('');
  const [stage, setStage] = useState<'idle' | 'generating' | 'checking'>('idle');
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  const origin = useRef<ExerciseVariant['origin']>('prepared');
  const entries = program ? programVariants(profile, program) : lessonVariants(profile, lesson.id), skill = skillForLesson(lesson.id);
  const programStep = program ? programStepContext(profile, program).step : undefined;
  const options = [...new Map(((programStep ? programPreparedPool(skill?.id ?? '', programStep) : creatorPreparedSpecs(skill?.id ?? '')) as VariantSpec[]).map(spec => [spec.templateId, spec])).values()];
  const activeId = program ? profile.languageLearning?.[program.languageId]?.program?.practiceByRevision?.[program.revisionId]?.[String(program.stepIndex)]?.activeVariantId : profile.exerciseVariants?.activeByLesson[lesson.id];
  const busy = stage !== 'idle';
  useEffect(() => {
    if (!purpose) return;
    const controller = new AbortController();
    void watchTutorStatus(setStatus, controller.signal).catch(() => {});
    return () => { controller.abort(); request.current?.abort(); };
  }, [purpose]);
  useEffect(() => { if (!profile.aiConsent?.enabled && origin.current === 'ai') request.current?.abort(); }, [profile.aiConsent?.enabled]);
  async function publish(spec: VariantSpec, source: ExerciseVariant['origin'], controller: AbortController, providerKind?: ModelLocation) {
    let receipt: PreflightReceipt | undefined;
    if (program) validateProgramVariant(profile, program, spec, lesson.id);
    if (source === 'ai') rejectRepeatedVariant(profile, lesson.id, spec, templateId || undefined, program);
    if (source === 'ai' || spec.templateVersion === 2 || program) {
      setStage('checking');
      receipt = await preflightVariant(spec, { signal: controller.signal, onProgress: (done, total) => setProgress(t("Проверяю задание в Python: ") + done + t(" из ") + total) });
    }
    controller.signal.throwIfAborted();
    addVariant(lesson.id, parentId, spec, source, purpose ?? 'alternate', { preflight: receipt, providerKind, requestedTemplateId: templateId || undefined, program, relatedVariantId: program && purpose === 'reinforce' ? activeId : undefined });
    setPurpose(null);
  }
  async function prepared() {
    if (request.current || disabled) return;
    const controller = new AbortController(); request.current = controller; origin.current = 'prepared'; setError('');
    try {
      const selected = program ? nextProgramSpec(profile, program, templateId || undefined) : templateId ? options.find(option => option.templateId === templateId) : nextPreparedSpec(profile, lesson);
      if (!selected) throw new Error(t("Для этой формы пока нет подготовленного задания"));
      await publish(selected, 'prepared', controller);
    } catch (problem) { setError(controller.signal.aborted ? t("Проверка отменена. Прежний код не изменён.") : problem instanceof Error ? problem.message : t("Не удалось открыть задание")); }
    finally { setStage('idle'); request.current = null; setProgress(''); }
  }
  async function generate() {
    if (!profile.aiConsent?.enabled || !status.session || !skill || request.current || disabled) return;
    const controller = new AbortController(); request.current = controller; origin.current = 'ai';
    const timer = setTimeout(() => controller.abort(), tutorClientTimeoutMs(status.engine));
    setStage('generating'); setError('');
    try {
      const report = skillReport(profile, skill);
      const generated = await tutorApi.generateVariant({ consent: true, languageId: 'python', skillId: skill.id, templateId: templateId || undefined,
        recentTemplateIds: entries.slice(-5).map(item => item.spec.templateId),
        question: purpose === 'reinforce' ? t("Предложи небольшое закрепление этого навыка с подходящей формой задачи.") : t("Предложи содержательно другую задачу этого навыка."),
        completedLessonIds: [], programStep: programStep ? { action: programStep.action, difficulty: programStep.difficulty } : undefined,
        facts: includeProgress ? [{ skillId: skill.id, passed: report.passed, independent: report.independent, assisted: report.assisted, difficulties: report.difficulties, evidenceIds: report.evidence.map(item => item.source).filter(id => id.startsWith('attempt:')).slice(-30) }] : [],
        goal: includeGoal ? profile.languageLearning?.python?.goal?.description : undefined,
      }, status.session, controller.signal);
      clearTimeout(timer);
      await publish(generated.spec, 'ai', controller, generated.providerKind);
    } catch (problem) { setError(controller.signal.aborted ? t("Запрос или проверка отменены. Прежний код не изменён.") : problem instanceof Error ? problem.message : t("Не удалось получить задание")); }
    finally { clearTimeout(timer); setStage('idle'); request.current = null; setProgress(''); }
  }
  return <section className="exercise-variants" aria-label={t("Варианты практики")}>
    <div className="variant-actions"><Button variant="secondary" disabled={disabled} onClick={() => { setError(''); setPurpose('alternate'); }}>{createLabel}</Button><Button variant="ghost" disabled={disabled} onClick={() => { setError(''); setPurpose('reinforce'); }}>{t("Закрепить тему")}</Button>
      {entries.length > 0 && <label>{t("Мои варианты")}<select disabled={disabled} aria-label={t("Мои варианты")} value={activeId ?? ''} onChange={event => program ? event.target.value && selectProgramVariant(program, event.target.value) : selectVariant(lesson.id, event.target.value || undefined)}><option value="" disabled={Boolean(program)}>{program ? t("Выбери задание серии") : t("Основные упражнения")}</option>{entries.map((item, index) => <option key={item.id} value={item.id}>{index + 1}. {item.exercise.title} · {item.origin === 'ai' ? t("ИИ") : t("без ИИ")}</option>)}</select></label>}
    </div>
    <Sheet className="variant-sheet" open={purpose !== null} onClose={() => { request.current?.abort(); setPurpose(null); }} title={purpose === 'reinforce' ? t("Закрепить тему") : t("Другое задание")}>
      <p>{t("Новая работа хранится отдельно. Прежний код, задания и результаты не стираются. В задаче на исправление будет заготовка с ошибкой; в самостоятельной — пустое место для твоего решения.")}</p>
      {programStep && <p>{t("Формы ограничены сложностью принятого шага. Любое новое задание этой серии, включая подготовленное, проходит три реальные проверки до публикации.")}</p>}
      <label>{t("Форма задания")}<select aria-label={t("Форма задания")} disabled={busy} value={templateId} onChange={event => setTemplateId(event.target.value)}><option value="">{t("Любая форма текущего навыка")}</option>{options.map(spec => <option key={spec.templateId} value={spec.templateId}>{(buildVariantExercise(spec, 'option') as PythonExercise).title}</option>)}</select></label>
      <Button onClick={() => void prepared()} disabled={busy || disabled}>{t("Открыть подготовленный вариант")}</Button><p>{t("Без ИИ и платного API. Новые формы проверяются эталоном, другим правильным способом и ошибочным решением в настоящем Python до открытия.")}</p>
      <h3>{t("Новый вариант от ИИ")}</h3>
      {!status.available&&<p role="status">{t("Помощник не подключён")} <a href="#/settings?section=ai">{t("Настройки ИИ")}</a></p>}{status.available && <><p>{t("Модель выбирает форму и параметры. Условие и критерии задаёт проверяемый шаблон; после ответа модель не может объявить задание готовым без реальных проверок. Запрос использует квоту провайдера. Язык, навык и ID последних пяти форм отправятся всегда, без кода и текстов твоих решений.")}</p><AiConsentControl />
        <label className="tutor-choice"><input type="checkbox" checked={includeProgress} onChange={event => setIncludeProgress(event.target.checked)} />{t("Отправить сводку результатов этого навыка")}</label>
        <label className="tutor-choice"><input type="checkbox" checked={includeGoal} onChange={event => setIncludeGoal(event.target.checked)} />{t("Отправить описание учебной цели Python")}</label></>}
      {programStep && status.available && <p>{t("Для серии также отправятся действие шага и сложность. Сама программа, цель и исходники не отправляются автоматически.")}</p>}
      <Button variant="secondary" disabled={!status.available || !profile.aiConsent?.enabled || busy || disabled} onClick={() => void generate()}>{stage === 'generating' ? t("Жду вариант…") : t("Запросить вариант у ИИ")}</Button>
      {stage === 'checking' && <p role="status">{progress}{t(" · задание ещё не опубликовано")}</p>}
      {busy && <Button variant="ghost" onClick={() => request.current?.abort()}>{t("Отменить запрос")}</Button>}
      {error && <p role="alert">{error}</p>}
    </Sheet>
  </section>;
}

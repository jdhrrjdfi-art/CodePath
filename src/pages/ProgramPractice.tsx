import { t } from "../i18n/locale";
import { useState } from 'react';
import type { ProgramReference } from '../domain/program';
import type { ExerciseVariant } from '../domain/variants';
import { programStepContext, programStepHref, programStepProgress, programStepReady } from '../learning/program-practice';
import { currentVariantExercise, variantDraftId } from '../learning/variants';
import { getLessonFlow } from '../content/lesson-flows';
import { useLearning } from '../state/learning-context';
import { LessonFlow } from '../components/LessonFlow';
import { PythonWorkspace } from '../components/PythonWorkspace';
import { ExerciseVariants } from '../components/ExerciseVariants';
import { Button, ProgressBar } from '../components/ui';
import { modelLabel } from '../components/AiConnection';

export function ProgramPractice({ reference, mode }: { reference: ProgramReference; mode?: string }) {
  const { profile, updateLanguage } = useLearning();
  let context;
  try { context = programStepContext(profile, reference); }
  catch (problem) { return <div className="course-page"><h1>{t("Шаг программы недоступен")}</h1><p>{problem instanceof Error ? problem.message : t("Открой принятую программу.")}</p><a className="button button-secondary" href="#/learn">{t("Выбрать направление")}</a></div>; }
  if (!programStepReady(profile, reference)) return <div className="course-page"><h1>{t("Сначала подготовка")}</h1><p>{t("Пройди необходимый предыдущий навык в уроке или принятой программе. Один выбор ветки не подтверждает подготовку.")}</p><a className="button button-primary" href={'#/program/' + reference.languageId}>{t("К шагам программы")}</a></div>;
  const flow = getLessonFlow(context.lesson.id);
  if (!flow) return <div className="course-page"><h1>{t("Материал готовится")}</h1></div>;
  return <LessonFlow flow={flow} title={context.lesson.title} mode={mode ?? 'practice'} routeBase={programStepHref(reference)} courseLink={'#/program/' + reference.languageId}
    onGuideClose={status => updateLanguage(reference.languageId, {program:{...profile.languageLearning![reference.languageId].program!,editorGuide:{status,at:new Date().toISOString()}}})}
    preparation={context.step.action === 'learn' ? 'required' : 'optional'} practiceLabel={context.step.action === 'learn' ? t("Подготовка пройдена. Теперь практика твоей программы.") : context.step.action === 'review' ? t("Повторение: попробуй вспомнить сам, теория всегда рядом.") : t("Практика программы. Теорию можно открыть в любой момент.")}>
    <ProgramSeries reference={reference} />
  </LessonFlow>;
}

function ProgramSeries({ reference }: { reference: ProgramReference }) {
  const { profile } = useLearning();
  const [busy, setBusy] = useState(false);
  const [purpose, setPurpose] = useState<ExerciseVariant['purpose'] | null>(null);
  const { revision, step, skill, lesson } = programStepContext(profile, reference);
  const progress = programStepProgress(profile, reference);
  const variant = progress.active;
  function next() {
    if (progress.done) window.location.hash = '/program/' + reference.languageId;
    else setPurpose('alternate');
  }
  return <div className="python-practice program-practice">
    <div className="skill-practice-links"><a className="subtle-link" href={'#/program/' + reference.languageId}>{t("Моя программа · версия ")}{revision.version}</a><a className="subtle-link" href={'#/skills/' + reference.languageId}>{t("Другой путь · код сохранится")}</a><a className="subtle-link" href="#/knowledge">{t("Мои знания")}</a></div>
    <section className="exercise-progress" aria-label={t("Практика шага программы")}>
      <div><p>{skill.title}</p><span>{t("Готово ")}{progress.completed}{t(" из ")}{progress.total}{t(" · без подсказок решено разных задач: ")}{progress.independent}</span></div>
      <ProgressBar value={Math.round(progress.completed / progress.total * 100)} label={t("Прогресс шага программы")} />
      <details className="program-evidence"><summary>{t("Почему этот шаг и как считается прогресс")}</summary><p>{step.reason}</p><p>{t("Считаются только разные задания, которые проверил ты. Подготовительные запуски и просмотр теории не дают прогресс. Это не оценка владения всем навыком.")}</p></details>
      {progress.done && <p role="status">{t("Практика шага выполнена. Можно выбрать следующую тему или вернуться к любому заданию.")}</p>}
    </section>
    {!variant && <section className="settings-section"><h2>{t("Начни серию этого шага")}</h2><p>{t("Подготовь первое задание: выбери проверенный вариант без ИИ или запрос к подключённой модели. Обновление страницы ничего не генерирует.")}</p></section>}
    <ExerciseVariants createLabel={variant ? t("Другое задание") : t("Подготовить первое задание")} program={reference} lesson={lesson} parentId={lesson.exercises[0].id} purpose={purpose} setPurpose={setPurpose} disabled={busy} />
    {variant && <><div className="reinforcement-banner"><p>{variant.origin === 'ai' ? t("Параметры от ИИ · ") + modelLabel(variant.providerKind) : t("Подготовлено без ИИ")}{t(" · попыток: ")}{variant.attempts.length}</p><details><summary>{t("Проверки и сохранение")}</summary><p>{t("Три проверочные программы выполнены до публикации. Код и помощь каждого задания хранятся отдельно. Авторский урок не завершится автоматически.")}</p></details></div>
      <PythonWorkspace key={variant.id} variantId={variant.id} id={variantDraftId(variant)} starter={currentVariantExercise(variant).starter} lesson={lesson} exercise={currentVariantExercise(variant)} onBusyChange={setBusy}
        onReinforce={() => setPurpose('reinforce')} next={next} nextLabel={progress.done ? t("К шагам программы") : t("Продолжить серию")} />
    </>}
    {progress.done && <div className="skill-actions"><Button variant="secondary" onClick={() => { window.location.hash = '/program/' + reference.languageId; }}>{t("Выбрать следующий шаг программы")}</Button></div>}
  </div>;
}

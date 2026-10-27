import { t } from "../i18n/locale";
import { modelLabel } from './AiConnection';
import { ExerciseVariants } from './ExerciseVariants';
import { variantDraftId, currentVariantExercise } from '../learning/variants';
import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import type { PythonLesson } from '../domain/python';
import { useLearning } from '../state/learning-context';
import { loadSourceDraft } from '../storage/database';
import { exerciseDraftId, exerciseUnlocked, practiceProgress, reinforcementDraftId } from '../learning/practice-progress';
import { PythonWorkspace } from './PythonWorkspace';
import { ProgressBar } from './ui';
import { useLessonGuide } from './lesson-guide-context';

export function PythonPractice({ lesson }: { lesson: PythonLesson }) {
  const { profile, selectVariant, selectExercise, reinforceExercise, notifyStorageError } = useLearning();
  const [workspaceBusy, setWorkspaceBusy] = useState(false);
  const [variantPurpose, setVariantPurpose] = useState<'alternate' | 'reinforce' | null>(null);
  const progress = practiceProgress(profile, lesson);
  const exercise = lesson.exercises.find((item) => item.id === progress.currentExerciseId) ?? lesson.exercises[0];
  const variantId = profile.exerciseVariants?.activeByLesson[lesson.id];
  const variant = variantId ? profile.exerciseVariants?.items[variantId] : undefined;
  const variantExercise = variant ? currentVariantExercise(variant) : undefined;
  const index = lesson.exercises.indexOf(exercise);
  const reinforcement = progress.currentReinforcementOf === exercise.id && progress.exercises[exercise.id]?.reinforcement ? lesson.reinforcements?.[exercise.id] : undefined;
  const guide = useLessonGuide();
  const [legacySource, setLegacySource] = useState<string | null>(null);
  useEffect(() => {
    let disposed = false;
    loadSourceDraft('python', lesson.id).then((draft) => { if (!disposed && draft?.version === 1 && draft.languageId === 'python' && typeof draft.source === 'string') setLegacySource(draft.source); }).catch(notifyStorageError);
    return () => { disposed = true; };
  }, [lesson.id, notifyStorageError]);
  function visit(exerciseId: string) {
    if (guide?.open) guide.close('skipped');
    selectVariant(lesson.id);
    selectExercise(lesson.id, exerciseId);
  }
  return <div className="python-practice">
    <div className="practice-toolbar"><section className="exercise-progress" aria-label={t("Прогресс внутри урока")}>
      <div><p>{t("Упражнение ")}{index + 1}{t(" из ")}{progress.total}</p><span>{t("Готово ")}{progress.completed.length}{t(" из ")}{progress.total}{t(" · осталось ")}{progress.total - progress.completed.length}</span></div>
      <nav aria-label={t("Упражнения урока")}>{lesson.exercises.map((item, position) => <button key={item.id} aria-label={t("К упражнению ") + (position + 1)} aria-current={item.id === exercise.id ? 'step' : undefined} disabled={!exerciseUnlocked(profile, lesson, item.id)} onClick={() => visit(item.id)}>{progress.exercises[item.id]?.passedAt ? <Check size={17} /> : position + 1}</button>)}</nav>
      <ProgressBar value={Math.round(progress.completed.length / progress.total * 100)} label={t("Упражнения текущей версии")} />
    </section>
    <ExerciseVariants disabled={workspaceBusy} lesson={lesson} parentId={exercise.id} purpose={variantPurpose} setPurpose={setVariantPurpose} /></div>
    {variant && <div className="reinforcement-banner"><p>{t("Отдельный вариант · ")}{variant.origin === 'ai' ? t("параметры от ИИ · ") + modelLabel(variant.providerKind) + t(", проверка программная") : t("подготовлен без ИИ")}{t(" · попыток: ")}{variant.attempts.length}</p>{variant.preflight && <p>{t("Три эталонных примера проверены Python перед открытием.")}</p>}<button className="button button-secondary" onClick={() => selectVariant(lesson.id)}>{t("К основному упражнению")}</button></div>}
    {!variant && reinforcement && <div className="reinforcement-banner"><p>{t("Отдельное закрепление. Основной код и результат сохранены.")}</p><button className="button button-secondary" onClick={() => visit(exercise.id)}>{t("К основному упражнению")}</button></div>}
    <PythonWorkspace onBusyChange={setWorkspaceBusy} variantId={variant?.id} key={variant?.id ?? reinforcement?.id ?? exercise.id} id={variant ? variantDraftId(variant) : reinforcement ? reinforcementDraftId(lesson, exercise.id) : exerciseDraftId(lesson, exercise.id)} starter={(variantExercise ?? reinforcement ?? exercise).starter} lesson={lesson} exercise={variantExercise ?? reinforcement ?? exercise}
      reinforcementOf={!variant && reinforcement ? exercise.id : undefined}
      onReinforce={variant ? () => setVariantPurpose('reinforce') : !reinforcement && lesson.reinforcements?.[exercise.id] ? () => { if (guide?.open) guide.close('skipped'); reinforceExercise(lesson.id, exercise.id); } : undefined}
      next={variant ? () => selectVariant(lesson.id) : reinforcement ? () => visit(exercise.id) : index < lesson.exercises.length - 1 ? () => visit(lesson.exercises[index + 1].id) : undefined} />
    {progress.legacyCompleted && <aside className="practice-legacy" aria-label={t("Предыдущий результат")}>{t("Урок из предыдущей версии уже пройден, этот результат сохранён. Ниже новая практика: три отдельных упражнения, пока ")}{progress.completed.length}{t(" из ")}{progress.total}.</aside>}
    {legacySource !== null && <details className="legacy-draft"><summary>{t("Код предыдущей версии урока")}</summary><p>{t("Он сохранён отдельно. Новые упражнения не перезаписывают этот черновик.")}</p><pre>{legacySource || t("(пустой черновик)")}</pre></details>}
    <div className="skill-practice-links"><a className="subtle-link" href="#/skills/python">{t("Сменить ветку · код сохранится")}</a><a className="subtle-link" href="#/knowledge">{t("Мои знания")}</a></div>
  </div>;
}

import { t } from "../i18n/locale";
import { useEffect, useState } from 'react';
import { Lightbulb } from 'lucide-react';
import type { PythonExercise, PythonLesson } from '../domain/python';
import type { ExerciseDiagnosis, ExerciseHelpState } from '../domain/practice';
import { exerciseHint } from '../learning/exercise-feedback';
import { useLearning } from '../state/learning-context';
import { Button } from './ui';
import { Sheet } from './Sheet';

export function ExerciseHelp({ lesson, exercise, help, diagnosis, source, open, onOpen, onClose, onReinforce, reinforcementOf, onRequest }: {
  lesson: PythonLesson; exercise: PythonExercise; help: ExerciseHelpState; diagnosis?: ExerciseDiagnosis; source: string;
  open: boolean; onOpen: () => void; onClose: () => void; onReinforce?: () => void; reinforcementOf?: string; onRequest?: (action: 'hint' | 'solution' | 'similar-example') => void;
}) {
  const { requestExerciseHelp } = useLearning();
  const [confirm, setConfirm] = useState(false);
  const [showSolution, setShowSolution] = useState(false);
  const [similar, setSimilar] = useState(false);
  useEffect(() => { if (!open) { setConfirm(false); setShowSolution(false); setSimilar(false); } }, [open]);
  const request = (action: 'hint' | 'solution' | 'similar-example') => onRequest ? onRequest(action) : requestExerciseHelp(lesson.id, reinforcementOf ?? exercise.id, action, Boolean(reinforcementOf));
  return <div className="hint-section exercise-help">
    <p className="local-help-label">{t("Подсказки по коду · без нейросети")}</p>
    <button className="hint-button" disabled={help.hintLevel >= 3} onClick={() => request('hint')}><Lightbulb size={17} />{help.hintLevel ? t("Следующая подсказка") : t("Нужна подсказка?")}<span>{help.hintLevel}/3</span></button>
    {Array.from({ length: help.hintLevel }, (_, index) => <p key={index} className="hint-text"><span>{index + 1}.</span>{exerciseHint(exercise, index + 1, diagnosis, source)}</p>)}
    <Button variant="ghost" onClick={onOpen}>{t("Помощь и пример решения")}</Button>
    {help.solutionViewedAt && <p className="help-disclosure">{t("Пример решения уже открывался. Это сохранится в истории помощи, но код и результат не пропадут.")}</p>}
    <Sheet open={open} title={t("Помощь: ") + exercise.title} onClose={onClose} className="exercise-help-sheet">
      <p className="eyebrow">{t("Текущее упражнение")}</p><p>{exercise.prompt}</p>
      <Button variant="secondary" onClick={() => { request('similar-example'); setSimilar(true); }}>{t("Посмотреть похожий пример")}</Button>
      {similar && <div className="similar-example"><h3>{t("Похожая идея, другой текст")}</h3><pre className="theory-code">{exercise.similarExample ?? 'print("Доброе утро!")'}</pre><p>{t("Это другой пример той же идеи. Сравни его с целью упражнения, затем попробуй свой вариант.")}</p></div>}
      {!showSolution && <Button variant="ghost" onClick={() => setConfirm(true)}>{t("Показать решение")}</Button>}
      {confirm && !showSolution && <div className="solution-confirm"><p>{t("Открыть полный вариант? Он не заменит твою попытку. После просмотра можно закрепить идею на отдельном задании.")}</p><div className="action-group"><Button variant="secondary" onClick={() => { request('solution'); setShowSolution(true); setConfirm(false); }}>{t("Да, показать решение")}</Button><Button variant="ghost" onClick={() => setConfirm(false)}>{t("Пока попробую сам")}</Button></div></div>}
      {showSolution && <div className="revealed-solution"><p>{t("Один из вариантов. Он не вставляется в твой код.")}</p><pre className="theory-code">{exercise.example}</pre><h3>{t("Почему это работает")}</h3><p>{exercise.solutionExplanation ?? t("print выводит текст в кавычках. Каждый вызов по умолчанию заканчивает строку.")}</p>
        <Button variant="ghost" onClick={() => setShowSolution(false)}>{t("Закрыть пример")}</Button>
      </div>}
      {onReinforce && (showSolution || help.solutionViewedAt) && <div className="reinforce-action"><p>{t("Попробуй похожее задание без готового кода. Оно откроется отдельно: твоя программа и прежний результат останутся на месте.")}</p><Button onClick={() => { onClose(); onReinforce(); }}>{t("Закрепить самому")}</Button></div>}
      {help.solutionViewedAt && <p className="help-disclosure">{t("Просмотр решения отмечен. Он не подтверждает самостоятельное освоение навыка.")}</p>}
    </Sheet>
  </div>;
}

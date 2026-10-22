import { useRef, type ReactNode } from 'react';
import { useSurfaceMotion } from '../appearance/motion';
import { ArrowRight, Check, CircleAlert, LoaderCircle, RotateCcw, Terminal, X } from 'lucide-react';
import type { ExecutionPhase, ConsoleExecution } from '../runtime/contracts';
import type { ExerciseAssessment, ExerciseHelpState } from '../domain/practice';
import type { PythonExercise } from '../domain/python';
import type { TestResult } from '../domain/types';
import { diagnosePythonProblem, rawPythonProblem } from '../learning/exercise-feedback';
import { useLearning } from '../state/learning-context';
import { Button } from './ui';

interface PythonRuntimeView {
  phase: ExecutionPhase;
  execution: ConsoleExecution | null;
  busy: boolean;
  results: TestResult[];
  assessment?: ExerciseAssessment;
}

export function PythonResult({ runtime, source, onRun, exercise, help, onNext, nextLabel, guide, onEdit, onCheck, reinforcement, onExplain, mentor }: {
  runtime: PythonRuntimeView; source: string; onRun: () => void; exercise?: PythonExercise; help: ExerciseHelpState; onNext?: () => void; nextLabel?: string; guide?: ReactNode; onEdit?: () => void; onCheck?: () => void; reinforcement?: boolean; onExplain?: () => void; mentor?: ReactNode;
}) {
  const { saveState } = useLearning();
  const success = runtime.results.length > 0 && runtime.results.every((result) => result.passed);
  const surface = useRef<HTMLElement>(null);
  useSurfaceMotion(surface, runtime.phase + ':' + runtime.execution?.durationMs + ':' + runtime.results.map(result => result.passed).join(','), success ? onNext ? 'success' : 'lesson' : runtime.busy ? 'run' : 'result', runtime.phase !== 'idle');
  const label = { idle: 'Готов к запуску', loading: 'Загружаем Python…', running: 'Выполняем…', success: 'Выполнено', error: 'Есть ошибка', stopped: 'Остановлено', timeout: 'Время истекло' }[runtime.phase];
  const problem = runtime.assessment?.context.problem ?? (runtime.execution ? rawPythonProblem(runtime.execution) : undefined);
  const diagnosis = runtime.assessment?.diagnosis ?? (problem ? diagnosePythonProblem(problem) : undefined);
  const line = diagnosis?.line ? source.split('\n')[diagnosis.line - 1] : undefined;
  return <section ref={surface} data-guide-target="preview" className="result-panel python-result" aria-label="Результат выполнения Python">
    <div className="preview-toolbar"><span><Terminal size={15} />Вывод Python</span><span className="runtime-state" role="status">{label}</span><button className="icon-button" aria-label="Перезапустить и выполнить код" onClick={onRun} disabled={runtime.busy}><RotateCcw size={15} /></button></div>
    {guide}
    {runtime.busy && <div className="python-loading" role="status"><LoaderCircle size={18} className="spin" /><p>{runtime.phase === 'loading' ? 'Готовим Python к запуску. В первый раз понадобится немного времени.' : 'Код выполняется. Если программа зависла, нажми «Остановить».'}</p></div>}
    <div className="python-output" role="log" aria-label="Вывод программы Python">{runtime.execution?.stdout ? <pre>{runtime.execution.stdout}</pre> : <p className="muted">{runtime.execution?.status === 'success' ? 'Программа завершилась без вывода. Чтобы показать текст, используй print().' : 'Здесь появится то, что выведет print().'}</p>}</div>
    {runtime.execution?.stderr && <details className="python-stderr"><summary>Дополнительные сообщения программы</summary><pre>{runtime.execution.stderr}</pre></details>}
    {runtime.execution?.error && <div className="python-error" role="alert" aria-label="Ошибка выполнения Python">
      <h3><CircleAlert size={17} />{runtime.phase === 'stopped' ? 'Программа остановлена' : diagnosis?.title ?? 'Запуск не завершён'}</h3>
      <p>{problem ? diagnosis?.message : runtime.execution.error}</p>
      {line !== undefined && <div className="python-error-line" aria-label="Строка с ошибкой"><span>main.py · строка {diagnosis?.line}</span><pre>{line}</pre></div>}
      {problem && <p className="python-error-type">Python сообщил: {problem.type}</p>}
      <details><summary>Подробности Python</summary><pre>{runtime.execution.error}</pre></details>
    </div>}
    {onExplain && !runtime.busy && (runtime.execution?.status === 'error' || (runtime.assessment && !success)) && <Button variant="secondary" onClick={onExplain}>Объясни ошибку · ИИ</Button>}
    {onEdit && runtime.execution && !runtime.busy && <div className="result-mobile-actions mobile-panel-action"><Button variant="secondary" onClick={onEdit}>{runtime.execution.status === 'error' || (runtime.assessment && !success) ? 'Исправить код' : 'Вернуться к коду'}</Button>{onCheck && !runtime.assessment && runtime.execution.status === 'success' && <Button onClick={onCheck}>Проверить решение</Button>}</div>}
    {runtime.assessment && runtime.execution?.status === 'success' && exercise && <div className={'test-feedback' + (success ? ' test-success' : '')} aria-live="polite">
      <h3>{success ? <Check size={18} /> : <CircleAlert size={18} />}{success ? reinforcement ? 'Закрепление пройдено' : onNext ? 'Упражнение готово' : 'Три упражнения пройдены' : diagnosis?.title ?? 'Сверим результат'}</h3>
      <p>{success ? exercise.success : diagnosis?.message}</p>
      {diagnosis?.actual !== undefined && <dl className="output-comparison"><dt>Сейчас</dt><dd><pre>{diagnosis.actual}</pre></dd>{diagnosis.expected !== undefined && <><dt>Нужно</dt><dd><pre>{diagnosis.expected}</pre></dd></>}</dl>}
      {diagnosis?.line && <div className="python-error-line" aria-label="Строка для проверки"><span>main.py · строка {diagnosis.line}</span><pre>{line}</pre></div>}
      <details className="exercise-checks"><summary>Что проверено</summary><ul>{(runtime.assessment.contract?.checks.map(check => ({ id: check.kind, passed: check.passed, message: check.message })) ?? runtime.results).map((result) => <li key={result.id} className={result.passed ? 'passed' : 'failed'}>{result.passed ? <Check size={14} /> : <X size={14} />}<span>{result.message}</span></li>)}</ul></details>
      {success && <><p className="exercise-save">{saveState === 'error' ? 'Результат верный, но сохранить его не удалось. Проверь предупреждение о хранилище.' : saveState === 'saving' ? 'Сохраняем результат…' : 'Результат сохранён на этом устройстве.'}</p>
        {(help.solutionViewedAt || help.relatedSolutionViewedAt || help.hintLevel > 0) && <p className="exercise-assistance">{help.solutionViewedAt || help.relatedSolutionViewedAt ? 'Ты открывал решение. Результат сохранён с этой отметкой, но самостоятельный навык пока не подтверждён. Закрой пример и попробуй повторить сам.' : 'Ты использовал подсказки. Это отмечено в истории помощи.'}</p>}
        {onNext ? <Button onClick={onNext}>{nextLabel ?? (reinforcement ? 'Вернуться к основному упражнению' : 'Следующее упражнение')}<ArrowRight size={15} /></Button> : <Button onClick={() => { window.location.hash = '/skills/python'; }}>Выбрать следующий навык<ArrowRight size={15} /></Button>}
      </>}
      <p className="local-help-label">Разбор по коду и результату · локальные правила, не ИИ</p>
    </div>}
    {mentor}
  </section>;
}

import { useEffect, useRef, useState } from 'react';
import type { PythonExercise, PythonLesson } from '../domain/python';
import type { ExerciseAssessment, ExerciseContext, ExerciseHelpState } from '../domain/practice';
import { usePython } from '../runtime/python/usePython';
import { decodeGradingExecution, pythonGradingSource } from './python-grading';
import { assessExercise, rawPythonProblem } from './exercise-feedback';

export function useExerciseRuntime(onChecked?: (assessment: ExerciseAssessment) => void) {
  const engine = usePython(() => {});
  const [request, setRequest] = useState<{ source: string; lesson: PythonLesson; exercise: PythonExercise; help: ExerciseHelpState; reinforcementOf?: string } | null>(null);
  const processed = useRef<unknown>(null);
  const checked = useRef(onChecked);
  checked.current = onChecked;
  const raw = engine.execution;
  const decoded = raw && request ? decodeGradingExecution(raw) : null;
  const execution = decoded?.execution ?? raw;
  const context: ExerciseContext | undefined = request && execution ? {
    lessonId: request.lesson.id, exerciseId: request.exercise.id, practiceVersion: request.lesson.practiceVersion,
    reinforcementOf: request.reinforcementOf,
    code: request.source, goal: request.exercise.prompt, execution, help: request.help,
    expected: { kind: request.exercise.rule.kind, text: request.exercise.rule.kind === 'fixed' ? request.exercise.rule.expected : undefined, printCalls: request.exercise.printCalls },
    printCalls: decoded?.printCalls, features: decoded?.features, problem: decoded?.problem ?? rawPythonProblem(execution),
  } : undefined;
  const assessment = context && request && decoded?.valid ? assessExercise(request.exercise, context) : undefined;

  useEffect(() => {
    if (!raw || !assessment || processed.current === raw) return;
    processed.current = raw;
    checked.current?.(assessment);
  }, [raw, assessment]);

  function run(source: string, check?: { lesson: PythonLesson; exercise: PythonExercise; help: ExerciseHelpState; reinforcementOf?: string }, stdin = '') {
    engine.invalidate();
    processed.current = null;
    setRequest(check ? { source, ...check } : null);
    void engine.run(check ? pythonGradingSource(source) : source, [], { stdin, internalAsync:Boolean(check) });
  }

  return {
    ...engine, execution, assessment,
    results: assessment?.results ?? [],
    phase: execution && !engine.busy ? execution.status : engine.phase,
    run, invalidate: () => { setRequest(null); engine.invalidate(); },
  };
}

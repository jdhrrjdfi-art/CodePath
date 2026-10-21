import { test, expect } from '@playwright/test';

test('actual Python variable provenance separates printed values, aliases, update histories and unsupported constructs', async ({ page }) => {
  test.setTimeout(180000);
  await page.goto('/#/playground/python');
  const findings = await page.evaluate(async () => {
    const { PythonSession } = await import('/src/runtime/python/session.ts');
    const { pythonGradingSource, decodeGradingExecution } = await import('/src/learning/python-grading.ts');
    const { assessExercise } = await import('/src/learning/exercise-feedback.ts');
    const { getPythonLesson } = await import('/src/content/catalog.ts');
    const { buildVariantExercise, preparedSpecs } = await import('/src/content/exercise-templates.mjs');
    const lesson = getPythonLesson('python-variables')!;
    const update = buildVariantExercise(preparedSpecs('python.variables').find(spec => spec.templateId === 'variable.update')!, 'update-probe');
    const cases = [
      [0, 'value = "До встречи!"\nprint(value)', true],
      [0, 'прощание = "До встречи!"\nкопия = прощание\nprint(копия)', true],
      [0, 'value = "До встречи!"\nunused = value\nprint("До встречи!")', false],
      [1, 'spot = "007"\nprint(spot)', true],
      [2, 'value = 9\nprint(value)', true],
      [2, 'value: int = 9\nprint(value, end="")', true],
      [2, 'value, other = 9, 0\nprint(value)', true],
      [2, 'value = other = 9\nprint(other)', true],
      [2, 'value = 3 * 3\nprint(value)', true],
      [2, 'value = "9"\nprint(value)', false],
      [2, 'value = 9\nunused = value\nprint(9)', false],
      [2, 'value = 9\nprint(value + 0)', false],
      [2, 'def saved():\n    return 9\nvalue = saved()\nprint(value)', false],
      [3, 'value = 3\nvalue = 8\nprint(value)', true],
      [3, 'value = 3\nvalue += 5\nprint(value)', true],
      [3, 'value = 3\nvalue = value + 5\ncopy = value\nprint(copy)', true],
      [3, 'value: int = 3\nvalue = 8\nshow = print\nshow(value)', true],
      [3, 'value = 3\nold = value\nvalue = 8\nprint(value)', true],
      [3, 'from operator import add\nvalue = 3\nvalue = add(value, 5)\nprint(value)', true],
      [3, 'first = 3\nfirst = 8\nunused = first\nother = 8\nprint(other)', false],
      [3, 'value = 3\nvalue = 8\nunused = value\nprint(8)', false],
      [3, 'value = 3\ncopy = value\nvalue = 8\nprint(copy)', false],
    ] as const;
    const results = [];
    for (const [index, code, expected] of cases) {
      const exercise = index === 3 ? update : lesson.exercises[index];
      const session = new PythonSession();
      const decoded = decodeGradingExecution(await session.run(pythonGradingSource(code), () => {}));
      const assessment = assessExercise(exercise, { lessonId: lesson.id, exerciseId: exercise.id, practiceVersion: 1, code, goal: exercise.prompt,
        expected: { kind: exercise.rule.kind, printCalls: 1 }, execution: decoded.execution, features: decoded.features, printCalls: decoded.printCalls, problem: decoded.problem, help: { hintLevel: 0 } });
      results.push({ code, expected, valid: decoded.valid, actual: assessment.results.every(check => check.passed), diagnosis: assessment.diagnosis?.id });
      session.dispose();
    }
    const code = 'value = 1\n' + 'value = value + value\n'.repeat(12) + 'print(value)';
    const session = new PythonSession();
    const decoded = decodeGradingExecution(await session.run(pythonGradingSource(code), () => {}));
    results.push({ code: 'bounded-expansion', expected: false, valid: decoded.valid, actual: Boolean(decoded.features?.arithmeticTrace?.supported), diagnosis: decoded.features?.arithmeticTrace?.reason });
    session.dispose();
    return results;
  });
  expect(findings.filter(item => !item.valid || item.actual !== item.expected)).toEqual([]);
  expect(findings.find(item => item.code.includes('print(value + 0)'))!.diagnosis).toBe('variable-unsupported');
});

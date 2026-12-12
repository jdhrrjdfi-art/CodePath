import type { DynamicLearning, DynamicProgram, StudyFacts } from '../domain/dynamic';
export function studyFacts(program: DynamicProgram, state?: DynamicLearning): StudyFacts {
  if (!program.personalization?.enabled) return { version: 1, topics: [] };
  return { version: 1, topics: Object.entries(program.progress).slice(-12).flatMap(([nodeId, progress]) => {
    const node = program.accepted?.curriculum.nodes.find(item => item.id === nodeId);
    if (!node) return [];
    const activities = Object.values(progress.activities?.entries ?? {}).flatMap(entry => entry.attempts);
    const code = [...progress.attempts, ...activities.filter(attempt => attempt.check).map(attempt => ({ ...attempt, check: attempt.check! }))].slice(-1000);
    const passed = code.filter(attempt => attempt.check.passed);
    const errors = code.filter(attempt => !attempt.check.passed).slice(-2).map(attempt => {
      if(attempt.check.assessment==='model') return 'ИИ обнаружил ошибку в решении; требуется закрепление темы';
      if(attempt.check.assessment==='execution') {
        const diagnostic=attempt.check.error?.trim().split('\n').at(-1)??'';
        if (/^SyntaxError:\s*['"]\(['"] was never closed$/u.test(diagnostic)) return 'SyntaxError: скобка не закрыта';
        const errorType=/^(SyntaxError|IndentationError|NameError|TypeError|ValueError|ZeroDivisionError|IndexError|KeyError|ReferenceError):/.exec(diagnostic)?.[1];
        if (errorType) return errorType;
        return attempt.check.error ? 'Серверная проверка кода не завершилась успешно' : 'Фактический вывод программы не совпал с тестами задания';
      }
      const kind = attempt.check.error?.match(/\b[A-Za-z]+Error\b/g)?.at(-1);
      const row = attempt.check.rows.find(item => !item.passed);
      return kind ?? (row ? typeof row.expected === 'string' ? 'Текстовый вывод не совпал с условием' : 'Вход ' + row.input.join(', ') + ': ожидалось ' + row.expected + ', вернулось ' + row.actual : 'Проверка Python не завершилась');
    });
    const entries = Object.values(progress.activities?.entries ?? {});
    const material = state?.materials[program.materials[nodeId]]?.content;
    const activityKinds = material?.activitySet?.items.flatMap(item => {
      const attempts = progress.activities?.entries[item.id]?.attempts ?? [];
      if (!attempts.length) return [];
      return [{ kind: item.kind, attempts: Math.min(1000, attempts.length), passed: Math.min(1000, attempts.filter(attempt => attempt.passed).length),
        assistedAttempts: Math.min(1000, attempts.filter(attempt => attempt.assisted).length) }];
    });
    const hintUses = progress.hintLevel + entries.reduce((total, entry) => total + entry.hintLevel, 0);
    const solutionViews = Number(Boolean(progress.solutionViewedAt)) + entries.filter(entry => Boolean(entry.solutionViewedAt)).length;
    return [{ nodeId, title: node.title, attempts: Math.min(1000, code.length), passed: Math.min(1000, passed.length),
      independent: Math.min(1000, passed.filter(attempt => !attempt.assisted).length), assisted: Math.min(1000, passed.filter(attempt => attempt.assisted).length),
      quizMistakes: Math.min(1000, activities.filter(attempt => !attempt.check && !attempt.passed).length), helpUsed: hintUses > 0 || solutionViews > 0, errors,
      taskAttempts: Math.min(1000, progress.attempts.length + activities.length), hintUses: Math.min(1000, hintUses), solutionViews: Math.min(1000, solutionViews),
      ...(activityKinds ? { activityKinds } : {}) }];
  }) };
}

import type { DynamicProgram, StudyFacts } from '../domain/dynamic';
export function studyFacts(program: DynamicProgram): StudyFacts {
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
    return [{ nodeId, title: node.title, attempts: Math.min(1000, code.length), passed: Math.min(1000, passed.length),
      independent: Math.min(1000, passed.filter(attempt => !attempt.assisted).length), assisted: Math.min(1000, passed.filter(attempt => attempt.assisted).length),
      quizMistakes: Math.min(1000, activities.filter(attempt => !attempt.check && !attempt.passed).length), helpUsed: progress.hintLevel > 0 || Boolean(progress.solutionViewedAt) || Object.values(progress.activities?.entries ?? {}).some(entry => entry.hintLevel > 0 || Boolean(entry.solutionViewedAt)), errors }];
  }) };
}

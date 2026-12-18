import type { DynamicLearning, DynamicProgram, MaterialProgress, StudyFacts } from '../domain/dynamic';

function lastPractice(progress: MaterialProgress) {
  let latest = 0;
  function record(at?: string) {
    if (at) latest = Math.max(latest, Date.parse(at) || 0);
  }
  record(progress.quizPassedAt);
  record(progress.solutionViewedAt);
  record(progress.activities?.completedAt);
  for (const attempt of progress.attempts) record(attempt.at);
  for (const entry of Object.values(progress.activities?.entries ?? {})) {
    record(entry.solutionViewedAt);
    for (const attempt of entry.attempts) record(attempt.at);
  }
  return latest;
}

// Only aggregate consecutive attempts within a practice session. Never send timestamps.
export function practicePace(program: DynamicProgram) {
  if (!program.personalization?.enabled) return '';
  const times = Object.values(program.progress).flatMap(progress => [
    ...progress.attempts, ...Object.values(progress.activities?.entries ?? {}).flatMap(entry => entry.attempts),
  ]).map(attempt => Date.parse(attempt.at)).filter(Number.isFinite).sort((a,b) => a-b).slice(-13);
  const gaps = times.slice(1).map((at,i) => at-times[i]).filter(ms => ms>=1000 && ms<=600000).sort((a,b)=>a-b);
  return gaps.length < 3 ? '' : JSON.stringify({medianSecondsBetweenAttempts:Math.round(gaps[Math.floor(gaps.length/2)]/1000),intervals:gaps.length});
}

export function studyFacts(program: DynamicProgram, state?: DynamicLearning): StudyFacts {
  if (!program.personalization?.enabled) return { version: 1, topics: [] };
  const nodes = new Map(program.accepted?.curriculum.nodes.map(node => [node.id, node]));
  const recent = Object.entries(program.progress)
    .filter(([id]) => nodes.has(id))
    .map(([nodeId, progress]) => ({ nodeId, progress, at: lastPractice(progress) }))
    .sort((a, b) => a.at - b.at).slice(-12);
  return { version: 1, topics: recent.flatMap(({nodeId, progress}) => {
    const node = nodes.get(nodeId);
    if (!node) return [];
    const activities = Object.values(progress.activities?.entries ?? {}).flatMap(entry => entry.attempts);
    const code = [...progress.attempts, ...activities.filter(attempt => attempt.check).map(attempt => ({ ...attempt, check: attempt.check! }))]
      .sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).slice(-1000);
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
    const items = material?.activitySet?.items;
    type KindFacts = NonNullable<StudyFacts['topics'][number]['activityKinds']>[number];
    const byKind = new Map<KindFacts['kind'], KindFacts>();
    for (const item of items ?? []) {
      const attempts = progress.activities?.entries[item.id]?.attempts ?? [];
      if (!attempts.length) continue;
      const aggregate = byKind.get(item.kind) ?? { kind: item.kind, attempts: 0, passed: 0, assistedAttempts: 0 };
      aggregate.attempts += attempts.length;
      aggregate.passed += attempts.filter(attempt => attempt.passed).length;
      aggregate.assistedAttempts += attempts.filter(attempt => attempt.assisted).length;
      byKind.set(item.kind, aggregate);
    }
    const activityKinds = items && [...byKind.values()].map(({ kind, attempts, passed, assistedAttempts }) => ({
      kind, attempts: Math.min(1000, attempts), passed: Math.min(1000, passed), assistedAttempts: Math.min(1000, assistedAttempts),
    }));
    const hintUses = progress.hintLevel + entries.reduce((total, entry) => total + entry.hintLevel, 0);
    const solutionViews = Number(Boolean(progress.solutionViewedAt)) + entries.filter(entry => Boolean(entry.solutionViewedAt)).length;
    return [{ nodeId, title: node.title, attempts: Math.min(1000, code.length), passed: Math.min(1000, passed.length),
      independent: Math.min(1000, passed.filter(attempt => !attempt.assisted).length), assisted: Math.min(1000, passed.filter(attempt => attempt.assisted).length),
      quizMistakes: Math.min(1000, activities.filter(attempt => !attempt.check && !attempt.passed).length), helpUsed: hintUses > 0 || solutionViews > 0, errors,
      taskAttempts: Math.min(1000, progress.attempts.length + activities.length), hintUses: Math.min(1000, hintUses), solutionViews: Math.min(1000, solutionViews),
      ...(activityKinds ? { activityKinds } : {}) }];
  }) };
}

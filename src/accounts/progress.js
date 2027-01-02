const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const id = value => typeof value === 'string' && /^[\w:.-]{1,120}$/.test(value) && !['__proto__', 'constructor', 'prototype'].includes(value);
const date = value => typeof value === 'string' && value.length < 40 && Number.isFinite(Date.parse(value));
const timestamp = value => date(value) ? new Date(value).toISOString() : undefined;
const map = (value, limit, transform) => {
  if (!object(value) || Object.keys(value).length > limit) throw new Error('Invalid progress map');
  return Object.fromEntries(Object.entries(value).map(([key, entry]) => {
    if (!id(key)) throw new Error('Invalid progress identifier');
    return [key, transform(entry)];
  }));
};
function help(value) {
  if (!object(value) || !Number.isInteger(value.hintLevel) || value.hintLevel < 0 || value.hintLevel > 100) throw new Error('Invalid assistance progress');
  return { hintLevel: value.hintLevel, ...Object.fromEntries(['solutionViewedAt', 'similarExampleViewedAt', 'relatedSolutionViewedAt'].filter(key => date(value[key])).map(key => [key, timestamp(value[key])])) };
}
function exercise(value) {
  if (!object(value)) throw new Error('Invalid exercise progress');
  const result = { help: help(value.help) };
  if (date(value.passedAt)) result.passedAt = timestamp(value.passedAt);
  if (value.reinforcement !== undefined) {
    const entry = value.reinforcement;
    if (!object(entry) || entry.version !== 1 || !date(entry.startedAt)) throw new Error('Invalid reinforcement progress');
    result.reinforcement = { version: 1, startedAt: timestamp(entry.startedAt), help: help(entry.help), ...(date(entry.passedAt) ? { passedAt: timestamp(entry.passedAt) } : {}) };
  }
  return result;
}
// Explicit allow-list: no drafts, code, AI questions, settings, keys or consent.
export function accountProgress(input) {
  if (!object(input) || input.version !== 1 || !Array.isArray(input.attempts) || input.attempts.length > 10000) throw new Error('История слишком большая для синхронизации');
  return {
    version: 1,
    completed: map(input.completed, 1000, value => { if (!date(value)) throw new Error('Invalid completion date'); return timestamp(value); }),
    attempts: input.attempts.map(value => {
      if (!object(value) || !id(value.lessonId) || !date(value.at) || typeof value.passed !== 'boolean' || !Array.isArray(value.failedTests) || value.failedTests.length > 100 || !value.failedTests.every(id)) throw new Error('Invalid attempt');
      if(value.failedCriteria!==undefined&&(!Array.isArray(value.failedCriteria)||value.failedCriteria.length>100||!value.failedCriteria.every(id)))throw new Error('Invalid failed criteria');
      return { lessonId: value.lessonId, at: timestamp(value.at), passed: value.passed, failedTests: value.failedTests, ...Object.fromEntries(['courseId', 'exerciseId', 'variantId', 'reinforcementOf'].filter(key => id(value[key])).map(key => [key, value[key]])), ...Object.fromEntries(['practiceVersion', 'contractVersion'].filter(key => Number.isInteger(value[key]) && value[key] >= 0 && value[key] < 10000).map(key => [key, value[key]])), ...(value.failedCriteria?{failedCriteria:value.failedCriteria}:{}), ...(value.assistance?{assistance:help(value.assistance)}:{}) };
    }),
    lessonLearning: map(input.lessonLearning ?? {}, 1000, value => {
      if (!object(value) || !Number.isInteger(value.contentVersion) || value.contentVersion < 1 || value.contentVersion > 10000 || !id(value.currentStepId) || !['theory','understanding'].includes(value.phase) || !Array.isArray(value.completedStepIds) || value.completedStepIds.length > 200 || !value.completedStepIds.every(id)) throw new Error('Invalid theory progress');
      return { contentVersion: value.contentVersion, currentStepId: value.currentStepId, phase: value.phase, completedStepIds: [...new Set(value.completedStepIds)], ...(id(value.lastAnswer) ? { lastAnswer: value.lastAnswer } : {}), ...Object.fromEntries(['understandingPassedAt','practiceOpenedAt'].filter(key => date(value[key])).map(key => [key, timestamp(value[key])])), ...(object(value.editorGuide) && ['completed','skipped'].includes(value.editorGuide.status) && date(value.editorGuide.at) ? { editorGuide: { status: value.editorGuide.status, at: timestamp(value.editorGuide.at) } } : {}) };
    }),
    lessonPractice: map(input.lessonPractice ?? {}, 1000, value => {
      if (!object(value) || value.schemaVersion !== 1) throw new Error('Invalid practice progress');
      return { schemaVersion: 1, versions: map(value.versions, 30, version => {
        if (!object(version) || !Number.isInteger(version.version) || version.version < 1 || version.version > 10000 || !id(version.currentExerciseId)) throw new Error('Invalid practice version');
        return { version: version.version, currentExerciseId: version.currentExerciseId, exercises: map(version.exercises, 200, exercise), ...(id(version.currentReinforcementOf) ? { currentReinforcementOf: version.currentReinforcementOf } : {}), ...(date(version.completedAt) ? { completedAt: timestamp(version.completedAt) } : {}) };
      }) };
    }),
  };
}
export function mergeAccountProgress(left, right) {
  const a = accountProgress(left), b = accountProgress(right);
  const completed = { ...a.completed };
  for (const [key, at] of Object.entries(b.completed)) completed[key] = completed[key] && completed[key] < at ? completed[key] : at;
  const attempts = [...new Map([...a.attempts, ...b.attempts].map(entry => [JSON.stringify(entry), entry])).values()].sort((x,y) => x.at.localeCompare(y.at));
  const lessonLearning = { ...a.lessonLearning };
  for (const [key, entry] of Object.entries(b.lessonLearning)) {
    const old = lessonLearning[key];
    if (!old || entry.contentVersion > old.contentVersion) {
      lessonLearning[key] = entry;
      continue;
    }
    if (entry.contentVersion < old.contentVersion) continue;
    // A deliberate visit back to theory retains the pass marker in this
    // content version. A theory snapshot missing it cannot supersede this
    // earned checkpoint or replace its answer with pre-pass feedback.
    const staleTheory = old.phase === 'understanding' && entry.phase === 'theory' &&
      old.understandingPassedAt !== undefined && entry.understandingPassedAt === undefined;
    lessonLearning[key] = {
      ...old, ...entry,
      ...(staleTheory ? { phase: old.phase, currentStepId: old.currentStepId, lastAnswer: old.lastAnswer } : {}),
      completedStepIds: [...new Set([...old.completedStepIds, ...entry.completedStepIds])],
      understandingPassedAt: old.understandingPassedAt ?? entry.understandingPassedAt,
      practiceOpenedAt: old.practiceOpenedAt ?? entry.practiceOpenedAt,
    };
  }
  const lessonPractice = { ...a.lessonPractice };
  const combineHelp = (x,y) => ({ ...x, ...y, hintLevel: Math.max(x.hintLevel, y.hintLevel) });
  for (const [key, entry] of Object.entries(b.lessonPractice)) {
    const versions = { ...lessonPractice[key]?.versions };
    for (const [versionId, version] of Object.entries(entry.versions)) {
      const old = versions[versionId];
      const exercises = { ...old?.exercises };
      for (const [exerciseId, item] of Object.entries(version.exercises)) {
        const previous = exercises[exerciseId];
        exercises[exerciseId] = previous ? { ...previous, ...item, passedAt: previous.passedAt ?? item.passedAt, help: combineHelp(previous.help,item.help), ...(previous.reinforcement || item.reinforcement ? { reinforcement: !previous.reinforcement ? item.reinforcement : !item.reinforcement ? previous.reinforcement : { ...previous.reinforcement, ...item.reinforcement, passedAt: previous.reinforcement.passedAt ?? item.reinforcement.passedAt, help: combineHelp(previous.reinforcement.help,item.reinforcement.help) } } : {}) } : item;
      }
      versions[versionId] = { ...old, ...version, exercises, completedAt: old?.completedAt ?? version.completedAt };
    }
    lessonPractice[key] = { schemaVersion: 1, versions };
  }
  return accountProgress({ version: 1, completed, attempts, lessonLearning, lessonPractice });
}
export function mergeAccountProgressWithLocal(profile,remote){
  const local=accountProgress(profile);
  const merged=mergeAccountProgress(local,remote);
  const identity=entry=>JSON.stringify([entry.lessonId,timestamp(entry.at) ?? entry.at,entry.exerciseId,entry.variantId,entry.practiceVersion,entry.reinforcementOf]);
  const attempts=new Map(profile.attempts.map(entry=>[identity(entry),entry]));
  for(const entry of merged.attempts)if(!attempts.has(identity(entry)))attempts.set(identity(entry),entry);
  return {...profile,completed:merged.completed,attempts:[...attempts.values()].sort((a,b)=>a.at.localeCompare(b.at)),lessonLearning:merged.lessonLearning,lessonPractice:merged.lessonPractice};
}

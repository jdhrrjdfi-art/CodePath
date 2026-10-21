const actions = ['learn','practice','review','diagnose'];
const difficulties = ['intro','basic','transfer'];
const styles = ['step-by-step','examples','concise'];
const text = (value, limit) => typeof value === 'string' && value.trim().length > 0 && value.length <= limit;
const only = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).every(key => keys.includes(key)) && keys.every(key => Object.hasOwn(value, key));

export function programSchema(languageSkills) {
  const ids = languageSkills.map(skill => skill.id);
  return {
    type: 'object', additionalProperties: false,
    properties: {
      summary: { type: 'string' },
      explanationStyle: { type: 'string', enum: styles },
      targetSkillId: { anyOf: [{ type: 'string', enum: ids }, { type: 'null' }] },
      steps: { type: 'array', items: { type: 'object', additionalProperties: false,
        properties: { skillId: { type: 'string', enum: languageSkills.filter(skill => skill.availability === 'verified').map(skill => skill.id) },
          action: { type: 'string', enum: actions.filter(action => action !== 'diagnose') }, practiceCount: { type: 'integer' }, difficulty: { type: 'string', enum: difficulties },
          reason: { type: 'string' }, evidenceIds: { type: 'array', items: { type: 'string' } } },
        required: ['skillId','action','practiceCount','difficulty','reason','evidenceIds'] } },
    }, required: ['summary','explanationStyle','targetSkillId','steps'],
  };
}

export function validatedProgramFacts(input, languageSkills) {
  if (!Array.isArray(input) || input.length > languageSkills.length || input.length > 30) throw new Error('Invalid program facts');
  const seen = new Set();
  return input.map(fact => {
    if (!only(fact, ['skillId','independent','assisted','transfer','difficulties','theory','historical','evidenceIds']) ||
      !languageSkills.some(skill => skill.id === fact.skillId) || seen.has(fact.skillId) ||
      !['independent','assisted','transfer','difficulties'].every(key => Number.isInteger(fact[key]) && fact[key] >= 0 && fact[key] <= 1000) ||
      typeof fact.theory !== 'boolean' || typeof fact.historical !== 'boolean' || !Array.isArray(fact.evidenceIds) || fact.evidenceIds.length > 30 ||
      fact.evidenceIds.some(id => typeof id !== 'string' || !/^attempt:\d+$|^completed:[a-z0-9-]+$/.test(id))) throw new Error('Invalid program fact');
    seen.add(fact.skillId);
    return { ...fact, evidenceIds: [...new Set(fact.evidenceIds)] };
  });
}

export function validatedPreparedLessonIds(input = [], languageSkills) {
  if (!Array.isArray(input) || input.length > 30 || new Set(input).size !== input.length || input.some(id => typeof id !== 'string' || !languageSkills.some(skill => skill.availability === 'verified' && skill.lessonId === id))) throw new Error('Invalid preparation references');
  return [...input];
}
export function validateProgramProposal(value, languageSkills, completedLessonIds = [], facts = [], startingPoint = 'evidence', preparedLessonIds = []) {
  if (!only(value, ['summary','explanationStyle','targetSkillId','steps']) || !text(value.summary, 1200) || !styles.includes(value.explanationStyle) ||
    (value.targetSkillId !== null && !languageSkills.some(skill => skill.id === value.targetSkillId)) ||
    !Array.isArray(value.steps) || !value.steps.length || value.steps.length > 9) throw new Error('Invalid learning program');
  const checkedFacts = validatedProgramFacts(facts, languageSkills);
  const known = new Set(checkedFacts.filter(fact => fact.independent >= 3 && fact.transfer >= 1).map(fact => fact.skillId));
  const historical = new Set(languageSkills.filter(skill => completedLessonIds.includes(skill.lessonId)).map(skill => skill.id));
  const evidenceIds = new Set([...completedLessonIds.map(id => 'completed:' + id), ...checkedFacts.flatMap(fact => fact.evidenceIds)]);
  const preparation = validatedPreparedLessonIds(preparedLessonIds, languageSkills);
  const prepared = new Set(languageSkills.filter(skill => preparation.includes(skill.lessonId)).map(skill => skill.id));
  const covered = new Set([...known, ...historical, ...prepared]);
  const available = languageSkills.filter(skill => skill.availability === 'verified' && skill.lessonId);
  for (const step of value.steps) {
    const skill = available.find(skill => skill.id === step?.skillId);
    if (!only(step, ['skillId','action','practiceCount','difficulty','reason','evidenceIds']) || !skill || !actions.includes(step.action) ||
      !difficulties.includes(step.difficulty) || !Number.isInteger(step.practiceCount) || step.practiceCount < 1 || step.practiceCount > 6 ||
      !text(step.reason, 500) || !Array.isArray(step.evidenceIds) || step.evidenceIds.length > 10 || step.evidenceIds.some(id => !evidenceIds.has(id)) ||
      skill.prerequisites.some(dependency => !covered.has(dependency.skillId))) throw new Error('Unverified or unavailable program step');
    if (step.action === 'diagnose') throw new Error('Practical diagnosis is not registered yet');
    if (step.difficulty === 'transfer' && !known.has(skill.id)) throw new Error('Transfer requires confirmed independent evidence');
    covered.add(skill.id);
  }
  if (startingPoint === 'zero') {
    const first = available.find(skill => skill.prerequisites.length === 0);
    if (!first || value.steps[0].skillId !== first.id || value.steps[0].action !== 'learn') throw new Error('Start from zero must include the introduction');
  }
  return { summary: value.summary, explanationStyle: value.explanationStyle, targetSkillId: value.targetSkillId,
    steps: value.steps.map(step => ({ ...step, evidenceIds: [...step.evidenceIds] })) };
}

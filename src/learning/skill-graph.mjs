export function validateGraph(skills, lessonIds, languageIds) {
  const byId = new Map(skills.map(skill => [skill.id, skill]));
  if (byId.size !== skills.length) throw new Error('Duplicate skill ID');
  const visiting = new Set();
  const visited = new Set();
  function visit(skill) {
    if (!skill.id || typeof skill.languageId !== 'string' || !Array.isArray(skill.prerequisites) || !['verified','preparing'].includes(skill.availability)) throw new Error('Invalid skill shape');
    if (visiting.has(skill.id)) throw new Error('Cyclic skill prerequisites');
    if (visited.has(skill.id)) return;
    visiting.add(skill.id);
    if ((languageIds && !languageIds.includes(skill.languageId)) || (skill.lessonId && lessonIds && !lessonIds.includes(skill.lessonId))) throw new Error('Unknown language or lesson');
    if (skill.availability === 'verified' && !skill.lessonId) throw new Error('Missing verified lesson');
    for (const dependency of skill.prerequisites) {
      const parent = byId.get(dependency.skillId);
      if (!parent || parent.languageId !== skill.languageId) throw new Error('Invalid prerequisite reference');
      visit(parent);
    }
    visiting.delete(skill.id);
    visited.add(skill.id);
  }
  skills.forEach(visit);
  return true;
}
export function availableRecommendations(skills, languageId, completedLessonIds) {
  return skills.filter(skill => skill.languageId === languageId && skill.availability === 'verified' && skill.lessonId &&
    skill.prerequisites.every(dependency => completedLessonIds.includes(skills.find(parent => parent.id === dependency.skillId)?.lessonId)));
}

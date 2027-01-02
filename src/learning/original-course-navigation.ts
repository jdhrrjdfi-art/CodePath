// Carry the explicit original-language choice inside the same generated
// course, without changing the UI language or a different course's defaults.
export function originalCourseSuffix(programId: string, hash = typeof window === 'undefined' ? '' : window.location.hash): string {
  const [route, query = ''] = hash.split('?', 2);
  const [, section, currentProgramId] = route.split('/');
  return section === 'studio' && currentProgramId === programId && new URLSearchParams(query).get('original') === '1'
    ? '?original=1' : '';
}

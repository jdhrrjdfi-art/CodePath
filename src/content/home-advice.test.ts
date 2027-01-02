import { describe, expect, it } from 'vitest';
import { uniqueAdviceCandidates } from './home-advice.mjs';

describe('home recommendation deduplication', () => {
  it('shows one recommendation per course while retaining distinct courses', () => {
    const result = uniqueAdviceCandidates([
      { id: 'lesson:a', candidate: { courseId: 'python-basics' } },
      { id: 'course:python', candidate: { courseId: 'python-basics' } },
      { id: 'course:javascript', candidate: { courseId: 'javascript-basics' } },
    ]);
    expect(result.map(item => item.id)).toEqual(['lesson:a', 'course:javascript']);
  });

  it('shows at most one settings recommendation and keeps unrelated routes', () => {
    const result = uniqueAdviceCandidates([
      { id: 'feature:accent', candidate: { href: '#/settings' } },
      { id: 'feature:background', candidate: { href: '#/settings' } },
      { id: 'feature:playground', candidate: { href: '#/playground' } },
    ]);
    expect(result.map(item => item.id)).toEqual(['feature:accent', 'feature:playground']);
  });
});

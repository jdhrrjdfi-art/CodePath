import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { LessonProgressRing } from './LessonProgressRing';

describe('lesson generation progress', () => {
  it('does not claim a percentage while the server reports only a phase', () => {
    const html=renderToStaticMarkup(createElement(LessonProgressRing));
    expect(html).toContain('role="progressbar"');
    expect(html).not.toContain('aria-valuenow');
    expect(html).not.toContain('26%');
  });
  it('reports a numeric percentage only when supplied', () => {
    const html=renderToStaticMarkup(createElement(LessonProgressRing,{progress:78}));
    expect(html).toContain('aria-valuenow="78"');
    expect(html).toContain('78%');
  });
});

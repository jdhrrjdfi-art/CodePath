import { expect, it } from 'vitest';
import { pageFromRoute, pageHref } from './navigation';

it('maps every main navigation destination to its own page without consulting interests, accounts or active course', () => {
  for (const page of ['home', 'learn', 'playground', 'progress', 'settings'] as const) {
    expect(pageFromRoute(pageHref(page).slice(2))).toBe(page);
  }
  expect(pageHref('progress')).toBe('#/progress');
  expect(pageFromRoute('knowledge')).toBe('progress');
  for (const route of ['skills', 'program', 'studio']) expect(pageFromRoute(route)).toBe('learn');
});

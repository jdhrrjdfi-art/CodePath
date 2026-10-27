import type { LearningLesson } from '../domain/learning';
import type { Page } from '../domain/types';

export const pageHref = (page: Page) => page === 'home' ? '#/' : '#/' + page;
export function pageFromRoute(route: string): Page {
  if (['learn', 'skills', 'program', 'studio', 'screens'].includes(route)) return 'learn';
  if (['progress', 'knowledge'].includes(route)) return 'progress';
  if (route === 'playground' || route === 'settings') return route;
  return 'home';
}

export function openLesson(lesson: Pick<LearningLesson, 'id'>) {
  window.location.hash = '/learn/' + lesson.id;
}

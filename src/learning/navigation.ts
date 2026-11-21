import type { LearningLesson } from '../domain/learning';
import type { Page } from '../domain/types';
import type {DynamicProgram} from '../domain/dynamic';
import {dynamicReady} from './dynamic';

export function nextPersonalNodeId(program:DynamicProgram){
  const nodes=program.accepted?.curriculum.nodes??[];
  const current=nodes.find(node=>node.id===program.guide?.currentNodeId)?.id;
  const complete=(id:string)=>Boolean(program.progress[id]?.activities?program.progress[id]?.activities?.completedAt:program.progress[id]?.quizPassedAt);
  if(current&&(program.guide?.enabled||!complete(current)))return current;
  return nodes.find(node=>dynamicReady(program,node.id)&&!complete(node.id))?.id??current??nodes[0]?.id;
}

export const pageHref = (page: Page) => page === 'home' ? '#/' : '#/' + page;
export function pageFromRoute(route: string): Page {
  if (['learn', 'skills', 'program', 'studio', 'screens', 'prepared'].includes(route)) return 'learn';
  if (['progress', 'knowledge'].includes(route)) return 'progress';
  if (route === 'playground' || route === 'settings') return route;
  return 'home';
}

export function openLesson(lesson: Pick<LearningLesson, 'id'>) {
  window.location.hash = '/learn/' + lesson.id;
}

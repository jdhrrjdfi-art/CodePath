import { expect, it } from 'vitest';
import { pageFromRoute, pageHref,nextPersonalNodeId } from './navigation';
import type {DynamicProgram} from '../domain/dynamic';

it('maps every main navigation destination to its own page without consulting interests, accounts or active course', () => {
  for (const page of ['home', 'learn', 'playground', 'progress', 'settings'] as const) {
    expect(pageFromRoute(pageHref(page).slice(2))).toBe(page);
  }
  expect(pageHref('progress')).toBe('#/progress');
  expect(pageFromRoute('knowledge')).toBe('progress');
  for (const route of ['skills', 'program', 'studio']) expect(pageFromRoute(route)).toBe('learn');
});
function guidedFixture(enabled:boolean,completed:boolean){
  // Minimal synthetic saved-state view; navigation does not create completion.
  return {accepted:{curriculum:{nodes:[{id:'first',prerequisites:[]},{id:'second',prerequisites:['first']}]}},guide:{enabled,currentNodeId:'first'},progress:{first:{hintLevel:0,attempts:[],activities:{currentId:'write',entries:{},...(completed?{completedAt:'2026-10-29T00:00:00Z'}:{})}}}} as unknown as DynamicProgram;
}
it('continues at the next ready unfinished topic when automatic preparation was disabled after completion',()=>{
  const program=guidedFixture(false,true);
  expect(nextPersonalNodeId(program)).toBe('second');expect(program.guide!.enabled).toBe(false);
});
it('keeps the current unfinished topic in manual mode and the current guidance step in automatic mode',()=>{
  expect(nextPersonalNodeId(guidedFixture(false,false))).toBe('first');
  expect(nextPersonalNodeId(guidedFixture(true,true))).toBe('first');
});

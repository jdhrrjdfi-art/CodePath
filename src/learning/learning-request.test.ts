import { expect, test } from 'vitest';
import { executionLanguages } from '../content/execution-contract.mjs';
import { learningSubject, planContext } from './learning-request';
import type { Profile } from '../domain/types';

test('each catalogue alias produces the intended subject even with a stale title', () => {
  for (const {id, title} of executionLanguages) {
    expect(learningSubject({kind:'language', key:'language:'+id, title:'Old course'}))
      .toEqual({kind:'language', key:id, title});
  }
});

test('recent attempts on the chosen course determine support regardless of storage order', () => {
  const profile={settings:{}, attempts:[5,4,3,2,1,0].map(i=>({
    at:new Date(1000*i).toISOString(), courseId:'python-basics', lessonId:String(i), passed:i<4
  }))} as unknown as Profile;
  const context=planContext(profile,{kind:'language',key:'python',title:'Python'});
  expect(context.style).toBe('step-by-step');
  expect(JSON.parse(context.revisionNote).recentResults.at(-1).lesson).toBe('5');
  expect(planContext(profile,{kind:'language',key:'rust',title:'Rust'}).style).toBe('examples');
});

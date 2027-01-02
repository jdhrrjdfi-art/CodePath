import {describe,expect,it,vi} from 'vitest';
import {preflightMaterial} from './dynamic-runtime';
import type {DynamicMaterial} from '../domain/dynamic';

describe('Python examples in model-reviewed lessons',()=>{
 const lesson={sections:[{example:'bad python'}],practice:{kind:'model-review-v1'}} as unknown as DynamicMaterial;
 it('rejects a broken Python example before saving the lesson',async()=>{
  const run=vi.fn(async()=>({status:'error' as const,stdout:'',stderr:'',error:'SyntaxError',durationMs:1}));
  await expect(preflightMaterial(lesson,true,{signal:new AbortController().signal,createSession:()=>({run,dispose:()=>{}})})).rejects.toThrow('Python-пример модели не выполнился');
  expect(run).toHaveBeenCalledOnce();
 });
 it('allows a valid Python example',async()=>{
  const run=vi.fn(async()=>({status:'success' as const,stdout:'ok',stderr:'',durationMs:1}));
  await expect(preflightMaterial(lesson,true,{signal:new AbortController().signal,createSession:()=>({run,dispose:()=>{}})})).resolves.toBeUndefined();
  expect(run).toHaveBeenCalledOnce();
 });
});

import { expect, it, vi } from 'vitest';
import { activityMaterial, learningRequest } from '../../tests/dynamic-fixtures.mjs';
import { validateModelMaterial } from '../content/dynamic-contract.mjs';
import { validateRuntimeVerification, validRuntimeCheck } from '../content/runtime-practice.mjs';
import { preflightServerMaterial, checkServerPractice,serverMaterialValidation } from './server-practice';
import type { DynamicMaterial, RuntimeVerification } from '../domain/dynamic';
const verification:RuntimeVerification={language:'python',checks:['write','repair'].map(activityId=>({activityId,reference:'print(2)',incorrect:'print(3)',tests:[{stdin:'',stdout:'2\n'}]}))};
const content={sections:[],practice:{kind:'model-review-v1',language:'Python',verification},activitySet:{version:1,items:[{id:'write',kind:'write-code',starter:null},{id:'repair',kind:'repair-code',starter:'print(3)'}]}} as unknown as DynamicMaterial;
const execute=async(input:{files:Record<string,string>})=>({status:'success' as const,stdout:input.files['main.py']==='print(2)'?'2\n':'3\n',stderr:'',exitCode:0});
it('executes a lesson example with its declared input rather than an empty stream',async()=>{
 const lesson={...content,sections:[{id:'read',title:'Input',body:'Read a value',example:'READ_INPUT',explanation:'Prints the supplied line',stdin:'5\n'}]};
 const run=vi.fn(async input=>input.files['main.py']==='READ_INPUT'?{status:input.stdin==='5\n'?'success' as const:'error' as const,stdout:'5\n',stderr:'',exitCode:0}:execute(input));
 expect((await preflightServerMaterial(lesson,new AbortController().signal,run))?.referencePassed).toBe(true);
 expect(run.mock.calls.find(([input])=>input.files['main.py']==='READ_INPUT')?.[0].stdin).toBe('5\n');
});
it('accepts only a server execution confirmation bound to the exact returned content and language',async()=>{
 const hash=async(value:unknown)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value))))).map(byte=>byte.toString(16).padStart(2,'0')).join('');
 const proof={version:1,language:'python',at:new Date().toISOString(),contentSha256:await hash(content)};
 expect((await serverMaterialValidation(content,content,proof))?.referencePassed).toBe(true);
 expect(await serverMaterialValidation({...content,title:'changed'},content,proof)).toBeUndefined();
 expect(await serverMaterialValidation(content,content,{...proof,language:'rust'})).toBeUndefined();
 expect(await serverMaterialValidation(content,content,{...proof,extra:true})).toBeUndefined();
 expect(await serverMaterialValidation(content,content,undefined)).toBeUndefined();
});
it('checks identical source/input only once per publication and never caches across publications',async()=>{
 const run=vi.fn(execute),signal=new AbortController().signal;
 await preflightServerMaterial(content,signal,run);expect(run).toHaveBeenCalledTimes(2);
 await preflightServerMaterial(content,signal,run);expect(run).toHaveBeenCalledTimes(4);
 await expect(preflightServerMaterial(content,AbortSignal.abort(),run)).rejects.toThrow();expect(run).toHaveBeenCalledTimes(4);
});
it('requires every code exercise to have its own test contract',()=>{
 expect(validateRuntimeVerification(verification,content.activitySet,'python')).toEqual(verification);
 expect(()=>validateRuntimeVerification({...verification,checks:verification.checks.slice(0,1)},content.activitySet,'python')).toThrow();
 expect(()=>validateRuntimeVerification(verification,content.activitySet,'rust')).toThrow();
});
it('checks actual results and refuses to publish vacuous tests or already solved repair starters',async()=>{
 const signal=new AbortController().signal;
 const positive=await checkServerPractice(verification,'write','print(2)',signal,execute);
 expect(positive.passed).toBe(true);expect(validRuntimeCheck(positive,verification)).toBe(true);
 expect(validRuntimeCheck({...positive,assessment:'model'},verification)).toBe(false);
 expect((await checkServerPractice(verification,'write','print(3)',signal,execute)).passed).toBe(false);
 expect((await preflightServerMaterial(content,signal,execute))?.negativeRejected).toBe(true);
 await expect(preflightServerMaterial(content,signal,async()=>({status:'success',stdout:'2\n',stderr:'',exitCode:0}))).rejects.toThrow('неправильный');
 const solved=structuredClone(content);solved.activitySet!.items[1].starter='print(2)';
 await expect(preflightServerMaterial(solved,signal,execute)).rejects.toThrow('уже правильный');
});
it('keeps old generated contracts readable but forbids template-generated exercises in new v2 language lessons',()=>{
 const old=activityMaterial();
 expect(()=>validateModelMaterial(old,learningRequest,'activities-v1')).not.toThrow();
 expect(()=>validateModelMaterial(old,learningRequest,'activities-v2')).toThrow('оригинальный');
 const modern:any=structuredClone(old);modern.practice={kind:'model-review-v1',language:'Python',activitySet:modern.activitySet};delete modern.activitySet;delete modern.question;
 expect(validateModelMaterial(modern,learningRequest,'activities-v2').practice.kind).toBe('model-review-v1');
});

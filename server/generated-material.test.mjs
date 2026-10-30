import { expect, it } from 'vitest';
import { activityMaterial, learningRequest } from '../tests/dynamic-fixtures.mjs';
import { correctedMaterial,checkedMaterial } from './generated-material.mjs';
import {validateModelMaterial} from '../src/content/dynamic-contract.mjs';
const context={intent:'curriculum-material',lessonFormat:'activities-v2',learningRequest};
function lesson(){const value=activityMaterial();value.activitySet.items=value.activitySet.items.filter(item=>item.kind!=='remove-line');value.practice={kind:'model-review-v1',language:'Python',activitySet:value.activitySet};delete value.activitySet;delete value.question;return {lesson:value};}
it('rejects a newly generated independent-code answer in its prompt and repairs only that text without changing saved-format compatibility',async()=>{
 const value=lesson(),code=value.lesson.practice.activitySet.items.filter(item=>['write-code','repair-code'].includes(item.kind));
 const checks=code.map(item=>({activityId:item.id,reference:'print(6)',incorrect:'print(7)',tests:[{stdin:'',stdout:'6\n'}]}));
 value.lesson.practice.verification={language:'python',checks};
 const write=code.find(item=>item.kind==='write-code');write.prompt='Решение: print ( 6 )';
 expect(()=>validateModelMaterial(value,learningRequest,'activities-v2')).not.toThrow();
 expect(()=>checkedMaterial(value,{...context,runtimeLanguage:'python'})).toThrow('complete reference');
 let calls=0;const repaired=await correctedMaterial(value,{...context,runtimeLanguage:'python'},{respond:async request=>{
  calls++;expect(request.promptRepair.activity.id).toBe(write.id);expect(request).not.toHaveProperty('activityDraft');return {prompt:'Выведи число 6'};
 }},AbortSignal.timeout(1000));
 expect(calls).toBe(1);expect(repaired.practice.verification.checks).toEqual(checks);
 expect(repaired.activitySet.items.find(item=>item.id===write.id).prompt).toBe('Выведи число 6\n\nОжидаемый вывод:\n6\n');expect(write.prompt).toBe('Решение: print ( 6 )');
});
it('uses one bounded model correction pass and validates the complete replacement',async()=>{
 const valid=lesson(),invalid=structuredClone(valid);invalid.lesson.practice.activitySet.items[0].options=['same','same'];
 let calls=0;
 const result=await correctedMaterial(invalid,context,{respond:async(retry)=>{calls++;const activity=structuredClone(valid.lesson.practice.activitySet.items[0]);expect(retry.activityDraft.kind).toBe(activity.kind);expect(retry.activityDraft.reason).toContain('duplicate options');expect(retry.activityDraft.previous.options).toEqual(['same','same']);activity.id=retry.activityDraft.id;return {activity,verification:null};}},new AbortController().signal);
 expect(calls).toBe(1);expect(result.practice.kind).toBe('model-review-v1');
 expect(result.activitySet.items.slice(1)).toEqual(valid.lesson.practice.activitySet.items.slice(1));
 await expect(correctedMaterial(invalid,context,{respond:async()=>{calls++;return invalid;}},new AbortController().signal)).rejects.toThrow('Incorrect exercise correction');
 expect(calls).toBe(2);
});
it('does not retry a valid lesson, an old format or a cancelled request',async()=>{
 const provider={respond:async()=>{throw new Error('unexpected retry');}};
 expect((await correctedMaterial(lesson(),context,provider,new AbortController().signal)).activitySet.items.length).toBeGreaterThanOrEqual(5);
 await expect(correctedMaterial({}, {...context,lessonFormat:'activities-v1'},provider,new AbortController().signal)).rejects.not.toThrow('unexpected retry');
 await expect(correctedMaterial({},context,provider,AbortSignal.abort())).rejects.not.toThrow('unexpected retry');
});

it('repairs only the invalid runtime reference and retains other code tests',async()=>{
 const valid=lesson();const code=valid.lesson.practice.activitySet.items.filter(item=>['write-code','repair-code'].includes(item.kind));
 const checks=code.map(item=>({activityId:item.id,reference:'print(6)',incorrect:'print(7)',tests:[{stdin:'',stdout:'6\n'}]}));
 valid.lesson.practice.verification={language:'python',checks};
 const invalid=structuredClone(valid);invalid.lesson.practice.verification.checks[0].incorrect='print(6)';let calls=0;
 const result=await correctedMaterial(invalid,{...context,runtimeLanguage:'python'},{respond:async retry=>{
  calls++;expect(retry.activityDraft.id).toBe(code[0].id);expect(retry.activityDraft.reason).toBe('Invalid runtime test cases');
  return {activity:structuredClone(code[0]),verification:structuredClone(checks[0])};
 }},new AbortController().signal);
 expect(calls).toBe(1);expect(result.practice.verification.checks).toEqual(checks);
});

it('rejects an invalid correction without another automatic model request',async()=>{
 const invalid=lesson();invalid.lesson.practice.activitySet.items[0].options=['same','same'];let calls=0;
 await expect(correctedMaterial(invalid,context,{respond:async retry=>{calls++;return {activity:retry.activityDraft.previous,verification:null};}},new AbortController().signal)).rejects.toThrow('duplicate options');
 expect(calls).toBe(1);
});

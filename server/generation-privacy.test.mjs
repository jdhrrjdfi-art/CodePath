import {expect,it,vi} from 'vitest';
import {hasWriteSolution,assertWriteSolutionHidden,promptRepairRequest,repairWritePrompt} from './generation-privacy.mjs';
import {providerContext,providerSpecification} from './provider-contract.mjs';
import {generationTokens} from '../src/content/dynamic-contract.mjs';
const activity={id:'write',kind:'write-code',title:'Вывод',prompt:'Напиши программу:\nprint("Page one")\nprint("Page two")',explanation:'Две строки вывода',starter:null,options:[],answers:[]};
const verification={activityId:'write',reference:'print("Page one")\nprint("Page two")',incorrect:'print(2)',tests:[{stdin:'',stdout:'Page one\nPage two\n'}]};
const context={intent:'curriculum-material',lessonFormat:'activities-v2',runtimeLanguage:'python',learningRequest:{subject:{title:'Python'},locale:'ru'}};
it('detects a complete independent-code solution with different layout while preserving meaningful literal whitespace',()=>{
 expect(hasWriteSolution(activity,verification)).toBe(true);
 expect(hasWriteSolution({...activity,prompt:'Напиши: print ( "Page one" )\n  print ( "Page two" )'},verification)).toBe(true);
 expect(hasWriteSolution({...activity,prompt:'Выведи две строки Page one и Page two'},verification)).toBe(false);
 expect(hasWriteSolution({...activity,prompt:'Неверный пример: print("ab")'},{...verification,reference:'print("a b")'})).toBe(false);
 expect(hasWriteSolution({...activity,kind:'repair-code'},verification)).toBe(false);
 expect(()=>assertWriteSolutionHidden(activity,verification)).toThrow('complete reference');
});
it('repairs only the prompt once and retains every program, answer and test unchanged',async()=>{
 const before=structuredClone({activity,verification});
 const provider={respond:vi.fn(async()=>({prompt:'Выведи Page one и Page two на отдельных строках'}))};
 const fixed=await repairWritePrompt(activity,verification,context,provider,AbortSignal.timeout(1000));
 expect(provider.respond).toHaveBeenCalledTimes(1);expect(fixed).toEqual({...activity,prompt:'Выведи Page one и Page two на отдельных строках\n\nОжидаемый вывод:\nPage one\nPage two\n'});
 expect({activity,verification}).toEqual(before);
 const input={...context,promptRepair:{activity,verification},studentCode:'private attempt',history:['private discussion']};
 expect(providerContext(input)).toEqual({locale:'ru',language:'Python',title:activity.title,explanation:activity.explanation,requiredOutput:'Page one\nPage two\n'});
 expect(JSON.stringify(providerContext(input))).not.toContain('solution omitted');
 expect(JSON.stringify(providerContext(input))).not.toContain('print(');
 expect(providerContext(input)).not.toHaveProperty('verification');
 expect(providerSpecification(input).schema.required).toEqual(['prompt']);expect(generationTokens(input)).toBe(350);
});
it('rejects a repeated solution, malformed correction, cancellation or unexpected caller without another inference',async()=>{
 for(const response of [{prompt:activity.prompt},{prompt:'[solution omitted]'},{prompt:'Valid',extra:true},{prompt:''}]){
  const provider={respond:vi.fn(async()=>response)};
  await expect(repairWritePrompt(activity,verification,context,provider,AbortSignal.timeout(1000))).rejects.toThrow();expect(provider.respond).toHaveBeenCalledTimes(1);
 }
 const provider={respond:vi.fn()};await expect(repairWritePrompt(activity,verification,context,provider,AbortSignal.abort())).rejects.toThrow();expect(provider.respond).not.toHaveBeenCalled();
 expect(()=>promptRepairRequest({...context,lessonFormat:'activities-v1',promptRepair:{activity,verification}})).toThrow('Unexpected');
 expect(()=>promptRepairRequest({...context,promptRepair:{activity:{...activity,kind:'repair-code'},verification}})).toThrow('Unexpected');
});
it('does not send input-dependent hidden examples or the leaked source to a prompt rewrite',()=>{
 const check={...verification,tests:[{stdin:'private-case',stdout:'private-result\n'}]};
 const data=providerContext({...context,promptRepair:{activity,verification:check}});
 expect(data.description).toBe('Напиши программу:');expect(data).not.toHaveProperty('requiredOutput');
 expect(JSON.stringify(data)).not.toContain('private-case');expect(JSON.stringify(data)).not.toContain('private-result');expect(JSON.stringify(data)).not.toContain('print(');
});
it('states the unchanged exact output explicitly in English even if the model only gives an example',async()=>{
 const fixed=await repairWritePrompt(activity,verification,{...context,learningRequest:{...context.learningRequest,locale:'en'}},{respond:async()=>({prompt:'Print both lines. Example: Page one, Page two'})},AbortSignal.timeout(1000));
 expect(fixed.prompt).toContain('Expected output:\nPage one\nPage two\n');expect(fixed.prompt).not.toContain('Ожидаемый');
});
it('discards a prompt response when the attempt context is canceled during inference',async()=>{
 const controller=new AbortController();
 await expect(repairWritePrompt(activity,verification,context,{respond:async()=>{controller.abort(new Error('Attempt changed'));return {prompt:'Print the required lines'};}},controller.signal)).rejects.toThrow('Attempt changed');
});

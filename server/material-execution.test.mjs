import {expect,it,vi} from 'vitest';
import {randomUUID,createHash} from 'node:crypto';
import {activityMaterial,learningRequest} from '../tests/dynamic-fixtures.mjs';
import {checkedMaterial} from './generated-material.mjs';
import {inspectMaterialExecution,verifyGeneratedMaterial,materialExecutor,explainCheckedError,repairGeneratedSection} from './material-execution.mjs';
import {GenerationJobs} from './generation-jobs.mjs';
const context={intent:'curriculum-material',lessonFormat:'activities-v2',runtimeLanguage:'python',learningRequest};
const signal=new AbortController().signal;
function envelope(){const lesson=activityMaterial();lesson.activitySet.items=lesson.activitySet.items.filter(item=>item.kind!=='remove-line');const checks=lesson.activitySet.items.filter(item=>['write-code','repair-code'].includes(item.kind)).map(item=>({activityId:item.id,reference:'print(2)',incorrect:'print(3)',tests:[{stdin:'',stdout:'2\n'}]}));lesson.activitySet.items.filter(item=>item.kind==='repair-code').forEach(item=>item.starter='print(3)');
 Object.assign(lesson.activitySet.items.find(item=>item.kind==='find-error'),{options:['print(1)','BROKEN','print(3)'],answers:[1],prompt:'Какой фрагмент завершится ошибкой интерпретатора?'});
 lesson.practice={kind:'model-review-v1',language:'Python',activitySet:lesson.activitySet,verification:{language:'python',checks}};delete lesson.activitySet;delete lesson.question;return {lesson};}
const execute=async input=>input.files['main.py']==='BROKEN'?{status:'error',stdout:'',stderr:'SyntaxError',exitCode:1}:({status:'success',stdout:['print(2)',"print('2')"].includes(input.files['main.py'])?'2\n':'3\n',stderr:'',exitCode:0});
const explanationAnswer=()=>{const {title,explanation}=envelope().lesson.practice.activitySet.items.find(item=>item.kind==='find-error');return {title,explanation};};
it('preserves declared example input through validation, actual execution and a source repair',async()=>{
 const output=envelope();Object.assign(output.lesson.sections[0],{example:'READ_INPUT',stdin:'5\n'});
 const content=checkedMaterial(output,context),calls=[];
 await inspectMaterialExecution(content,async input=>{calls.push(input);return input.files['main.py']==='READ_INPUT'?{status:input.stdin==='5\n'?'success':'error',stdout:'5\n',stderr:'',exitCode:0}:execute(input);},signal);
 expect(calls.find(input=>input.files['main.py']==='READ_INPUT').stdin).toBe('5\n');
 const fixed=await repairGeneratedSection(content.sections[0],'SyntaxError',context,{respond:async()=>({title:'Read input',body:'Read and print the supplied value',codeLines:['print(input())'],explanation:'Prints the supplied line'})},signal);
 expect(fixed.stdin).toBe('5\n');expect(content.sections[0].stdin).toBe('5\n');
 for(const stdin of [null,5,'x'.repeat(2001),'\0']){const bad=structuredClone(output);bad.lesson.sections[0].stdin=stdin;expect(()=>checkedMaterial(bad,context)).toThrow();}
 const withoutCode=structuredClone(output);withoutCode.lesson.sections[0].example=null;expect(()=>checkedMaterial(withoutCode,context)).toThrow();
});
it.each([[],['print(1)\nprint(2)'],Array(17).fill('print(1)'),[''],[42]])('rejects malformed physical source lines from a correction without applying them (%s)',async codeLines=>{
 const section={id:'example',title:'Title',body:'Body',example:'print(1',explanation:'Explain'},before=structuredClone(section);
 await expect(repairGeneratedSection(section,'SyntaxError',context,{respond:async()=>({title:'Title',body:'Body',codeLines,explanation:'Explain'})},signal)).rejects.toThrow('Invalid generated section correction');expect(section).toEqual(before);
});
it('repairs one generated theory example from compiler evidence and keeps other content and tests',async()=>{
 const content=checkedMaterial(envelope(),context);content.sections[0].example='BAD_EXAMPLE';const original=structuredClone(content);
 const provider={respond:vi.fn(async request=>{if(request.errorExplanation)return explanationAnswer();expect(request.sectionRepair.section).toEqual(original.sections[0]);expect(request.sectionRepair.diagnostic).toBe('SyntaxError');return {title:'Рабочий пример',body:'Выведи число',codeLines:['print(2)'],explanation:'Будет выведено 2'};})};
 const run=async input=>input.files['main.py'].startsWith('BAD_')?{status:'error',stdout:'',stderr:'SyntaxError',exitCode:1}:execute(input);
 const result=await verifyGeneratedMaterial(content,context,provider,run,signal);
 expect(provider.respond).toHaveBeenCalledTimes(2);expect(result.sections[0]).toMatchObject({id:original.sections[0].id,example:'print(2)',title:'Рабочий пример'});expect(result.sections[1]).toEqual(original.sections[1]);expect(result.practice.verification).toEqual(original.practice.verification);expect(content).toEqual(original);
});
it('never loops on a rejected theory repair or silently rewrites legacy lessons',async()=>{
 const content=checkedMaterial(envelope(),context);content.sections[0].example='BAD_EXAMPLE';
 const provider={respond:vi.fn(async()=>({title:'Example',body:'Body',codeLines:['BAD_AGAIN'],explanation:'Explanation'}))},run=async input=>input.files['main.py'].startsWith('BAD_')?{status:'error',stdout:'',stderr:'SyntaxError',exitCode:1}:execute(input);
 await expect(verifyGeneratedMaterial(content,context,provider,run,signal)).rejects.toThrow('example does not execute');expect(provider.respond).toHaveBeenCalledTimes(1);
 provider.respond.mockClear();await expect(verifyGeneratedMaterial(content,{...context,lessonFormat:'activities-v1'},provider,run,signal)).rejects.toThrow();expect(provider.respond).not.toHaveBeenCalled();
});
it('shares the two-repair budget between theory sections and code exercises',async()=>{
 const content=checkedMaterial(envelope(),context);content.sections.forEach(section=>section.example='BAD_EXAMPLE');content.practice.verification.checks[0].incorrect="print('2')";
 const provider={respond:vi.fn(async()=>({title:'Example',body:'Body',codeLines:['print(2)'],explanation:'Explanation'}))},run=async input=>input.files['main.py'].startsWith('BAD_')?{status:'error',stdout:'',stderr:'SyntaxError',exitCode:1}:execute(input);
 await expect(verifyGeneratedMaterial(content,context,provider,run,signal)).rejects.toThrow('PASSED ALL TESTS');expect(provider.respond).toHaveBeenCalledTimes(2);
});
it('checks every compact error-choice snippet and refuses logical output mismatches presented as execution errors',async()=>{
 const content=checkedMaterial(envelope(),context),choice=content.activitySet.items.find(item=>item.kind==='find-error');
 choice.options=['print(1)','BROKEN','print(3)'];choice.answers=[1];
 const syntaxExecute=async input=>input.files['main.py']==='BROKEN'?{status:'error',stdout:'',stderr:'SyntaxError',exitCode:1}:execute(input);
 await inspectMaterialExecution(content,syntaxExecute,signal,{errorChoices:true});
 choice.options[1]='print(4)';await expect(inspectMaterialExecution(content,syntaxExecute,signal,{errorChoices:true})).rejects.toThrow('executes successfully');
 choice.options[1]='BROKEN';choice.options[2]='BROKEN';await expect(inspectMaterialExecution(content,syntaxExecute,signal,{errorChoices:true})).rejects.toThrow('marked valid');
});
it.each([undefined,'compact-v1'])('repairs a failing %s choice without requesting or replacing unrelated runtime tests',async lessonTransport=>{
 const content=checkedMaterial(envelope(),context),choice=content.activitySet.items.find(item=>item.kind==='find-error');
 choice.options=['print(1)','print(2)','print(3)'];choice.answers=[1];
 const fixed={...choice,options:['print(1)','BROKEN','print(3)']},provider={respond:vi.fn(async request=>{
  if(request.errorExplanation){expect(request.errorExplanation).toEqual({code:'BROKEN',diagnostic:'SyntaxError'});return {title:'Исправление синтаксиса',explanation:'Проверь синтаксис отмеченного фрагмента'};}
  expect(request.activityDraft.id).toBe(choice.id);expect(request.activityDraft.reason).toContain('executes successfully');return {activity:fixed,verification:null};
 })},syntaxExecute=async input=>input.files['main.py']==='BROKEN'?{status:'error',stdout:'',stderr:'SyntaxError',exitCode:1}:execute(input);
 const result=await verifyGeneratedMaterial(content,{...context,lessonTransport},provider,syntaxExecute,signal);
 expect(provider.respond).toHaveBeenCalledTimes(2);expect(result.practice.verification).toEqual(content.practice.verification);expect(result.activitySet.items.find(item=>item.id===choice.id)).toEqual({...fixed,title:'Исправление синтаксиса',explanation:'Проверь синтаксис отмеченного фрагмента'});
});
it('leaves legacy lessons untouched and never requests an explanation without a confirmed diagnostic',async()=>{
 const content=checkedMaterial(envelope(),context),provider={respond:vi.fn()},execute=vi.fn(async()=>({status:'unavailable',stdout:'',stderr:''}));
 expect(await explainCheckedError(content,{...context,lessonFormat:'activities-v1'},provider,execute,signal)).toBe(content);expect(execute).not.toHaveBeenCalled();expect(provider.respond).not.toHaveBeenCalled();
 await expect(explainCheckedError(content,{...context,lessonTransport:'compact-v1'},provider,execute,signal)).rejects.toThrow('Missing actual');expect(provider.respond).not.toHaveBeenCalled();
});
it('grounds every ordinary error exercise separately and never reuses an earlier explanation',async()=>{
 const content=checkedMaterial(envelope(),context),first=content.activitySet.items.find(item=>item.kind==='find-error');
 const second={...first,id:'second-error',prompt:'Найди ошибку во втором примере',options:['print(1)','SECOND_ERROR','print(3)']};
 content.activitySet.items.push(second);const before=structuredClone(content),requests=[];
 const run=async input=>({status:'error',stdout:'',stderr:input.files['main.py']==='BROKEN'?'Missing parenthesis':'Undefined name',exitCode:1});
 const provider={respond:async request=>{requests.push(request.errorExplanation);return {title:'Разбор '+requests.length,explanation:request.errorExplanation.diagnostic};}};
 const result=await explainCheckedError(content,context,provider,run,signal);
 expect(requests).toEqual([{code:'BROKEN',diagnostic:'Missing parenthesis'},{code:'SECOND_ERROR',diagnostic:'Undefined name'}]);
 expect(result.activitySet.items.filter(item=>item.kind==='find-error').map(item=>item.explanation)).toEqual(['Missing parenthesis','Undefined name']);
 expect(content).toEqual(before);
});
it('requires real positive, negative and starter results rather than accepting model declarations',async()=>{
 const content=checkedMaterial(envelope(),context);await inspectMaterialExecution(content,execute,signal);
 const equivalent=structuredClone(content);equivalent.practice.verification.checks[0].incorrect='print(2)';
 await expect(inspectMaterialExecution(equivalent,execute,signal)).rejects.toMatchObject({code:'MATERIAL_RUNTIME',activityId:equivalent.practice.verification.checks[0].activityId});
 const solved=structuredClone(content);solved.activitySet.items.find(item=>item.kind==='repair-code').starter='print(2)';
 await expect(inspectMaterialExecution(solved,execute,signal)).rejects.toThrow('already passes');
 await expect(inspectMaterialExecution(content,async()=>({status:'unavailable',stdout:'',stderr:''}),signal)).rejects.toThrow('unavailable');
});
it('repairs only the failed activity using actual execution feedback, retaining verified content',async()=>{
 const original=checkedMaterial(envelope(),context),bad=structuredClone(original),first=bad.practice.verification.checks[0];first.incorrect='print(2)';
 const provider={respond:vi.fn(async request=>{
  if(request.errorExplanation)return explanationAnswer();
  expect(request.activityDraft.reason).toContain('PASSED ALL TESTS');expect(request.activityDraft.previous.verification.incorrect).toBe('print(2)');
  return {activity:original.activitySet.items.find(item=>item.id===first.activityId),verification:original.practice.verification.checks[0]};
 })};
 const result=await verifyGeneratedMaterial(bad,context,provider,execute,signal);expect(provider.respond).toHaveBeenCalledTimes(2);expect(result).toEqual(original);
});
it('never loops on the same rejected correction or invokes the model for infrastructure failures',async()=>{
 const bad=checkedMaterial(envelope(),context),first=bad.practice.verification.checks[0];first.incorrect="print('2')";
 const provider={respond:vi.fn(async()=>({activity:bad.activitySet.items.find(item=>item.id===first.activityId),verification:first}))};
 await expect(verifyGeneratedMaterial(bad,context,provider,execute,signal)).rejects.toThrow('PASSED ALL TESTS');expect(provider.respond).toHaveBeenCalledTimes(1);
 provider.respond.mockClear();await expect(verifyGeneratedMaterial(bad,context,provider,async()=>({status:'unavailable',stdout:'',stderr:''}),signal)).rejects.toThrow('unavailable');expect(provider.respond).not.toHaveBeenCalled();
});
it('scopes execution reuse to a generation and cancels an owned unfinished worker job',async()=>{
 const input={language:'python',entry:'main.py',files:{'main.py':'print(2)'},stdin:''},id=randomUUID(),receipt=randomUUID()+randomUUID();
 const worker={create:vi.fn(async owner=>{expect(owner).toBe('generation:synthetic');return {id,receipt};}),read:vi.fn(async()=>({state:'completed',result:await execute(input)})),cancel:vi.fn()};
 const run=materialExecutor(worker,'generation:synthetic');await run(input,signal);await run(input,signal);expect(worker.create).toHaveBeenCalledTimes(1);
 await materialExecutor(worker,'generation:synthetic')(input,signal);expect(worker.create).toHaveBeenCalledTimes(2);
 const controller=new AbortController();worker.read.mockImplementation(async()=>{controller.abort();return {state:'running'};});worker.cancel.mockResolvedValue({});
 await expect(materialExecutor(worker,'generation:synthetic')(input,controller.signal)).rejects.toThrow();expect(worker.cancel).toHaveBeenCalledWith('generation:synthetic',id,receipt,expect.any(AbortSignal));
});
it('performs fresh observations without replacing or reusing the ordinary request cache',async()=>{
 const input={language:'python',entry:'main.py',files:{'main.py':'print(2)'},stdin:''};let count=0;
 const worker={create:vi.fn(async()=>{count++;return {id:randomUUID(),receipt:randomUUID()+randomUUID()};}),read:async()=>({state:'completed',result:{status:'success',stdout:String(count)+'\n',stderr:'',exitCode:0}}),cancel:vi.fn()};
 const run=materialExecutor(worker,'generation:synthetic');
 expect((await run(input,signal)).stdout).toBe('1\n');
 expect((await run(input,signal,{fresh:true})).stdout).toBe('2\n');
 expect((await run(input,signal)).stdout).toBe('1\n');
 expect(worker.create).toHaveBeenCalledTimes(2);
});
it('does not mark a background lesson generated before execution accepts its programs',async()=>{
 const model={kind:'local',respond:vi.fn(async()=>envelope())},worker={create:vi.fn(async()=>({id:randomUUID(),receipt:randomUUID()+randomUUID()})),read:vi.fn(async()=>({state:'completed',result:{status:'success',stdout:'2\n',stderr:'',exitCode:0}})),cancel:vi.fn()};
 const jobs=new GenerationJobs({provider:model,execution:worker,acquire:()=>()=>{},timeoutMs:10000});
 try{const id=randomUUID();jobs.create(id,'synthetic-owner',context);await vi.waitFor(()=>expect(jobs.records.get(id).state).toBe('failed'));expect(jobs.records.get(id).result).toBeUndefined();expect(model.respond).toHaveBeenCalledTimes(2);}finally{clearInterval(jobs.timer);}
});
it('adds an independently computed content confirmation only after successful execution',async()=>{
 const runs=new Map(),model={kind:'local',respond:async request=>request.errorExplanation?explanationAnswer():envelope()};
 const worker={create:async(_owner,input)=>{const id=randomUUID();runs.set(id,input);return {id,receipt:randomUUID()+randomUUID()};},read:async(_owner,id)=>({state:'completed',result:await execute(runs.get(id))}),cancel:vi.fn()};
 const jobs=new GenerationJobs({provider:model,execution:worker,acquire:()=>()=>{},timeoutMs:10000});
 try{const id=randomUUID();jobs.create(id,'synthetic-owner',context);await vi.waitFor(()=>expect(jobs.records.get(id).state).toBe('generated'));const result=jobs.records.get(id).result;expect(result.executionValidation.contentSha256).toBe(createHash('sha256').update(JSON.stringify(result.content)).digest('hex'));expect(result.executionValidation.language).toBe('python');}finally{clearInterval(jobs.timer);}
});

it('reports an unavailable worker as infrastructure failure without blaming or repairing generated content',async()=>{
 const model={kind:'local',respond:vi.fn(async()=>envelope())};
 const worker={create:vi.fn(async()=>{throw new Error('private worker details');}),cancel:vi.fn()};
 const jobs=new GenerationJobs({provider:model,execution:worker,acquire:()=>()=>{},timeoutMs:10000});
 try{
  const id=randomUUID();jobs.create(id,'synthetic-owner',context);
  await vi.waitFor(()=>expect(jobs.records.get(id).state).toBe('failed'));
  const result=jobs.public(jobs.records.get(id));
  expect(result.error).toContain('Исполнитель сейчас недоступен');
  expect(JSON.stringify(result)).not.toContain('private worker details');
  expect(result.result).toBeUndefined();expect(model.respond).toHaveBeenCalledTimes(1);
 }finally{jobs.dispose();}
});
it('preserves a provider quota failure during a correction instead of misreporting content validation',async()=>{
 let calls=0;
 const model={kind:'cloud',respond:vi.fn(async()=>{if(++calls===2)throw Object.assign(new Error('private quota detail'),{code:'PROVIDER_QUOTA'});return envelope();})};
 const worker={create:async()=>({id:randomUUID(),receipt:randomUUID()+randomUUID()}),read:async()=>({state:'completed',result:{status:'success',stdout:'2\n',stderr:'',exitCode:0}}),cancel:vi.fn()};
 const jobs=new GenerationJobs({provider:model,execution:worker,acquire:()=>()=>{},timeoutMs:10000});
 try{
  const id=randomUUID();jobs.create(id,'synthetic-owner',context);
  await vi.waitFor(()=>expect(jobs.records.get(id).state).toBe('failed'));
  const result=jobs.public(jobs.records.get(id));
  expect(result.error).toContain('Квота провайдера');
  expect(result.error).not.toContain('нарушил формат');
  expect(JSON.stringify(result)).not.toContain('private quota detail');
  expect(result.result).toBeUndefined();expect(model.respond).toHaveBeenCalledTimes(2);
 }finally{jobs.dispose();}
});

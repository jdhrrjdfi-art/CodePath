import {expect,it,vi} from 'vitest';
import {randomUUID,createHash} from 'node:crypto';
import {execFileSync,spawnSync} from 'node:child_process';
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
 const provider={respond:vi.fn(async request=>({title:'Example '+request.sectionRepair.section.id,body:'Theory for '+request.sectionRepair.section.id,codeLines:['print(2)'],explanation:'Explanation'}))},run=async input=>input.files['main.py'].startsWith('BAD_')?{status:'error',stdout:'',stderr:'SyntaxError',exitCode:1}:execute(input);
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

it('drops a browser-dependent starter from the Node.js repair request but retains the original goal',async()=>{
 const nodeContext={...context,runtimeLanguage:'javascript',learningRequest:{...learningRequest,subject:{kind:'language',key:'javascript',title:'JavaScript'}}};
 const draft=envelope();
 draft.lesson.practice.language='JavaScript';
 draft.lesson.practice.verification.language='javascript';
 const repair=draft.lesson.practice.activitySet.items.find(item=>item.kind==='repair-code');
 const starter=repair.starter='document.getElementById("button");';
 const fixed={...repair,starter:'console.log(3)'};
 const content=checkedMaterial(draft,nodeContext);
 const nodeExecute=async input=>{
  const code=input.files['main.js'];
  if(code===starter)return {status:'error',stdout:'',stderr:'ReferenceError: document is not defined'};
  if(code==='BROKEN')return {status:'error',stdout:'',stderr:'SyntaxError'};
  return {status:'success',stdout:code==='print(2)'?'2\n':'3\n',stderr:''};
 };
 const provider={respond:vi.fn(async request=>{
  if(request.errorExplanation)return explanationAnswer();
  expect(request.activityDraft.previous).toEqual({prompt:repair.prompt,tests:[{stdin:'',stdout:'2\n'}]});
  expect(request.activityDraft.reason).toContain('browser global');
  expect(request.activityDraft.reason).toContain('initialized sample object');
  return {activity:fixed,verification:content.practice.verification.checks.find(check=>check.activityId===repair.id)};
 })};
 const result=await verifyGeneratedMaterial(content,nodeContext,provider,nodeExecute,signal);
 expect(result.activitySet.items.find(item=>item.id===repair.id).starter).toBe(fixed.starter);
 expect(content.activitySet.items.find(item=>item.id===repair.id).starter).toBe(starter);
});

it('passes the original prompt and test data, without a silent Node.js reference, to runtime correction',async()=>{
 const nodeContext={...context,runtimeLanguage:'javascript',learningRequest:{...learningRequest,subject:{kind:'language',key:'javascript',title:'JavaScript'}}};
 const draft=envelope();
 draft.lesson.practice.language='JavaScript';
 draft.lesson.practice.verification.language='javascript';
 const write=draft.lesson.practice.activitySet.items.find(item=>item.kind==='write-code');
 const check=draft.lesson.practice.verification.checks.find(item=>item.activityId===write.id);
 const silent="process.on('message', () => console.log(2));";
 check.reference=silent;
 const provider={respond:vi.fn(async request=>{
  if(request.errorExplanation)return explanationAnswer();
  expect(request.activityDraft.previous).toEqual({prompt:write.prompt,tests:check.tests});
  expect(request.activityDraft.reason).toContain('print immediately');
  return {activity:{...write,prompt:'Выведи 3.'},verification:{...check,reference:'console.log(2)',tests:[{stdin:'',stdout:'3\n'}]}};
 })};
 const run=async input=>{
  const code=input.files['main.js'];
  if(code===silent)return {status:'success',stdout:'',stderr:''};
  return execute({files:{'main.py':code==='console.log(2)'?'print(2)':code}});
 };
 const result=await verifyGeneratedMaterial(checkedMaterial(draft,nodeContext),nodeContext,provider,run,signal);
 expect(result.practice.verification.checks.find(item=>item.activityId===write.id).reference).toBe('console.log(2)');
 expect(result.activitySet.items.find(item=>item.id===write.id).prompt).toBe(write.prompt);
});

it('regenerates only standalone source for an embedded Node.js exercise with a fixed output',async()=>{
 const nodeContext={...context,runtimeLanguage:'javascript',learningRequest:{...learningRequest,subject:{kind:'language',key:'javascript',title:'JavaScript'}}};
 const draft=envelope();
 draft.lesson.practice.language='JavaScript';
 draft.lesson.practice.verification.language='javascript';
 const repair=draft.lesson.practice.activitySet.items.find(item=>item.kind==='repair-code');
 const check=draft.lesson.practice.verification.checks.find(item=>item.activityId===repair.id);
 const browser="document.addEventListener('click', () => console.log(2));";
 const reference='const event={type:2}; console.log(event.type);',starter='const event={type:2}; console.log(event.target);';
 check.reference=browser;repair.starter=browser;
 const phases=[];
 const provider={engine:'embedded',respond:async request=>{
  if(request.errorExplanation)return explanationAnswer();
  phases.push(request.sourceDraft.kind);
  expect(request.node.outcome).toBe(repair.prompt);
  expect(request.sourceDraft.stdin).toBe('');
  if(request.sourceDraft.kind==='reference'){
   expect(request.sourceDraft.targetStdout).toBe('2\n');
   return {code:reference};
  }
  expect(request.sourceDraft.source).toBe(reference);
  return {code:starter};
 }};
 const run=async input=>{
  const code=input.files['main.js'];
  if(code===browser)return {status:'error',stdout:'',stderr:'ReferenceError: document is not defined'};
  return execute({files:{'main.py':code===reference?'print(2)':code}});
 };
 const result=await verifyGeneratedMaterial(checkedMaterial(draft,nodeContext),nodeContext,provider,run,signal);
 expect(phases).toEqual(['reference','broken']);
 expect(result.practice.verification.checks.find(item=>item.activityId===repair.id)).toMatchObject({reference,tests:check.tests});
 expect(result.activitySet.items.find(item=>item.id===repair.id)).toMatchObject({starter,prompt:repair.prompt+'\n\nОжидаемый вывод:\n2\n'});
});

it.each([[false,'document'],[true,'document'],[false,'silent'],[false,'addEventListener'],[false,'element']])('checks a generated event function on a second real Node.js object (constant=%s, source=%s)',async (constant,sourceKind)=>{
 const silent=sourceKind==='silent';
 const nodeContext={...context,runtimeLanguage:'javascript',learningRequest:{...learningRequest,goal:'Передать объект события и вывести тип',subject:{kind:'language',key:'javascript',title:'JavaScript'}}};
 const draft=envelope();
 draft.lesson.practice.language='JavaScript';
 draft.lesson.practice.verification.language='javascript';
 const write=draft.lesson.practice.activitySet.items.find(item=>item.kind==='write-code');
 write.prompt=silent?'Напиши функцию, которая получает объект события с полем type и выводит его.':'Напиши функцию, которая получает объект события и выводит его тип.';
 const check=draft.lesson.practice.verification.checks.find(item=>item.activityId===write.id);
 const listener=sourceKind==='addEventListener'?'addEventListener':sourceKind+'.addEventListener';
 const browser=silent?"process.on('message', event => console.log(event.type));":"function logEvent(event) { console.log(event.type); }\n"+listener+"('click', logEvent);";
 Object.assign(check,{reference:browser,tests:[{stdin:'',stdout:'click\n'}]});
 const provider={engine:'embedded',respond:async request=>{
  if(request.errorExplanation)return explanationAnswer();
  expect(request.runtimeLesson).toEqual({phase:'node-event-source',facts:{repair:false}});
  return {functionName:'getType',bodyLines:[constant?'return "click";':'return event.type;']};
 }};
 const outputs=[];
 const run=async input=>{
  const code=input.files['main.js'];
  if(code===browser)return silent?{status:'success',stdout:'',stderr:''}:{status:'error',stdout:'',stderr:'ReferenceError: '+sourceKind+' is not defined'};
  if(code.startsWith('function getType')){
   const stdout=execFileSync(process.execPath,['-e',code],{encoding:'utf8',windowsHide:true,timeout:3000});
   outputs.push(stdout);
   return {status:'success',stdout,stderr:''};
  }
  return execute({files:{'main.py':code}});
 };
 const result=verifyGeneratedMaterial(checkedMaterial(draft,nodeContext),nodeContext,provider,run,signal);
 if(constant)await expect(result).rejects.toThrow('does not use the supplied event type');
 else{
  await expect(result).resolves.toBeDefined();
  expect(outputs).toEqual(['keydown\n','click\n']);
 }
});

it('preserves a click handler message and verifies that a different event is ignored in Node.js',async()=>{
 const nodeContext={...context,runtimeLanguage:'javascript',learningRequest:{...learningRequest,goal:'Передать объект события с полем type',subject:{kind:'language',key:'javascript',title:'JavaScript'}}};
 const draft=envelope();
 draft.lesson.practice.language='JavaScript';
 draft.lesson.practice.verification.language='javascript';
 const repair=draft.lesson.practice.activitySet.items.find(item=>item.kind==='repair-code');
 const check=draft.lesson.practice.verification.checks.find(item=>item.activityId===repair.id);
 const browser="function handleClick(event) { console.log('Клик на элемент'); }\ndocument.getElementById('myButton').addEventListener('click', handleClick);";
 Object.assign(repair,{prompt:'Исправь обработчик клика на элементе.',starter:browser});
 Object.assign(check,{reference:browser,tests:[{stdin:'',stdout:'Клик на элемент\n'}]});
 const provider={engine:'embedded',respond:async request=>{
  if(request.errorExplanation)return explanationAnswer();
  expect(request.runtimeLesson).toEqual({phase:'node-event-source',facts:{repair:true,message:{type:'click',text:'Клик на элемент'}}});
  return {functionName:'onClick',bodyLines:['if (event.type === "click") return "Клик на элемент";'],brokenBodyLines:['return "Другое событие";']};
 }};
 const outputs=[];
 const run=async input=>{
  const code=input.files['main.js'];
  if(code===browser)return {status:'error',stdout:'',stderr:'ReferenceError: document is not defined'};
  if(code.startsWith('function onClick')){
   const stdout=execFileSync(process.execPath,['-e',code],{encoding:'utf8',windowsHide:true,timeout:3000});
   outputs.push(stdout);
   return {status:'success',stdout,stderr:''};
  }
  return execute({files:{'main.py':code}});
 };
 const result=await verifyGeneratedMaterial(checkedMaterial(draft,nodeContext),nodeContext,provider,run,signal);
 expect(outputs).toEqual(['','Клик на элемент\n','Другое событие\n']);
 expect(result.activitySet.items.find(item=>item.id===repair.id).prompt).toContain('обычный объект события');
 expect(result.practice.verification.checks.find(item=>item.activityId===repair.id).tests).toEqual(check.tests);
});

it('repairs only a falsely labelled Python error with a model-selected source edit',async()=>{
 const draft=envelope(),find=draft.lesson.practice.activitySet.items.find(item=>item.kind==='find-error');
 find.options[1]='print("This is an error")';
 const content=checkedMaterial(draft,context),broken='missing_print(1)';
 const phases=[];
 const provider={engine:'embedded',respond:async request=>{
  if(request.errorExplanation){
   phases.push('explanation');
   expect(request.errorExplanation.code).toBe(broken);
   expect(request.errorExplanation.diagnostic).toContain('NameError');
   return explanationAnswer();
  }
  phases.push(request.runtimeLesson.phase);
  expect(request.runtimeLesson.facts.workingSource).toBe('print(1)');
  return {tokenId:'token0',identifier:'missing_print'};
 }};
 const run=async input=>input.files['main.py']===broken?{status:'error',stdout:'',stderr:'NameError: missing_print is not defined'}:execute(input);
 const result=await verifyGeneratedMaterial(content,context,provider,run,signal);
 const fixed=result.activitySet.items.find(item=>item.id===find.id);
 expect(phases).toEqual(['source-edit','explanation']);
 expect(fixed.options).toEqual(['print(1)',broken,'print(3)']);
 expect(fixed.answers).toEqual([1]);
 expect(result.practice.verification).toEqual(content.practice.verification);
});

it('checks the edited Node.js error option and working repair starter even after two general repairs',async()=>{
 const draft=envelope();
 const nodeContext={...context,runtimeLanguage:'javascript',learningRequest:{...learningRequest,subject:{kind:'language',key:'javascript',title:'JavaScript'}}};
 const practice=draft.lesson.practice;
 practice.language='JavaScript';
 practice.verification.language='javascript';
 for(const check of practice.verification.checks)Object.assign(check,{reference:'console.log(2)',incorrect:'console.log(3)'});
 const repair=practice.activitySet.items.find(item=>item.kind==='repair-code');
 repair.starter='const target = {id: 2}; console.log(target.id);';
 draft.lesson.sections.forEach((section,index)=>{if(section.example)section.example='console.log('+index+')';});
 draft.lesson.sections[0].example='console.log(unknownExample);';
 const find=practice.activitySet.items.find(item=>item.kind==='find-error');
 const source='const event = {type: "click"}; console.log(event.type);';
 find.options=['console.log("keydown")',source,'console.log("submit")'];
 const provider={engine:'embedded',respond:vi.fn(async request=>{
  if(request.sectionRepair){
   expect(request.sectionRepair.diagnostic).toContain('ReferenceError: unknownExample is not defined');
   return {title:'Пример события',body:'Функция читает объект.',explanation:'В консоли появится число.',codeLines:['console.log(1);']};
  }
  if(request.runtimeLesson?.facts.workingSource===repair.starter)return {tokenId:'token5',identifier:'missing_target'};
  if(request.errorExplanation){
   expect(request.errorExplanation.diagnostic).toContain('ReferenceError: missing_event is not defined');
   return {title:'Необъявленная переменная',explanation:'Имя missing_event не объявлено в программе.'};
  }
  expect(request.runtimeLesson).toEqual({phase:'source-edit',facts:{workingSource:source}});
  return {tokenId:'token5',identifier:'missing_event'};
 })};
 const run=async input=>{
  const result=spawnSync(process.execPath,['-e',input.files['main.js']],{encoding:'utf8',windowsHide:true,timeout:3000});
  if(result.error)throw result.error;
  return {status:result.status===0?'success':'error',stdout:result.stdout,stderr:result.stderr};
 };
 const content=checkedMaterial(draft,nodeContext);
 const result=await verifyGeneratedMaterial(content,nodeContext,provider,run,signal);
 const fixed=result.activitySet.items.find(item=>item.id===find.id);
 expect(provider.respond).toHaveBeenCalledTimes(4);
 const fixedRepair=result.activitySet.items.find(item=>item.id===repair.id);
 expect(fixedRepair.prompt).toBe(repair.prompt);
 expect(fixedRepair.starter).toBe(repair.starter.replace('log(target.', 'log(missing_target.'));
 expect(fixed.options).toEqual([find.options[0],source.replace('log(event.', 'log(missing_event.'),find.options[2]]);
 expect(fixed.answers).toEqual([1]);
 expect(result.practice.verification).toEqual(content.practice.verification);
});

it('requires a different goal when the Python repair starter already solves the writing task',async()=>{
 const draft=envelope(),repair=draft.lesson.practice.activitySet.items.find(item=>item.kind==='repair-code');
 repair.starter='print(2)';
 const content=checkedMaterial(draft,context);
 const provider={engine:'embedded',respond:async request=>{
  if(request.errorExplanation)return explanationAnswer();
  expect(request.activityDraft.previous).toEqual({prompt:repair.prompt});
  expect(request.activityDraft.reason).toContain('different expected result');
  expect(request.recentExercises.map(item=>item.kind)).toEqual(['write-code']);
  return {activity:{...repair,prompt:'Исправь вывод так, чтобы программа напечатала 4.',starter:'print(3)'},verification:{activityId:repair.id,reference:'print(4)',incorrect:'print(3)',tests:[{stdin:'',stdout:'4\n'}]}};
 }};
 const run=async input=>input.files['main.py']==='print(4)'?{status:'success',stdout:'4\n',stderr:''}:execute(input);
 const result=await verifyGeneratedMaterial(content,context,provider,run,signal);
 expect(result.practice.verification.checks.find(check=>check.activityId===repair.id).tests).toEqual([{stdin:'',stdout:'4\n'}]);
});

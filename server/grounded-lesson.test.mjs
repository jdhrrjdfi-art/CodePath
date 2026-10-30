import {expect,it,vi} from 'vitest';
import {generateGroundedLesson,groundedLessonRequest} from './grounded-lesson.mjs';
import {providerContext,providerSpecification} from './provider-contract.mjs';
import {learningRequest} from '../tests/dynamic-fixtures.mjs';
const context={groundedTopic:'text-output-v1',intent:'curriculum-material',lessonFormat:'activities-v2',lessonTransport:'grounded-v1',runtimeLanguage:'python',learningRequest:{...learningRequest,subject:{kind:'language',key:'python',title:'Python'}},node:{outcome:'Вывод текста'},recentMaterials:[]};
const outline={title:'Заметки о книгах',firstMessage:'Книга открыта',twoMessages:['Первая страница','Вторая страница'],otherMessage:'Книга закрыта'};
const narrative={overview:{title:'Первый вывод',body:'Программа выводит короткую заметку о книге',explanation:'print выводит переданный текст'},application:{title:'Две строки',body:'Два вызова выводят две строки по порядку',explanation:'Второй вызов печатает следующую строку'},...Object.fromEntries(['single','multiple','find','repair','write'].map(name=>[name,{title:'Задание '+name,prompt:name==='find'?'Какой фрагмент не совпадает со своей подписью?':'Выполни указанное действие',explanation:'Сравни фактические строки с требуемыми'}]))};
function fixture(){
 const outputs=new Map();
 const model={respond:vi.fn(async request=>{
  if(request.groundedOutline)return {title:outline.title,messages:[outline.firstMessage,...outline.twoMessages,outline.otherMessage]};
  if(request.groundedFragment)return structuredClone(narrative[request.groundedFragment.role]);
  if(request.groundedNarrative)return structuredClone(narrative);
  const code=request.sourceDraft.targetStdout.trimEnd().split('\n').map(line=>'print('+JSON.stringify(line)+')').join('\n');
  outputs.set(code,request.sourceDraft.targetStdout);return {code};
 })};
 const execute=vi.fn(async input=>({status:'success',stdout:outputs.get(input.files['main.py'])??'2\n',stderr:'',exitCode:0}));
 return {model,execute};
}
it('fixes independent goals before code generation, produces all five forms and grounds a behavioral error honestly',async()=>{
 const {model,execute}=fixture();
 const result=await generateGroundedLesson(context,model,execute,AbortSignal.timeout(1000));
 expect(model.respond).toHaveBeenCalledTimes(11);
 expect(result.activitySet.items.map(item=>item.kind)).toEqual(['single-choice','multiple-choice','find-error','repair-code','write-code']);
 const find=result.activitySet.items.find(item=>item.kind==='find-error');
 expect(find.options[find.answers[0]]).toContain('Вторая страница');expect(find.options[find.answers[0]]).toContain('Книга открыта');
 expect(result.practice.verification.checks.map(check=>check.tests[0].stdout)).toEqual(['Вторая страница\nКнига открыта\n','Книга открыта\nПервая страница\n']);
 expect(result.activitySet.items.find(item=>item.kind==='repair-code').starter).toBe('print("Вторая страница")');
 const visible=[...result.sections.flatMap(section=>[section.body,section.example,section.explanation]),...result.activitySet.items.flatMap(item=>[item.prompt,item.starter,...item.options])].filter(Boolean);
 for(const check of result.practice.verification.checks)expect(visible.some(text=>text.includes(check.reference))).toBe(false);
 expect(execute.mock.calls.every(([input])=>input.language==='python'&&input.entry==='main.py')).toBe(true);
});
it('never changes a proposed output goal to match an incorrect reference or proceeds to narrative on failure',async()=>{
 const {model}=fixture();
 await expect(generateGroundedLesson(context,model,async()=>({status:'success',stdout:'other\n',stderr:''}),AbortSignal.timeout(1000))).rejects.toThrow('fixed output goal');
 expect(model.respond).toHaveBeenCalledTimes(2);
 expect(model.respond.mock.calls[1][0].sourceDraft.targetStdout).toBe('Книга открыта\n');
 expect(outline.firstMessage).toBe('Книга открыта');
});
it('renders the fixed model-authored code goals without another prose request that could invent extra output',async()=>{
 const {model,execute}=fixture();
 const result=await generateGroundedLesson(context,model,execute,AbortSignal.timeout(1000));
 expect(model.respond).toHaveBeenCalledTimes(11);
 expect(model.respond.mock.calls.some(([request])=>['repair','write'].includes(request.groundedFragment?.role))).toBe(false);
 const repair=result.activitySet.items.find(item=>item.kind==='repair-code');
 const write=result.activitySet.items.find(item=>item.kind==='write-code');
 expect(repair.prompt).toBe('Измени код, чтобы получить указанный вывод\n\nОжидаемый вывод:\nВторая страница\nКнига открыта\n');
 expect(write.prompt).toBe('Напиши код, который выдаст указанный вывод\n\nОжидаемый вывод:\nКнига открыта\nПервая страница\n');
 expect(result.practice.verification.checks[1].tests[0].stdout).toBe('Книга открыта\nПервая страница\n');
});
it('rejects copied goals, service errors and canceled generation without prepared fallback',async()=>{
 const {model,execute}=fixture();
 await expect(generateGroundedLesson(context,{respond:async()=>({title:outline.title,messages:Array(3).fill(outline.firstMessage)})},execute,AbortSignal.timeout(1000))).rejects.toThrow('differ');
 await expect(generateGroundedLesson(context,model,async()=>({status:'unavailable',stdout:'',stderr:'offline'}),AbortSignal.timeout(1000))).rejects.toMatchObject({code:'EXECUTION_UNAVAILABLE'});
 const controller=new AbortController();controller.abort(new Error('Attempt changed'));
 await expect(generateGroundedLesson(context,model,execute,controller.signal)).rejects.toThrow('Attempt changed');
});
it('limits outline/narrative requests to the explicit internal producer and excludes learner source',()=>{
 const input={...context,groundedOutline:true,studentCode:'private',history:['private history']};
 expect(providerContext(input)).not.toHaveProperty('studentCode');expect(providerContext(input)).not.toHaveProperty('history');
 expect(providerSpecification(input).schema.required).toContain('messages');
 expect(()=>groundedLessonRequest({...input,lessonTransport:undefined})).toThrow('Unexpected');
 expect(()=>groundedLessonRequest({...input,groundedTopic:undefined})).toThrow('Unexpected');
});
it('keeps question authorship isolated from solution code and every other activity outcome',async()=>{
 const {model,execute}=fixture();await generateGroundedLesson(context,model,execute,AbortSignal.timeout(1000));
 const fragments=model.respond.mock.calls.map(([request])=>request).filter(request=>request.groundedFragment);
 expect(fragments).toHaveLength(5);
 for(const request of fragments){
  const data=providerContext({...request,studentCode:'private attempt',history:['private discussion']});
  if(request.groundedFragment.role==='write')expect(JSON.stringify(data)).not.toContain('print(');
  expect(data).not.toHaveProperty('studentCode');expect(data).not.toHaveProperty('history');
 }
 expect(fragments.some(request=>['write','repair'].includes(request.groundedFragment.role))).toBe(false);
});
it('accepts an overlapping message when a different model-authored wrong line still gives an unambiguous choice',async()=>{
 const {model,execute}=fixture();const original=model.respond;
 const result=await generateGroundedLesson(context,{respond:async request=>request.groundedOutline?{title:outline.title,messages:[outline.firstMessage,...outline.twoMessages]}:original(request)},execute,AbortSignal.timeout(1000));
 const multiple=result.activitySet.items.find(item=>item.kind==='multiple-choice');
 expect(multiple.answers.map(index=>multiple.options[index]).sort()).toEqual([...outline.twoMessages].sort());
 expect(multiple.options.filter((_,index)=>!multiple.answers.includes(index))).toEqual([outline.firstMessage]);
});
it('rejects a repeated theory body before spending requests on the remaining five exercises',async()=>{
 const {model,execute}=fixture(),original=model.respond;
 const provider={respond:vi.fn(async request=>{const value=await original(request);if(request.groundedFragment?.role==='application')value.body=narrative.overview.body;return value;})};
 await expect(generateGroundedLesson(context,provider,execute,AbortSignal.timeout(1000))).rejects.toThrow('Repeated grounded theory');
 expect(provider.respond).toHaveBeenCalledTimes(8);
});
it('repairs invented choice labels once without changing sources, tests or computed answers',async()=>{
 const {model,execute}=fixture(),original=model.respond;
 const requests=[];
 const provider={respond:async request=>{
  requests.push(request);const response=await original(request);
  if(request.groundedFragment?.role==='multiple'&&!request.groundedFragment.correction){response.prompt='A) First B) Second C) Other';response.explanation='Поэтому правильный ответ — D.';}
  return response;
 }};
 const result=await generateGroundedLesson(context,provider,execute,AbortSignal.timeout(1000));
 const repairs=requests.filter(request=>request.groundedFragment?.correction);
 expect(repairs).toHaveLength(1);expect(repairs[0].groundedFragment.role).toBe('multiple');
 expect(result.activitySet.items.find(item=>item.kind==='multiple-choice').answers).toHaveLength(2);
 expect(result.practice.verification.checks[1].tests[0].stdout).toBe('Книга открыта\nПервая страница\n');
});
it('rejects a repeated invented answer key rather than looping or publishing it',async()=>{
 const {model,execute}=fixture(),original=model.respond;let multiple=0;
 const provider={respond:async request=>{
  const response=await original(request);
  if(request.groundedFragment?.role==='multiple'){multiple++;response.explanation='The correct answer is D.';}
  return response;
 }};
 await expect(generateGroundedLesson(context,provider,execute,AbortSignal.timeout(1000))).rejects.toThrow('invents answer labels');
 expect(multiple).toBe(2);expect(model.respond).toHaveBeenCalledTimes(11);
});
it('does not duplicate displayed reading code when the model already included that exact code in the stem',async()=>{
 const {model,execute}=fixture(),original=model.respond;
 const result=await generateGroundedLesson(context,{respond:async request=>{const response=await original(request);if(request.groundedFragment?.role==='single')response.prompt+='\n'+request.groundedFragment.facts.displayedCode;return response;}},execute,AbortSignal.timeout(1000));
 const code='print("Вторая страница")';expect(result.activitySet.items.find(item=>item.kind==='single-choice').prompt.split(code)).toHaveLength(2);
});
it('rejects a hidden code solution leaked into theory instead of publishing an apparently validated lesson',async()=>{
 const {model,execute}=fixture(),original=model.respond;
 const provider={respond:async request=>{const response=await original(request);if(request.groundedFragment?.role==='overview')response.body='Скопируй:\nprint("Книга открыта")\nprint("Первая страница")';return response;}};
 await expect(generateGroundedLesson(context,provider,execute,AbortSignal.timeout(1000))).rejects.toThrow('reference appears before help');
 expect(execute).toHaveBeenCalledTimes(5);
});

it('renders English code goals with exact literal text and final newlines intact',async()=>{
 const {model,execute}=fixture();
 const result=await generateGroundedLesson({...context,learningRequest:{...context.learningRequest,locale:'en'}},model,execute,AbortSignal.timeout(1000));
 const write=result.activitySet.items.find(item=>item.kind==='write-code');
 expect(write.title).toBe('Write a program');
 expect(write.prompt).toBe('Write code that produces the exact output below\n\nExpected output:\nКнига открыта\nПервая страница\n');
});

it('sends only theme and prose locale when inventing literal message data, without unrelated programming instructions',()=>{
 const request={...context,groundedOutline:true,variationSeed:'synthetic-variation',node:{outcome:'print source instruction'},prerequisiteTopics:['private prerequisite'],studentCode:'private source'};
 expect(providerContext(request)).toEqual({request:{goal:context.learningRequest.goal,locale:'ru'},variationSeed:'synthetic-variation'});
});

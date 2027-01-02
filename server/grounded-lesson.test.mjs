import {expect,it,vi} from 'vitest';
import {generateGroundedLesson,groundedLessonRequest,groundedOutputCandidate,groundedQuestionStem,groundedProseHasForeignScript,isCompiledOutputLesson} from './grounded-lesson.mjs';
import {providerContext,providerSpecification} from './provider-contract.mjs';
import {learningRequest} from '../tests/dynamic-fixtures.mjs';
import {pythonLessonCheck} from './python-lesson-check.mjs';
const context={groundedTopic:'text-output-v1',intent:'curriculum-material',lessonFormat:'activities-v2',lessonTransport:'grounded-v1',runtimeLanguage:'python',learningRequest:{...learningRequest,subject:{kind:'language',key:'python',title:'Python'}},node:{outcome:'Вывод текста'},recentMaterials:[]};
const outline={title:'Заметки о книгах',firstMessage:'Книга открыта',twoMessages:['Первая страница','Вторая страница'],otherMessage:'Книга закрыта'};
const narrative={overview:{title:'Первый вывод',body:'Программа выводит короткую заметку о книге',explanation:'print выводит переданный текст'},application:{title:'Две строки',body:'Два вызова выводят две строки по порядку',explanation:'Второй вызов печатает следующую строку'},...Object.fromEntries(['single','multiple','find','repair','write'].map(name=>[name,{title:'Задание '+name,prompt:name==='find'?'Какой фрагмент не совпадает со своей подписью?':name==='single'?'Какой полный вывод программы?':name==='multiple'?'Какие строки выводит программа?':'Выполни указанное действие',explanation:'Сравни фактические строки с требуемыми'}]))};
function fixture(){
 const outputs=new Map();
 const model={respond:vi.fn(async request=>{
  if(request.groundedOutline)return {title:outline.title,messages:[outline.firstMessage,...outline.twoMessages,outline.otherMessage]};
  if(request.groundedFragment && request.learningRequest.locale==='en'){
   // Keep Russian output literals while providing the requested English lesson prose.
   const role=request.groundedFragment.role;
   if(role==='overview')return {title:'Text',body:'Strings are enclosed in quotes.',explanation:'Quotes are not printed.'};
   if(role==='application')return {title:'Order',body:'Each call starts a new line.',explanation:'Follow the lines from top to bottom.'};
   return {title:role,prompt:{single:'What is the output?',multiple:'Which lines appear?',find:'Which example does not match the expected output?'}[role],explanation:'Compare each line with the printed text.'};
  }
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
 const multiple=result.activitySet.items.find(item=>item.kind==='multiple-choice');
 expect(multiple.options).toHaveLength(4);expect(multiple.answers).toHaveLength(2);
 expect(multiple.options).toContain('Вторая страница\nПервая страница');
 const find=result.activitySet.items.find(item=>item.kind==='find-error');
 expect(find.options[find.answers[0]]).toContain('Вторая страница');expect(find.options[find.answers[0]]).toContain('Книга открыта');
 expect(result.practice.verification.checks.map(check=>check.tests[0].stdout)).toEqual(['Вторая страница\nКнига открыта\n','Книга открыта\nПервая страница\n']);
 expect(result.activitySet.items.find(item=>item.kind==='repair-code').starter).toBe('print("Вторая страница")');
 expect(result.activitySet.items.find(item=>item.kind==='repair-code').explanation).not.toBe(result.activitySet.items.find(item=>item.kind==='repair-code').prompt);
 expect(result.activitySet.items.find(item=>item.kind==='write-code').explanation).not.toBe(result.activitySet.items.find(item=>item.kind==='write-code').prompt);
 const visible=[...result.sections.flatMap(section=>[section.body,section.example,section.explanation]),...result.activitySet.items.flatMap(item=>[item.prompt,item.starter,...item.options])].filter(Boolean);
 for(const check of result.practice.verification.checks)expect(visible.some(text=>text.includes(check.reference))).toBe(false);
 expect(execute.mock.calls.every(([input])=>input.language==='python'&&input.entry==='main.py')).toBe(true);
});
it('uses distinct model-authored messages for new repair/write goals without rewriting legacy three-message lessons',async()=>{
 const {model,execute}=fixture(),original=model.respond.getMockImplementation();
 const messages=['Привет, мир','Моя книга','Синий рюкзак','Летний вечер','Мой кот','Доброе утро','Новая игра'];
 model.respond.mockImplementation(request=>request.groundedOutline?{title:'Текст на экране',messages}:original(request));
 const result=await generateGroundedLesson(context,model,execute,AbortSignal.timeout(1000));
 const checks=result.practice.verification.checks;
 expect(checks.map(check=>check.tests[0].stdout)).toEqual(['Летний вечер\nМой кот\n','Доброе утро\nНовая игра\n']);
 expect(result.activitySet.items.find(item=>item.kind==='single-choice').options).toContain('Мой кот\n');
 const specification=groundedLessonRequest({...context,groundedOutline:true});
 expect(specification.schema.properties.messages.minItems).toBe(7);
 expect(specification.instructions).toContain('request.locale');
 expect(specification.instructions).toContain('Avoid software logs');
});
it('never changes a proposed output goal to match an incorrect reference or proceeds to narrative on failure',async()=>{
 const {model}=fixture();
 await expect(generateGroundedLesson(context,model,async()=>({status:'success',stdout:'other\n',stderr:''}),AbortSignal.timeout(1000))).rejects.toThrow('fixed output goal');
 expect(model.respond).toHaveBeenCalledTimes(3);
 expect(model.respond.mock.calls[2][0].sourceDraft.targetStdout).toBe('Книга открыта\n');
 expect(model.respond.mock.calls.some(([request])=>request.groundedFragment)).toBe(false);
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
 expect(repair.explanation).toBe('Сравни стартер с целевым выводом построчно: измени неподходящую строку и добавь отсутствующие команды.');
 expect(write.explanation).toBe('Выведи каждую целевую строку отдельной командой и сохрани порядок.');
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
it('keeps four unambiguous choices when the model provides only three unique messages',async()=>{
 const {model,execute}=fixture();const original=model.respond;
 const result=await generateGroundedLesson(context,{respond:async request=>request.groundedOutline?{title:outline.title,messages:[outline.firstMessage,...outline.twoMessages]}:original(request)},execute,AbortSignal.timeout(1000));
 const multiple=result.activitySet.items.find(item=>item.kind==='multiple-choice');
 expect(multiple.answers.map(index=>multiple.options[index]).sort()).toEqual([...outline.twoMessages].sort());
 expect(multiple.options.filter((_,index)=>!multiple.answers.includes(index)).sort()).toEqual([
  outline.firstMessage,outline.twoMessages[1]+'\n'+outline.twoMessages[0],
 ].sort());
});
it('regenerates a shallowly repeated application section with a distinct teaching point',async()=>{
 const {model,execute}=fixture(),original=model.respond.getMockImplementation(),seen=[];
 const provider={respond:vi.fn(async request=>{
  const fragment=request.groundedFragment;seen.push(fragment);
  if(fragment?.role==='overview')return {title:'Вывод текста в Python',body:'В Python можно выводить текст на экран с помощью функции print.',explanation:'Команда print выводит переданный текст.'};
  if(fragment?.role==='application'&&fragment.correction==='distinct-topic')return {title:'Порядок строк',body:'Два вызова print выполняются сверху вниз, поэтому сообщения появляются отдельными строками по порядку.',explanation:'Следующая команда начинает следующую строку.'};
  if(fragment?.role==='application')return {title:'Вывод текста на экран',body:'Используйте команду print для вывода текста на экран.',explanation:'Каждый вызов print добавляет новую строку.'};
  return original(request);
 })};
 const result=await generateGroundedLesson(context,provider,execute,AbortSignal.timeout(1000));
 const correction=seen.find(fragment=>fragment?.role==='application'&&fragment.correction==='distinct-topic');
 expect(correction.facts.previousTheory).toContain('функции print');
 expect(providerSpecification({...context,groundedFragment:correction}).instructions).toContain('Teach a distinct fact');
 expect(result.sections[1].body).toContain('сверху вниз');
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

it('repairs a failed source once against the unchanged target',async()=>{
 const {model,execute}=fixture();let bad=false;
 const provider={respond:async request=>{if(request.sourceDraft&&!bad){bad=true;return {code:'pass'};}return model.respond(request);}};
 const result=await generateGroundedLesson(context,provider,execute,AbortSignal.timeout(1000));
 expect(result.activitySet.items).toHaveLength(5);
 expect(model.respond.mock.calls.some(([request])=>request.sourceDraft?.task.includes('previous candidate failed'))).toBe(true);
});
it('regenerates source-only theory as prose without replacing tasks',async()=>{
 const {model,execute}=fixture();const calls=[];
 const provider={respond:async request=>{const response=await model.respond(request);if(request.groundedFragment){calls.push(request.groundedFragment);if(request.groundedFragment.role==='overview'&&!request.groundedFragment.correction)response.body=request.groundedFragment.facts.code;}return response;}};
 const result=await generateGroundedLesson(context,provider,execute,AbortSignal.timeout(1000));
 expect(calls.some(item=>item.correction==='prose-only')).toBe(true);expect(result.sections[0].body).toBe(narrative.overview.body);
});
it('rejects a model that keeps copying source into the theory body',async()=>{
 const {model,execute}=fixture();let attempts=0;
 const provider={respond:async request=>{const response=await model.respond(request);if(request.groundedFragment?.role==='overview'){attempts++;response.body=request.groundedFragment.facts.code;}return response;}};
 await expect(generateGroundedLesson(context,provider,execute,AbortSignal.timeout(1000))).rejects.toThrow('theory body');expect(attempts).toBe(2);
});
it('classifies output-only eligibility without sending learner code or full history',()=>{
 const request={...context,groundedEligibility:true,studentCode:'private-source',history:['private-history']};
 const data=providerContext(request),spec=providerSpecification(request);
 expect(Object.keys(data).sort()).toEqual(['language','node','prerequisites']);
 expect(JSON.stringify(data)).not.toContain('private-');expect(spec.schema.properties.outputOnly.type).toBe('boolean');
 expect(()=>providerSpecification({...request,runtimeLanguage:'not-installed'})).toThrow('eligibility');
});

it('does not route variable, arithmetic or input topics into literal-output lessons',()=>{
 expect(groundedOutputCandidate({node:{title:'Первая программа',outcome:"Вывод 'Hello, World!'"}})).toBe(true);
 for(const outcome of ['Вывести приветствие на экран','Выведи короткое сообщение'])expect(groundedOutputCandidate({node:{title:'Первая программа',outcome}})).toBe(true);
 for(const outcome of ['Создать переменную и вывести значение','Print the result of a calculation','Read input and print it','Вывод элементов массива','Определить функцию и вывести результат','Функция, которая принимает объект события и выводит его тип в консоли','Print the event type to the console'])expect(groundedOutputCandidate({node:{title:'Урок',outcome}})).toBe(false);
});

it('allows a literal success message to verify running a first Python script',()=>{
 const base={runtimeLanguage:'python',node:{title:'Первый Python-скрипт',outcome:'Запуск первого Python-скрипта'}};
 expect(groundedOutputCandidate(base)).toBe(true);
 expect(groundedOutputCandidate({...base,node:{title:'Запуск первой программы',outcome:'Написать и запустить первую программу на Python'}})).toBe(true);
 expect(groundedOutputCandidate({...base,node:{title:'Первый Python-скрипт',outcome:'Запуск первого Python-скрипта'}})).toBe(true);
 expect(groundedOutputCandidate({...base,node:{title:'Первый вывод',outcome:'Запусти скрипт и выведи приветствие в консоль'}})).toBe(true);
 expect(groundedOutputCandidate({...base,node:{title:'First program',outcome:'Write and run your first Python program'}})).toBe(true);
 expect(groundedOutputCandidate({...base,node:{title:'Запуск первой программы',outcome:'Написать и запустить первую программу на Python, которая читает файл'}})).toBe(false);
 expect(groundedOutputCandidate({...base,node:{...base.node,outcome:'Запуск первого Python-скрипта для работы с файлами'}})).toBe(false);
 expect(groundedOutputCandidate({...base,runtimeLanguage:'javascript'})).toBe(false);
});

it('routes a fixed literal Python output to grounded lessons and asks about that exact curriculum goal first',async()=>{
 const fixedContext={...context,learningRequest:{...context.learningRequest,level:'beginner'},node:{id:'lesson-one',title:'Первое приветствие',outcome:"Вывести 'Hello, World!' в консоль",prerequisites:[]}};
 expect(isCompiledOutputLesson(fixedContext)).toBe(true);
 const {model}=fixture();
 const execute=async input=>({status:'success',stdout:[...input.files['main.py'].matchAll(/^print\(("(?:[^"\\]|\\.)*")\)$/gm)].map(([,literal])=>JSON.parse(literal)+'\n').join(''),stderr:''});
 const result=await generateGroundedLesson({...fixedContext,groundedLiteralOutput:true},model,execute,AbortSignal.timeout(1000));
 const single=result.activitySet.items.find(item=>item.kind==='single-choice');
 expect(single.prompt).toContain('Hello, World!');
 expect(single.options[single.answers[0]]).toBe('Hello, World!\n');
 expect(result.practice.verification.checks.some(check=>check.tests.some(test=>test.stdout.includes('Hello, World!')))).toBe(true);
});

it('keeps the first Python script outcome from being renamed by free-form model lesson titles',async()=>{
 const {model,execute}=fixture();
 const context={groundedTopic:'text-output-v1',lessonTransport:'grounded-v1',intent:'curriculum-material',lessonFormat:'activities-v2',runtimeLanguage:'python',learningRequest:{...learningRequest,level:'beginner'},
  node:{title:'Первый Python-скрипт',outcome:'Запуск первого Python-скрипта',prerequisites:[]}};
 const result=await generateGroundedLesson(context,{respond:async request=>{
  if(request.groundedEligibility)return {outputOnly:true};
  if(request.groundedOutline)return {title:'Программирование на Python',messages:['Пиши код','Запусти программу','Сохрани файл','Добавь цикл','Создай функцию','Добавь условие']};
  return model.respond(request);
 }},execute,AbortSignal.timeout(5000));
 expect(result.title).toBe('Первый запуск Python-скрипта');
});

it('accepts genuine question stems and rejects a mere lesson objective',()=>{
 expect(groundedQuestionStem('single','Вывести текст на экран')).toBe(false);
 expect(groundedQuestionStem('single','Какой полный вывод?')).toBe(true);
 expect(groundedQuestionStem('multiple','Which lines occur in the output?')).toBe(true);
 expect(groundedQuestionStem('find','Какой фрагмент не соответствует ожидаемому выводу?')).toBe(true);
});
it('rejects leaked foreign prose but preserves exact executed Unicode literals',()=>{
 expect(groundedProseHasForeignScript({body:'Это是最 basic вывод'},{actualOutput:'Ready\n'})).toBe(true);
 expect(groundedProseHasForeignScript({body:'Программа печатает «你好»'},{actualOutput:'你好\n'})).toBe(false);
 expect(groundedProseHasForeignScript({body:'<think>hidden</think>'},{})).toBe(true);
});
it('replaces a standalone theory question with an explanation grounded in the example',async()=>{
 const {model,execute}=fixture();
 let corrected=0;
 const provider={respond:async request=>{
  const result=await model.respond(request);
  if(request.groundedFragment?.role==='application'){
   if(request.groundedFragment.correction==='prose-only')corrected++;
   else result.body='Как запустить программу и создать переменную в Python?';
  }
  return result;
 }};
 const result=await generateGroundedLesson(context,provider,execute,AbortSignal.timeout(1000));
 expect(corrected).toBe(1);
 expect(result.sections[1].body).toBe(narrative.application.body);
});
it('rewrites mixed-script prose once and never substitutes prepared theory',async()=>{
 const {model,execute}=fixture();let corrected=false;
 const provider={respond:async request=>{const response=await model.respond(request);if(request.groundedFragment?.role==='overview'){if(request.groundedFragment.correction==='locale-only')corrected=true;else response.explanation='Это是最 basic вывод';}return response;}};
 const result=await generateGroundedLesson(context,provider,execute,AbortSignal.timeout(1000));expect(corrected).toBe(true);expect(result.sections[0].explanation).toBe(narrative.overview.explanation);
});
it('stops when a language correction still returns foreign-script explanation',async()=>{
 const {model,execute}=fixture();let requests=0;
 const provider={respond:async request=>{const response=await model.respond(request);if(request.groundedFragment?.role==='overview'){requests++;response.explanation='这是错误的说明';}return response;}};
 await expect(generateGroundedLesson(context,provider,execute,AbortSignal.timeout(1000))).rejects.toThrow('unsupported scripts');expect(requests).toBe(2);
});

it('rejects mixed Cyrillic-Latin prose words without rejecting separate technical terms',()=>{
 expect(groundedProseHasForeignScript({title:'Печать на конsole'},{})).toBe(true);
 expect(groundedProseHasForeignScript({body:'Метод console.log выводит текст в JavaScript'},{})).toBe(false);
 expect(groundedProseHasForeignScript({body:'Python-программа печатает строку'},{})).toBe(false);
});
it('preserves exact mixed-script program outputs supplied as verified facts',()=>{
 expect(groundedProseHasForeignScript({body:'Выводит «конsole»'},{actualOutput:'конsole\n'})).toBe(false);
});

it('publishes a second compiled Python lesson without reusing verified examples from the first',async()=>{
 const phrases=['Сегодня отличный солнечный день','Книга лежит на подоконнике','Завтра будет хорошая погода','Вечером идём гулять','На столе горячий чай','Приехал первый поезд','Рядом растёт высокая сосна'];
 const respond=vi.fn(async()=>({title:'Первый запуск',messages:phrases}));
 const execute=pythonLessonCheck(),signal=AbortSignal.timeout(15000);
 const firstContext={...context,groundedLiteralOutput:true,pythonSkill:'script',
  node:{title:'Первый Python-скрипт',outcome:'Создать и запустить первую программу на Python',prerequisites:[]}};
 const first=await generateGroundedLesson(firstContext,{respond},execute,signal);
 expect(first.sections.every(section=>section.example.length>30)).toBe(true);
 const history=[{title:first.title,examples:first.sections.map(section=>section.example),
  explanations:first.sections.map(section=>section.body),prompts:first.activitySet.items.map(item=>item.prompt)}];
 const before=structuredClone(history);
 const second=await generateGroundedLesson({...firstContext,pythonSkill:'output',
  node:{title:'Вывод строк',outcome:'Выводить несколько текстовых строк в консоль',prerequisites:['first']},
  recentMaterials:history},{respond},execute,signal);
 expect(history).toEqual(before);
 expect(respond).toHaveBeenCalledTimes(2);
 expect(second.sections.every(section=>!history[0].examples.includes(section.example))).toBe(true);
 expect(second.practice.verification.checks).toHaveLength(2);
},18000);

it('does not change an explicit output objective when its only first example already appeared',async()=>{
 const fixed='Синяя книга лежит на столе';
 const drafts={title:'Печать',messages:['Первая страница','Тёплый чай','Тихая улица']};
 const respond=vi.fn(async()=>drafts),execute=vi.fn();
 const previous='print('+JSON.stringify(fixed)+')';
 await expect(generateGroundedLesson({...context,groundedLiteralOutput:true,pythonSkill:'output',
  node:{title:'Вывод строки',outcome:'Вывести «'+fixed+'»',prerequisites:['first']},
  recentMaterials:[{title:'До этого',examples:[previous],prompts:[]}]},{respond},execute,AbortSignal.timeout(4000))).rejects.toThrow('повторила пример');
 expect(respond).toHaveBeenCalledTimes(2);
 expect(execute).not.toHaveBeenCalled();
});

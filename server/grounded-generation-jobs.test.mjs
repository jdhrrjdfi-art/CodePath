import {expect,it,vi} from 'vitest';
import {randomUUID,createHash} from 'node:crypto';
import {GenerationJobs} from './generation-jobs.mjs';
import {loadLocalPythonCheck} from './local-lesson-check.mjs';
import {generateNodeEventLesson,nodeEventLessonField} from './node-event-lesson.mjs';
import {activityComparisonKey} from '../src/content/dynamic-guidance.mjs';
import {spawnSync} from 'node:child_process';
import {runtimePracticeFiles,validateRuntimeExercise} from '../src/content/runtime-practice.mjs';
const context={intent:'curriculum-material',lessonFormat:'activities-v2',runtimeLanguage:'python',learningRequest:{subject:{kind:'language',key:'python',title:'Python'},locale:'ru',goal:'Learn',level:'beginner',style:'examples'},node:{id:'first',title:'Первая программа',outcome:'Вывод текста',prerequisites:[]},prerequisiteTopics:[]};
function fixture(){
 const outputs=new Map(),records=new Map(),messages=['Book open','First page','Last page','Book closed'];
 const provider={kind:'local',engine:'embedded',respond:vi.fn(async request=>{
  if(request.groundedEligibility)return {outputOnly:true};
  if(request.groundedOutline)return {title:'Вывод сообщений',messages};
  if(request.sourceDraft){const code=request.sourceDraft.targetStdout.slice(0,-1).split('\n').map(line=>'print('+JSON.stringify(line)+')').join('\n');outputs.set(code,request.sourceDraft.targetStdout);return {code};}
  if(request.groundedFragment){const role=request.groundedFragment.role;return ['overview','application'].includes(role)?{title:'Пример '+role,body:role==='overview'?'Программа выводит одно сообщение':'Две команды выводят две строки',explanation:'Команды выполняются по порядку'}:{title:'Проверка '+role,prompt:{single:'Какой полный вывод программы?',multiple:'Какие строки выведет программа?',find:'Какой фрагмент не совпадает с ожидаемым выводом?'}[role],explanation:'Сравни фактический вывод с ожидаемым'};}
  throw new Error('Unexpected monolithic request');
 })};
 const execution={create:vi.fn(async(owner,input)=>{const id=randomUUID(),receipt='a'.repeat(72);records.set(id,{owner,receipt,result:{status:'success',stdout:outputs.get(input.files[input.entry])??'2\n',stderr:'',exitCode:0}});return {id,receipt};}),read:async(owner,id,receipt)=>{const record=records.get(id);if(!record||record.owner!==owner||record.receipt!==receipt)throw new Error('Wrong execution owner');return {state:'completed',result:record.result};},cancel:vi.fn()};
 const release=vi.fn(),jobs=new GenerationJobs({provider,execution,acquire:()=>release,timeoutMs:2000});
 return {provider,execution,release,jobs,messages};
}
async function finish(jobs,id,owner){await expect.poll(()=>jobs.get(id,owner).state).toMatch(/generated|failed|cancelled/);return jobs.get(id,owner);}
it('publishes a native output lesson through the real job coordinator with execution-bound content and all five forms',async()=>{
 const {jobs,provider,execution,release,messages}=fixture(),id=randomUUID(),owner=randomUUID();
 try{jobs.create(id,owner,context);const job=await finish(jobs,id,owner);expect(job.state).toBe('generated');
  const {content,executionValidation}=job.result;
  expect(content.activitySet.items.map(item=>item.kind)).toEqual(['single-choice','multiple-choice','find-error','repair-code','write-code']);
  const multiple=content.activitySet.items.find(item=>item.kind==='multiple-choice');
  expect(new Set(multiple.answers.map(index=>multiple.options[index]))).toEqual(new Set(messages.slice(1,3)));
  expect(executionValidation.contentSha256).toBe(createHash('sha256').update(JSON.stringify(content)).digest('hex'));
  expect(execution.create).toHaveBeenCalled();expect(provider.respond.mock.calls[0][0].groundedEligibility).toBe(true);expect(release).toHaveBeenCalledTimes(1);
 }finally{jobs.dispose();}
});
it('does not silently turn a variables lesson into a literal-output lesson',async()=>{
 const {jobs,provider}=fixture(),id=randomUUID(),owner=randomUUID();
 try{provider.respond.mockResolvedValue({});jobs.create(id,owner,{...context,node:{...context.node,outcome:'Вывод значения переменной'}});await finish(jobs,id,owner);
  expect(provider.respond).toHaveBeenCalledTimes(1);expect(provider.respond.mock.calls[0][0].classifyPython).toBe(true);
  expect(jobs.get(id,owner).state).toBe('failed');expect(jobs.get(id,owner).result).toBeUndefined();
 }finally{jobs.dispose();}
});
it('quota failure during route selection never starts another producer or publishes prepared content',async()=>{
 const {jobs,provider,execution}=fixture(),id=randomUUID(),owner=randomUUID();
 try{provider.respond.mockRejectedValue(Object.assign(new Error('Quota'),{code:'PROVIDER_QUOTA'}));jobs.create(id,owner,context);const job=await finish(jobs,id,owner);
  expect(job.error).toContain('Квота');expect(job.result).toBeUndefined();expect(provider.respond).toHaveBeenCalledTimes(1);expect(execution.create).not.toHaveBeenCalled();
 }finally{jobs.dispose();}
});
it.each(['plan','route','source'])('keeps an unavailable model distinct from invalid teaching content at %s',async stage=>{
 const {jobs,provider,release}=fixture(),original=provider.respond.getMockImplementation(),id=randomUUID(),owner=randomUUID();
 provider.respond.mockImplementation((request,signal)=>stage==='plan'||stage==='route'&&request.groundedEligibility||stage==='source'&&request.sourceDraft?Promise.reject(new Error('Controlled model unavailable')):original(request,signal));
 try{jobs.create(id,owner,stage==='plan'?{...context,intent:'curriculum-plan'}:context);const job=await finish(jobs,id,owner);
  expect(job.state).toBe('failed');expect(job.error).toContain('Модель не ответила');expect(job.error).not.toContain('ИИ ответил');expect(job.result).toBeUndefined();expect(release).toHaveBeenCalledTimes(1);
 }finally{jobs.dispose();}
});
it('cancellation reaches a pending source request and prevents a late generated lesson',async()=>{
 const {jobs,provider,release}=fixture(),original=provider.respond.getMockImplementation(),id=randomUUID(),owner=randomUUID();let sourceStarted=false,aborted=false;
 provider.respond.mockImplementation((request,signal)=>request.sourceDraft?new Promise((_resolve,reject)=>{sourceStarted=true;signal.addEventListener('abort',()=>{aborted=true;reject(new Error('Stopped'));},{once:true});}):original(request,signal));
 try{jobs.create(id,owner,context);await expect.poll(()=>sourceStarted).toBe(true);jobs.cancel(id,owner);await expect.poll(()=>aborted).toBe(true);await expect.poll(()=>release.mock.calls.length).toBe(1);expect(jobs.get(id,owner).state).toBe('cancelled');expect(jobs.get(id,owner).result).toBeUndefined();}finally{jobs.dispose();}
});

it('continues a guided Node.js event lesson with distinct theory on the same event type',async()=>{
 const firstContext={...context,runtimeLanguage:'javascript',learningRequest:{...context.learningRequest,
  subject:{kind:'language',key:'javascript',title:'JavaScript'},goal:'Передать объект события с полем type'}};
 const browserContext={...firstContext,learningRequest:{...firstContext.learningRequest,goal:'Изучаю события браузера и DOM'},
  node:{id:'browser-events',title:'События и обработчики',outcome:'Вывод результата события',prerequisites:['dom']}};
 expect(nodeEventLessonField(browserContext)).toBe('type');
 const execute=async input=>{
  const answer=input.files['answer.js'];
  const fixture=answer===undefined?'':`const fsFixture = require('node:fs');
const readOriginal = fsFixture.readFileSync;
fsFixture.readFileSync = (name, ...args) => name === 0 ? readOriginal(name, ...args) : ${JSON.stringify(answer)};
`;
  const result=spawnSync(process.execPath,['-e',fixture+input.files['main.js']],{encoding:'utf8',windowsHide:true,timeout:3000,input:input.stdin});
  if(result.error)throw result.error;
  return {status:result.status===0?'success':'error',stdout:result.stdout,stderr:result.stderr};
 };
 const signal=AbortSignal.timeout(10000);
 const domContext={...browserContext,node:{id:'browser-dom',title:'Примеры работы с DOM',outcome:'Вывод текста в консоль',prerequisites:[]}};
 expect(nodeEventLessonField(domContext)).toBe('target-id');
 const domLesson=await generateNodeEventLesson(domContext,{respond:async()=>({
  title:'Идентификатор DOM-цели',objectNote:'В обработчике обычное свойство target содержит объект элемента; его id отличает цель события.',
  functionName:'getTargetId',bodyLines:['return event.target.id;'],brokenBodyLines:['return event.id;'],
 })},execute,signal,'target-id');
 expect(domLesson.activitySet.items.map(item=>item.kind)).toEqual(['single-choice','multiple-choice','find-error','repair-code','write-code']);
 expect(domLesson.sections.some(section=>section.example.includes('event.target.id'))).toBe(true);
 expect(domLesson.practice.verification.checks).toHaveLength(2);
 const first=await generateNodeEventLesson(firstContext,{respond:async()=>({
  title:'Тип объекта события',objectNote:'Поле type содержит название события.',
  functionName:'getType',bodyLines:['return event.type;'],brokenBodyLines:['return event.name;'],
 })},execute,signal,'type');
 const summarize=content=>({title:content.title,examples:content.sections.map(section=>section.example),
  explanations:content.sections.map(section=>section.body),prompts:content.activitySet.items.map(item=>item.prompt),
  activityKeys:content.activitySet.items.map(activityComparisonKey)});
 const recentMaterials=[summarize(first)];
 const next=await generateNodeEventLesson({...firstContext,recentMaterials},{respond:async()=>({
  title:'Данные объекта события',objectNote:'Свойство target.id содержит имя элемента.',
  functionName:'getId',bodyLines:['return event.target.id;'],brokenBodyLines:['return event.id;'],
 })},execute,signal,'target-id');
 expect(next.sections[1].body).toContain('Меняется только id внутри target');
 expect(next.activitySet.items).toHaveLength(5);
 const nextSummary=summarize(next);
 const conditional=await generateNodeEventLesson({...firstContext,recentMaterials:[...recentMaterials,nextSummary]},{respond:async()=>({
  title:'Выбор по типу события',objectNote:'Сравни тип события с ожидаемым типом.',
  functionName:'describeEvent',bodyLines:['return event.type === expectedType ? matchMessage : otherMessage;'],
  brokenBodyLines:['return event.type !== expectedType ? matchMessage : otherMessage;'],
 })},execute,signal,'type-check');
 expect(conditional.activitySet.items).toHaveLength(5);
 expect(conditional.practice.verification.checks.map(check=>check.tests[0].stdout)).toEqual([
  'Отправки пока нет\nФорма отправлена\n','Клавиша нажата\nНажатия пока нет\n',
 ]);

 const dispatchContext={...firstContext,node:{id:'dispatch',title:'Выбор функции обработки',
  outcome:'Выбирать функцию по типу события.',prerequisites:['conditional']},recentMaterials:[nextSummary,summarize(conditional)]};
 expect(nodeEventLessonField(dispatchContext)).toBe('handler-selection');
 const draft={title:'Выбор обработчика',objectNote:'Тип события указывает на функцию.',functionName:'selectHandler',
  bodyLines:['handlers[event.type]']};
 const dispatch=await generateNodeEventLesson(dispatchContext,{respond:async()=>draft},execute,signal,'handler-selection');
 expect(dispatch.practice.verification.checks.map(check=>check.tests[0].stdout)).toEqual([
  'Данные сохранены\nПоле закрыто\nТекст изменён\n','Ввод начат\nВвод завершён\nПоле выбрано\n',
 ]);
 const write=dispatch.practice.verification.checks.find(check=>check.activityId==='write-code');
 const test=write.tests[0];
 const runAnswer=source=>execute({files:runtimePracticeFiles('main.js',source,write.requirement),stdin:test.stdin});
 expect(await runAnswer('const handleEvent = ({type}, actions) => actions[type]();')).toMatchObject({status:'success',stdout:test.stdout});
 expect(await runAnswer('const handleEvent = ({type}, actions) => actions[type];')).toMatchObject({status:'error'});
 expect(await runAnswer('console.log('+JSON.stringify(test.stdout.trimEnd())+');')).toMatchObject({status:'error'});
 expect(await runAnswer('function handleEvent(event, handlers) { return handlers[event.type]; }')).toMatchObject({status:'error'});
 expect(()=>validateRuntimeExercise({...write,tests:[{...test,stdin:'{}'}]},[write.activityId])).toThrow('Invalid runtime test cases');
 await expect(generateNodeEventLesson(dispatchContext,{respond:async()=>({...draft,bodyLines:['return handlers.click;']})},
  execute,signal,'handler-selection')).rejects.toThrow('does not use the supplied event type');
},12000);

it('reports a daily provider limit once and releases the job',async()=>{
 const {dailyAllocationError,dailyLimit}=await import('../src/content/provider-limit.mjs');
 expect(dailyAllocationError({errors:[{code:4006}]})).toBe(true);
 expect(dailyAllocationError(new Error('AiError: you have used up your daily free allocation of 10,000 neurons'))).toBe(true);
 expect(dailyAllocationError({status:429,message:'Too many requests'})).toBe(false);
 const {jobs,provider,release}=fixture(),id=randomUUID(),owner=randomUUID();
 try{
  provider.respond.mockRejectedValue(Object.assign(new Error('Limit'),{code:'DAILY_ALLOCATION'}));
  jobs.create(id,owner,{...context,intent:'curriculum-plan'});
  const job=await finish(jobs,id,owner);
  expect(job.state).toBe('failed');expect(job.error).toBe(dailyLimit);
  expect(job.result).toBeUndefined();expect(provider.respond).toHaveBeenCalledTimes(1);expect(release).toHaveBeenCalledTimes(1);
 }finally{jobs.dispose();}
});

it('does not publish a native Python lesson if its local proof checker is not set up',async()=>{
 const provider={kind:'local',engine:'embedded',respond:vi.fn(async()=>({skill:'script'}))};
 const jobs=new GenerationJobs({provider,acquire:()=>()=>{},timeoutMs:1000});
 const id=randomUUID(),owner=randomUUID();
 try{
  jobs.create(id,owner,{...context,runtimeLanguage:undefined});
  const job=await finish(jobs,id,owner);
  expect(job.state).toBe('failed');
  expect(job.error).toContain('Исполнитель сейчас недоступен');
  expect(job).not.toHaveProperty('result');
  expect(provider.respond).toHaveBeenCalledTimes(1);
 }finally{jobs.dispose();}
});

it.each([false,true])('prepares a paraphrased first script without an available Python executor (configured=%s) and keeps the browser preflight mandatory',async configured=>{
 const id=randomUUID(),owner=randomUUID();
 let work;
 const provider={kind:'local',engine:'embedded',respond:vi.fn(async request=>{
  if(request.classifyPython)return {skill:'script'};
  if(request.groundedOutline)return {title:'Первый запуск',messages:['Идёт снег','Зима близко','Вечер в парке','Тёплый чай','Часы идут','Море спит','Утро в горах']};
  throw new Error('Unexpected request');
 })};
 const execution=configured?{create:vi.fn()}:null;
 const jobs=new GenerationJobs({provider,execution,loadLocalPythonCheck,acquire:()=>()=>{},timeoutMs:20000,hold:promise=>{work=promise;}});
 try{
  jobs.create(id,owner,{...context,runtimeLanguage:undefined,node:{...context.node,title:'Первый шаг в Python',outcome:'Создать и запустить первую программу на Python'}});
  await work;
  const job=jobs.get(id,owner);
  expect(job.state).toBe('generated');
  expect(job.result.content.practice.verification.checks).toHaveLength(2);
  const {items}=job.result.content.activitySet;
  expect(items).toHaveLength(5);
  const [single,multiple,find,repair]=items;
  expect(single.options[single.answers[0]]).toBe('Запустить main.py и посмотреть вывод');
  expect(multiple.answers.map(index=>multiple.options[index])).toEqual(expect.arrayContaining(['Повторно запустить изменённый файл','Сверить новый результат с ожидаемым']));
  expect(find.explanation).toContain('SyntaxError');
  expect(find.options[find.answers[0]]).not.toMatch(/\)$/u);
  expect(repair.prompt).toContain('Исправь порядок команд');
  const reference=job.result.content.practice.verification.checks[0].reference;
  expect(repair.starter).toBe(reference.split('\n').reverse().join('\n'));
  expect(job.result.executionValidation).toBeUndefined();
  if(execution)expect(execution.create).not.toHaveBeenCalled();
  expect(provider.respond).toHaveBeenCalledTimes(2);
 }finally{jobs.dispose();}
},25000);

import { listenForHttpTests } from './test-http.mjs';
import { afterEach, expect, it } from 'vitest';
import { createTutorServer } from './app.mjs';
import { activityMaterial, curriculum, learningRequest, material } from '../tests/dynamic-fixtures.mjs';
import { OpenAIProvider } from './provider.mjs';
import { LMStudioProvider } from './local-provider.mjs';
import { providerContext, providerSpecification } from './provider-contract.mjs';
import { validateCurriculum, validateGeneratedCurriculum } from '../src/content/dynamic-contract.mjs';
import {assertPlanGoalCoverage,compactCurriculumRequest,expandCompactCurriculum} from './compact-curriculum.mjs';
import {correctedCurriculum} from './generated-material.mjs';
const servers = [];
afterEach(async () => { for (const server of servers.splice(0)) await new Promise(resolve => server.close(resolve)); });
async function connect(provider, options = {}) {
  const server = createTutorServer({ provider, ...options }); servers.push(server);
  await listenForHttpTests(server);
  const base = 'http://127.0.0.1:' + server.address().port;
  const status = await (await fetch(base + '/api/tutor/status')).json();
  return body => fetch(base + '/api/tutor', { method: 'POST', headers: { Origin: 'http://127.0.0.1:5173', 'Content-Type': 'application/json', 'X-CodePath-Session': status.session }, body: JSON.stringify(body) });
}
const body = { intent: 'curriculum-plan', consent: true, question: 'Plan', languageId: 'dynamic', completedLessonIds: [], learningRequest, curriculum: null, nodeId: null, revisionNote: '' };
it('rejects knowledge-only subject outcomes and requests an observable replacement',async()=>{
  const subject={kind:'topic',key:'course:computer-science',title:'Основы информатики'};
  const plan=structuredClone(curriculum);
  plan.nodes[0].outcome='Понимание основного определения информатики';
  expect(()=>validateGeneratedCurriculum(plan,undefined,subject)).toThrow('не задаёт проверяемое действие');
  const context={intent:'curriculum-plan',planFormat:'ten-lessons-v1',learningRequest:{...learningRequest,subject,goal:'Логика, алгоритмы и устройство компьютера'}};
  let correction;
  await expect(correctedCurriculum(plan,context,{engine:'embedded',respond:async input=>{correction=input;return {}}},AbortSignal.timeout(1000))).rejects.toThrow();
  expect(correction.compactCurriculum).toBe(true);
  expect(correction.correction.reason).toContain('observable action');
  const repairSpec=compactCurriculumRequest(correction);
  expect(repairSpec.instructions).toContain('Предыдущий вариант плана не прошёл проверку');
  expect(repairSpec.data.correctionReason).toContain('observable action');
});
it('keeps algorithms and hardware when a computer science goal also mentions logic',async()=>{
 const subject={kind:'topic',key:'course:computer-science',title:'Основы информатики'};
 const context={intent:'curriculum-plan',planFormat:'ten-lessons-v1',learningRequest:{...learningRequest,subject,goal:'Логика, алгоритмы и устройство компьютера'}};
 const specification=compactCurriculumRequest(context);
 expect(specification.instructions).toContain('логику, алгоритмы и устройство компьютера');
 expect(specification.instructions).not.toContain('Учебная цель — логические задачи без программирования');
 const plan={title:'Логические задачи',summary:'План задач',modules:[{id:'module-one',parentId:null,title:'Логика'}],
  nodes:Array.from({length:10},(_,index)=>({id:'lesson-'+(index+1),moduleId:'module-one',title:'Логическая задача '+(index+1),
   outcome:'Вычислить результат логического выражения '+(index+1),prerequisites:index?['lesson-'+index]:[]}))};
 expect(()=>assertPlanGoalCoverage(plan,context.learningRequest)).toThrow('потеряла часть цели');
 let correction;
 await expect(correctedCurriculum(plan,context,{engine:'embedded',respond:async input=>{correction=input;return {}}},AbortSignal.timeout(1000))).rejects.toThrow();
 expect(correction.compactCurriculum).toBe(true);
});
it('rejects unavailable subject practice and programming that the learner did not select',()=>{
 const request={subject:{kind:'topic',key:'course:computer-science',title:'Основы информатики'},goal:'Логика, алгоритмы и устройство компьютера'};
 const plan={nodes:[
  {title:'Логика',outcome:'Сравнить логические высказывания'},
  {title:'Алгоритмы',outcome:'Записать алгоритм на псевдокоде'},
  {title:'Устройство компьютера',outcome:'Назвать основные компоненты компьютера'},
  {title:'Сборка',outcome:'Собрать модель компьютера из доступных компонентов'},
 ]};
 expect(()=>assertPlanGoalCoverage(plan,request)).toThrow('физическую сборку');
 plan.nodes[3].outcome='Создать простую программу, которая запрашивает данные пользователей';
 expect(()=>assertPlanGoalCoverage(plan,request)).toThrow('невыбранное программирование');
 plan.nodes[3].outcome='Объяснить, как функция сложить два числа вычисляет площадь прямоугольника';
 expect(()=>assertPlanGoalCoverage(plan,request)).toThrow('неверный арифметический пример');
 plan.nodes[3].outcome='Классифицировать задачи хранения и обработки данных';
 expect(()=>assertPlanGoalCoverage(plan,request)).not.toThrow();
});
it('asks the model for distinct named DOM and event steps and keeps their order',()=>{
  const context={intent:'curriculum-plan',planFormat:'ten-lessons-v1',learningRequest:{...learningRequest,
    subject:{kind:'language',key:'javascript',title:'JavaScript'},goal:'С нуля научиться обрабатывать DOM-события',locale:'ru'}};
  const steps=compactCurriculumRequest(context).schema.properties.lessons.properties;
  expect(Object.keys(steps)).toEqual(['eventType','eventData','nodeId','nodeText','eventTarget','typeCheck','chooseHandler','unknownType','multipleObjects','smallSimulation']);
  const outcomes=['Вызвать функцию с обычным объектом события и вывести type','Прочитать detail обычного объекта события',
    'Прочитать id обычного объекта узла','Изменить textContent обычного объекта узла','Прочитать target.id из обычного объекта события',
    'Сравнить type двух обычных объектов события','Выбрать обработчик по type из объекта функций','Обработать неизвестный type прямым вызовом',
    'Применить функцию к нескольким обычным объектам','Симулировать событие на обычном объекте и проверить ответ'];
  const lessons=Object.fromEntries(Object.keys(steps).map((step,index)=>[step,{title:'Шаг '+(index+1),outcome:outcomes[index]}]));
  const plan=expandCompactCurriculum({title:'DOM и события',summary:'Учебная программа с обычными объектами в Node.js',lessons},context);
  expect(plan.nodes.map(node=>node.outcome.startsWith(outcomes[Number(node.id.slice(7))-1]))).toEqual(Array(10).fill(true));
  expect(plan.nodes[0].outcome).toContain('В Node.js передать обычный объект с type');
  expect(plan.nodes[3].outcome).toContain('textContent обычного объекта');
  expect(()=>expandCompactCurriculum({...plan,lessons:{...lessons,nodeText:{title:'Шаг 4',outcome:'Вывести число'}}},context)).toThrow('named skill');
});
it.each([['JS', 'ru', 'сохрани её'], ['TypeScript', 'en', 'keep that goal']])('grounds %s course planning in the console while retaining a browser goal', (title, locale, keepGoal) => {
  const context = {
    intent: 'curriculum-plan',
    planFormat: 'ten-lessons-v1',
    learningRequest: { ...learningRequest, locale, subject: { kind: 'language', key: title.toLowerCase(), title } },
  };
  const { instructions, schema } = providerSpecification(context);
  expect(instructions).toContain('Node.js');
  expect(instructions).toContain(keepGoal);
  expect(instructions).toMatch(/прямо|directly/);
  expect(instructions).toMatch(/textContent/);
  expect(instructions).toMatch(/DOM, window, document/);
  expect(instructions).toMatch(/грамматически правильно|grammatically correct/);
  expect(providerSpecification({ ...context, intent: 'curriculum-material', lessonFormat: 'activities-v2' }).instructions).toContain('Node.js');
  expect(schema.properties.nodes).toMatchObject({ minItems: 10, maxItems: 10 });
  expect(providerSpecification({ ...context, learningRequest }).instructions).not.toContain('Node.js');
});
it('keeps DOM and event concepts in Node.js plan outcomes',()=>{
  const subject={kind:'language',key:'javascript',title:'JavaScript'};
  const plan=structuredClone(curriculum);
  plan.nodes[0].title='Примеры работы с DOM';
  plan.nodes[0].outcome='Вывод текста в консоль';
  expect(()=>validateGeneratedCurriculum(plan,undefined,subject)).toThrow('потерял тему DOM');
  plan.nodes[0].outcome='Прочитать textContent обычного объекта узла и вывести значение в Node.js';
  expect(()=>validateGeneratedCurriculum(plan,undefined,subject)).not.toThrow();
  plan.nodes[0].title='События и обработчики';
  plan.nodes[0].outcome='Вывод результата события';
  expect(()=>validateGeneratedCurriculum(plan,undefined,subject)).toThrow('потерял тему DOM');
  plan.nodes[0].outcome='Прочитать type объекта события и вывести тип в Node.js';
  expect(()=>validateGeneratedCurriculum(plan,undefined,subject)).not.toThrow();
});
it('rejects browser API outcomes for new Node.js plans but keeps browser context and old plans readable', async () => {
  const subject = { kind: 'language', key: 'javascript', title: 'JavaScript' };
  const output = structuredClone(curriculum);
  const send = await connect({ kind: 'local', respond: async () => output });
  const input = { ...body, learningRequest: { ...learningRequest, subject } };
  output.nodes[0].title = 'События браузера';
  output.nodes[0].outcome = 'Найди кнопку через document.querySelector и обработай клик.';
  expect(() => validateCurriculum(output)).not.toThrow();
  expect((await send(input)).status).toBe(502);
  for (const outcome of [
    'Создание события в браузере и вывод его типа в консоли.',
    'Передать браузерное событие в функцию и вернуть его type.',
    'Обработка клика по элементу и вывод типа события в консоли.',
    "Обработка события 'submit' формы и вывод типа события в консоли.",
    'Create an event in the browser and print its type.',
    'Handle clicking a button and print the event type.',
    'Сгенерировать простое событие с определённым типом и передать его в функцию.',
    'Написать функцию, которая вызывается при возникновении события и выводит его тип.',
    'Ученик может получить и изменить id узла в DOM.',
    'Ученик может добавить несколько обработчиков на один элемент.',
    'Создать элемент DOM и привязать обработчик события click к нему.',
    'Создать форму и обработчик события submit, который выводит данные формы в консоль.',
    'Создать элемент и обработчик события mouseover, который меняет его стиль при наведении.',
    'Создать элемент input и обработчик события change, который выводит значение в консоль.',
    'Создать элемент и обработчик события error, который выводит ошибку в консоль.',
  ]) {
    const candidate = structuredClone(output);
    candidate.nodes[0].outcome = outcome;
    candidate.nodes.slice(1).forEach(node => { node.outcome = 'Выведи значение в консоль.'; });
    expect(() => validateGeneratedCurriculum(candidate, undefined, subject)).toThrow('требует браузерный API');
  }
  for (const outcome of [
    'Имитируй клик по элементу обычным объектом и передай его функции в Node.js.',
    'Передай обычный объект события кнопки в функцию и выведи его type в Node.js.',
    'Создай обычный объект события с type и вызови функцию напрямую в Node.js.',
    'Симулируй событие обычным объектом и проверь результат прямого вызова обработчика.',
  ]) {
    const candidate = structuredClone(output);
    candidate.nodes[0].outcome = outcome;
    candidate.nodes.slice(1).forEach(node => { node.outcome = 'Выведи значение в консоль.'; });
    expect(() => validateGeneratedCurriculum(candidate, undefined, subject)).not.toThrow();
  }
  output.nodes[0].outcome = 'Напиши функцию, которая получает объект события и печатает его тип в Node.js.';
  expect((await send(input)).status).toBe(200);
  output.nodes[0].outcome = 'Выведи тип события в конsole.';
  expect((await send(input)).status).toBe(502);
  output.nodes[0].outcome = 'Обработай клик через addEventListener.';
  let requests = 0;
  const sendWithCorrection = await connect({ kind: 'local', respond: async context => {
    requests++;
    if (!context.correction) return output;
    expect(providerSpecification(context).instructions).toContain('browser-only API');
    const corrected = structuredClone(output);
    corrected.nodes[0].outcome = 'Напиши функцию, которая по объекту события определяет его тип.';
    return corrected;
  } });
  expect((await sendWithCorrection(input)).status).toBe(200);
  expect(requests).toBe(2);
});
it('repairs repeated titles or outcomes once in a new ten-lesson plan without changing saved curricula', async()=>{
  const correct=structuredClone(curriculum);
  correct.modules=correct.modules.slice(0,1);
  const moduleId=correct.modules[0].id;
  correct.nodes=Array.from({length:10},(_,index)=>({id:'lesson-'+index,moduleId,title:'Тема '+index,outcome:'Результат '+index,prerequisites:index?['lesson-'+(index-1)]:[]}));
  const repeated=structuredClone(correct);
  repeated.nodes[1].title='  ТЕМА   0. ';
  expect(()=>validateGeneratedCurriculum(repeated,'ten-lessons-v1')).toThrow('повторяются');
  expect(()=>validateCurriculum(repeated)).not.toThrow();
  repeated.nodes[1].title=correct.nodes[1].title;
  repeated.nodes[1].outcome=correct.nodes[0].outcome;
  let calls=0;
  const send=await connect({kind:'local',respond:async context=>{
    calls++;
    if(!context.correction)return repeated;
    expect(providerSpecification(context).instructions).toContain('repeated lesson titles or outcomes');
    return correct;
  }});
  expect((await send({...body,planFormat:'ten-lessons-v1'})).status).toBe(200);
  expect(calls).toBe(2);
});

it('requests a progression when a new module has only independent topics',async()=>{
  const flat={title:'Программа',summary:'Самостоятельные темы',modules:[{id:'first',parentId:null,title:'Модуль'}],
    nodes:Array.from({length:10},(_,index)=>({id:'lesson-'+index,moduleId:'first',title:'Тема '+index,outcome:'Результат '+index,prerequisites:[]}))};
  const branches=structuredClone(flat);
  for(const [index,node] of branches.nodes.entries())if(index%5!==0)node.prerequisites=['lesson-'+(index-1)];
  expect(()=>validateGeneratedCurriculum(flat,'ten-lessons-v1')).toThrow('не связаны предпосылками');
  expect(validateCurriculum(flat)).toEqual(flat);
  expect(validateGeneratedCurriculum(branches,'ten-lessons-v1')).toEqual(branches);
  let calls=0;
  const send=await connect({kind:'local',respond:async context=>{
    calls++;
    if(!context.correction)return flat;
    expect(providerSpecification(context).instructions).toContain('previous module was a flat list');
    return branches;
  }});
  expect((await send({...body,planFormat:'ten-lessons-v1'})).status).toBe(200);
  expect(calls).toBe(2);
});
it('sends compact prior-topic metadata while retaining complete independent repetition checks outside the model request', async () => {
  const recentMaterials = [{ title: 'Prior printing topic', examples: ['print("private-old-example")'], prompts: ['old question'], explanations: ['old paragraph'], outputLines: ['Earlier output'] }];
  const context = { intent: 'curriculum-material', learningRequest, recentMaterials, node: curriculum.nodes[0], studyFacts: { version: 1, topics: [] } };
  const input = providerContext(context);
  expect(input.recentMaterials).toEqual([{ title: recentMaterials[0].title, outputLines: ['Earlier output'] }]);
  expect(input.studyFacts).toBe(context.studyFacts);
  expect(context.recentMaterials[0].explanations).toEqual(['old paragraph']);
  for (const provider of [new LMStudioProvider({ model: 'controlled', fetchImpl: async (_url, init) => {
    const payload = JSON.parse(init.body); expect(JSON.parse(payload.messages[1].content).recentMaterials).toEqual(input.recentMaterials);
    return new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(material) } }] }), { headers: { 'Content-Type': 'application/json' } });
  } }), new OpenAIProvider({ apiKey: 'placeholder', model: 'controlled', fetchImpl: async (_url, init) => {
    const payload = JSON.parse(init.body); expect(JSON.parse(payload.input[0].content).recentMaterials).toEqual(input.recentMaterials);
    return new Response(JSON.stringify({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(material) }] }] }), { headers: { 'Content-Type': 'application/json' } });
  } })]) await provider.respond(context, new AbortController().signal);
});
it('normalizes the nested numeric wire format and rejects ambiguous duplicate activity sets', async () => {
  const generated = activityMaterial();
  const nested = { ...generated, practice: { kind: 'python-function', parameters: ['width', 'height'], expression: 'width * height', hints: material.practice.hints, activitySet: generated.activitySet } };
  delete nested.activitySet;
  let output = { lesson: nested };
  const send = await connect({ kind: 'local', respond: async () => output });
  const request = { ...body, intent: 'curriculum-material', curriculum, nodeId: 'rectangle-area', lessonFormat: 'activities-v1' };
  const response = await send(request);
  expect(response.status).toBe(200);
  const saved = (await response.json()).content;
  expect(saved.practice.kind).toBe('python-formula-v1');
  expect(saved.activitySet.items).toHaveLength(generated.activitySet.items.length);
  expect(saved.practice).not.toHaveProperty('activitySet');
  output = { lesson: { ...nested, activitySet: generated.activitySet } };
  expect((await send(request)).status).toBe(502);
});
it('requires 5-10 activities for the new format, accepts old materials only for old requests, and bounds adaptive facts', async () => {
  let output = material;
  const contexts = [];
  const send = await connect({ kind: 'cloud', respond: async context => { contexts.push(context); return output; } });
  const input = { ...body, intent: 'curriculum-material', curriculum, nodeId: 'rectangle-area', lessonFormat: 'activities-v1' };
  expect((await send(input)).status).toBe(502);
  output = activityMaterial();
  expect((await send({ ...input, studyFacts: { version: 1, topics: [] } })).status).toBe(200);
  expect(contexts.at(-1).studyFacts).toEqual({ version: 1, topics: [] });
  const adaptiveFacts = { version: 1, topics: [{ nodeId: 'rectangle-area', title: 'Площадь', attempts: 2, passed: 1, independent: 1, assisted: 0, quizMistakes: 1, errors: [], helpUsed: true, taskAttempts: 6, hintUses: 1, solutionViews: 1, activityKinds: [{ kind: 'single-choice', attempts: 2, passed: 1, assistedAttempts: 2 }] }] };
  expect((await send({ ...input, studyFacts: adaptiveFacts })).status).toBe(200);
  expect(contexts.at(-1).studyFacts).toEqual(adaptiveFacts);
  expect((await send({ ...input, studyFacts: { ...adaptiveFacts, topics: [{ ...adaptiveFacts.topics[0], activityKinds: [{ kind: 'admin', attempts: 1, passed: 0, assistedAttempts: 0 }] }] } })).status).toBe(400);
  expect((await send({ ...input, studyFacts: { version: 1, topics: [], code: 'private' } })).status).toBe(400);
});
it('explains an actual dynamic exercise through the existing tutor contract without inventing a registered course', async () => {
  const contexts = [];
  const send = await connect({ kind: 'cloud', respond: async context => { contexts.push(context); return { text: 'Функция вернула сумму, а проверка ждёт произведение. Проверь операцию над сторонами.', recommendations: [] }; } });
  const help = { consent: true, intent: 'help', question: 'Объясни ошибку', languageId: 'dynamic', completedLessonIds: [], dynamicStudy: { subject: learningRequest.subject, nodeId: 'rectangle-area', title: 'Площадь' }, exercise: { lessonId: 'rectangle-area', exerciseId: 'repair-area', task: 'Вернуть площадь', code: 'def solve(width, height): return width + height', stdout: '', error: '', checks: [{ id: 'case-1', passed: false, message: 'Вход 1, 2; ожидалось 2; вернулось 3' }] } };
  expect((await send(help)).status).toBe(200);
  expect(contexts[0].dynamicStudy.nodeId).toBe('rectangle-area'); expect(contexts[0].eligible).toEqual([]);
  expect((await send({ ...help, consent: false })).status).toBe(400);
  expect((await send({ ...help, exercise: { ...help.exercise, lessonId: 'another-topic' } })).status).toBe(400);
  expect((await send({ ...help, dynamicStudy: { ...help.dynamicStudy, unrecognizedField: true } })).status).toBe(400);
  expect(contexts).toHaveLength(1);
});
it('generates unregistered curricula and on-demand content through the protected real HTTP contract', async () => {
  const contexts = [];
  const send = await connect({ kind: 'local', respond: async context => { contexts.push(context); return context.intent === 'curriculum-plan' ? curriculum : material; } });
  const plan = await send(body); expect(plan.status).toBe(200); expect((await plan.json()).content).toEqual(curriculum);
  const lesson = await send({ ...body, intent: 'curriculum-material', curriculum, nodeId: 'rectangle-area' });
  expect(lesson.status).toBe(200); expect((await lesson.json()).content).toEqual(material);
  expect(contexts[1].node.id).toBe('rectangle-area'); expect(contexts[1].previousCurriculum).toBe(null);
  expect(contexts[1]).not.toHaveProperty('profile');
});
it('normalizes a constrained model formula before exposing the unchanged persisted/API contract', async () => {
  const wire = { ...material, practice: { kind: 'python-function', parameters: material.practice.parameters, hints: material.practice.hints, expression: 'height * width' } };
  const send = await connect({ kind: 'local', respond: async () => wire });
  const response = await send({ ...body, intent: 'curriculum-material', curriculum, nodeId: 'rectangle-area' });
  expect(response.status).toBe(200);
  const output = (await response.json()).content;
  expect(output.practice.kind).toBe('python-formula-v1'); expect(output.practice.expression.op).toBe('multiply');
  expect(output.practice.expression.left.value).toBe(1); expect(wire.practice.expression).toBe('height * width');
});
it('rejects consent bypass, unknown fields, bad references, false credits and unsupported runtimes', async () => {
  let calls = 0, output = curriculum;
  const send = await connect({ kind: 'local', respond: async () => { calls++; return output; } });
  for (const input of [{ ...body, consent: false }, { ...body, extra: 'secret' }, { ...body, intent: 'curriculum-material', curriculum, nodeId: 'missing' }]) expect((await send(input)).status).toBe(400);
  expect(calls).toBe(0);
  output = { ...curriculum, passed: true }; expect((await send(body)).status).toBe(502);
  output = material; expect((await send({ ...body, intent: 'curriculum-material', curriculum, nodeId: 'rectangle-area', learningRequest: { ...learningRequest, subject: { kind: 'language', key: 'cpp', title: 'C++' } } })).status).toBe(502);
});
it('fails closed without a model, on timeout, invalid output and shared request limits', async () => {
  const none = await connect(null); expect((await none(body)).status).toBe(403);
  const timeout = await connect({ kind: 'local', respond: async () => new Promise(() => {}) }, { generationTimeoutMs: 10 });
  expect((await timeout(body)).status).toBe(502);
  const limited = await connect({ kind: 'local', respond: async () => curriculum }, { hourlyLimit: 1 });
  expect((await limited(body)).status).toBe(200); expect((await limited(body)).status).toBe(429);
});
it('both real adapters request a bounded curriculum/material JSON schema without tools or automatic retries', async () => {
  for (const kind of ['local', 'cloud']) {
    const calls = [];
    const fetchImpl = async (url, init) => { calls.push({ url, body: JSON.parse(init.body) }); return new Response(JSON.stringify(kind === 'local' ? { choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(curriculum) } }] } : { status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(curriculum) }] }] }), { headers: { 'Content-Type': 'application/json' } }); };
    const provider = kind === 'local' ? new LMStudioProvider({ model: 'controlled-test', fetchImpl }) : new OpenAIProvider({ apiKey: 'placeholder', model: 'controlled-test', fetchImpl });
    await provider.respond({ intent: 'curriculum-plan', learningRequest }, new AbortController().signal);
    expect(calls).toHaveLength(1);
    const payload = calls[0].body;
    expect(kind === 'local' ? payload.max_tokens : payload.max_output_tokens).toBe(5000);
    const schema = kind === 'local' ? payload.response_format.json_schema.schema : payload.text.format.schema;
    expect(schema.properties.modules).toMatchObject({ minItems: 1, maxItems: 2 });
    expect(schema.properties.nodes).toMatchObject({ minItems: 10, maxItems: 20 });
    expect(schema.properties.nodes.items.properties.outcome).toMatchObject({ minLength: 1, maxLength: 400 });
    expect(payload).not.toHaveProperty('tools');
    expect(JSON.stringify(payload)).toContain('modules'); expect(JSON.stringify(payload)).toContain('НЕДОВЕРЕННЫЕ'.toLowerCase());
  }
});

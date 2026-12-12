import { expect, it } from 'vitest';
import { activityMaterial, curriculum, learningRequest, material } from '../tests/dynamic-fixtures.mjs';
import { assertNodeBrowserGoalPractice,assertRepairNeedsChange,correctedCurriculum,correctedMaterial,checkedMaterial,curriculumCorrectionReason,makeTheoryQuoteChoice,nodeBrowserGoalMismatch,repairAlreadyCorrect } from './generated-material.mjs';
import {dynamicSpecification,validateMaterial,validateModelMaterial} from '../src/content/dynamic-contract.mjs';
import {validateGeneratedActivity} from '../src/content/dynamic-activities.mjs';
import {hasMixedAlphabetWord} from '../src/content/dynamic-contract.mjs';
import {providerContext,providerSpecification} from './provider-contract.mjs';
import {makeSubjectSumRepairIncorrect,subjectRepairAlreadyCorrect} from './subject-lesson-quality.mjs';

it('requests a Russian-only repair for an untranslated compact curriculum',()=>{
 const reason=curriculumCorrectionReason({message:'Compact curriculum contains an untranslated phrase'});
 expect(reason).toContain('requested learner language');
 expect(reason).toContain('same ten lesson topics and their order');
 expect(curriculumCorrectionReason({planValidationReason:'plan-untranslated-phrase'})).toBe(reason);
});

it('repairs only mismatched browser-plan outcomes and revalidates the plan',async()=>{
 const plan=structuredClone(curriculum);
 plan.nodes[0].title='Примеры работы с DOM';plan.nodes[0].outcome='Вывод текста в консоль';
 const request={intent:'curriculum-plan',learningRequest:{...learningRequest,subject:{kind:'language',key:'javascript',title:'JavaScript'},goal:'Изучить DOM',locale:'ru'}};
 const calls=[];
 const provider={engine:'embedded',respond:async input=>{calls.push(input);return {outcomes:[{id:plan.nodes[0].id,outcome:'Прочитать textContent обычного объекта узла и вывести значение в Node.js'}]};}};
 const result=await correctedCurriculum(plan,request,provider,AbortSignal.timeout(1000));
 expect(calls).toHaveLength(1);
 expect(calls[0].planOutcomeRepair).toEqual([{id:plan.nodes[0].id,title:plan.nodes[0].title,outcome:plan.nodes[0].outcome}]);
 expect(providerContext(calls[0])).not.toHaveProperty('curriculum');
 expect(providerSpecification(calls[0]).schema.properties.outcomes.minItems).toBe(1);
 expect(result.nodes[0].outcome).toContain('textContent');
 expect(result.nodes.slice(1)).toEqual(plan.nodes.slice(1));
 expect(plan.nodes[0].outcome).toBe('Вывод текста в консоль');
 await expect(correctedCurriculum(plan,request,{...provider,respond:async()=>({outcomes:[{id:plan.nodes[0].id,outcome:'Вывод текста в консоль'}]})},AbortSignal.timeout(1000)))
  .rejects.toMatchObject({planValidationReason:'plan-topic-mismatch'});
});
it('uses the named browser curriculum after a DOM/events topic mismatch',async()=>{
 const plan=structuredClone(curriculum);
 plan.nodes[0].title='Примеры работы с DOM';plan.nodes[0].outcome='Вывод текста в консоль';
 const request={intent:'curriculum-plan',planFormat:'ten-lessons-v1',learningRequest:{...learningRequest,
  subject:{kind:'language',key:'javascript',title:'JavaScript'},goal:'Изучить DOM и события',locale:'ru'}};
 let correction;
 await expect(correctedCurriculum(plan,request,{engine:'embedded',respond:async input=>{correction=input;return {}}},AbortSignal.timeout(1000)))
  .rejects.toThrow('Compact browser curriculum misses its named skill');
 expect(correction.compactCurriculum).toBe(true);
 expect(correction.planOutcomeRepair).toBeUndefined();
 expect(providerSpecification(correction).schema.properties.lessons.properties).toHaveProperty('eventType');
});
import {generateZigPrintLesson,isZigPrintLesson,zigPrintRequest} from './zig-print-lesson.mjs';
import {assertSubjectActivity,assertSubjectTheory,makeSubjectConditionRepairIncorrect,makeSubjectIntervalRepairIncorrect,makeSubjectParityRepairIncorrect,makeSubjectUninitializedVariableRepairIncorrect,subjectChoiceContradictsTheory,subjectFindErrorMultipleFalseOptions,subjectNegationMarkedInvalid,subjectQuality,subjectPseudocodeMissingStructure,subjectRecursiveMarkedSequential,subjectSingularChoiceHasMultipleKeys,subjectWriteTaskNotAlgorithmic,unexpectedJavaScript,unexpectedPython} from './subject-lesson-quality.mjs';
it('rejects placeholder lesson citations and multiple false answers in a subject find-error task',()=>{
 const lesson=structuredClone(material);
 lesson.sources=[{title:'Основы информатики',url:'https://www.example.com/informatics-basics'}];
 expect(()=>validateMaterial(lesson,learningRequest)).toThrow('sources.fields-or-url');
 const subject={kind:'topic',key:'course:computer-science',title:'Основы информатики'};
 const quality=subjectQuality({subject,goal:'Логика, алгоритмы и устройство компьютера'},[]);
 const sections=[{body:'Информатика включает в себя изучение компьютеров, алгоритмов и логических процессов.'}];
 const activity={kind:'find-error',title:'Найди ошибку',prompt:'Какое утверждение неверно?',options:[
  'Информатика не включает в себя изучение компьютеров',
  'Информатика не включает в себя изучение логических процессов',
  'Информатика не включает в себя изучение алгоритмов'],answers:[0],explanation:'Информатика включает все три темы.'};
 expect(()=>assertSubjectActivity(activity,quality,sections)).toThrow(subjectFindErrorMultipleFalseOptions);
});
const context={intent:'curriculum-material',lessonFormat:'activities-v2',learningRequest};
it('keeps generated numeric hints focused on the independently checked solve function',()=>{
 const specification=dynamicSpecification({intent:'curriculum-material',learningRequest,validationCapability:'python-browser-v1',node:curriculum.nodes[0]});
 expect(specification.instructions).toContain('implement exactly solve(<parameter names>)');
 expect(specification.instructions).toContain('not a differently named function from an example');
 expect(specification.instructions).toContain('never reveal the complete implementation or answer in a hint');
});
it('grounds current generated lesson explanations and citations in checked facts',()=>{
 const specification=dynamicSpecification({...context,node:curriculum.nodes[0],runtimeLanguage:'python'});
 expect(specification.instructions).toContain('claims supported by node.outcome, prerequisites or behavior confirmed by executed examples');
 expect(specification.instructions).toContain('Set sources=[] unless you know an exact relevant official HTTPS documentation URL');
 expect(specification.instructions).toContain('never claim a source was checked');
});
it('adapts new materials from bounded task-kind and help aggregates without calling completion mastery',()=>{
 const studyFacts={version:1,topics:[{nodeId:'rectangle-area',title:'Площадь',attempts:2,passed:1,independent:1,assisted:0,quizMistakes:1,errors:[],taskAttempts:6,hintUses:1,solutionViews:1,activityKinds:[{kind:'single-choice',attempts:2,passed:1,assistedAttempts:2}]}]};
 const specification=dynamicSpecification({...context,node:curriculum.nodes[0],runtimeLanguage:'python',studyFacts});
 expect(specification.instructions).toContain('taskAttempts, activityKinds, hintUses and solutionViews only as aggregate evidence');
 expect(specification.instructions).toContain('repeated misses or assisted attempts in a kind call for targeted practice');
 expect(specification.instructions).toContain('Do not infer mastery from one lesson');
});
it('accepts only closed bounded interactive theory data',()=>{
 const lesson=structuredClone(material);
 lesson.sections[0].visualization={version:1,kind:'numeric-slider',title:'Площадь',label:'Ширина',resultLabel:'Площадь',min:1,max:10,step:1,value:3,operation:'multiply',operand:4};
 lesson.sections[1].visualization={version:1,kind:'code-trace',title:'Шаги',steps:[{label:'Вызов',detail:'Передаём значение.'},{label:'Возврат',detail:'Получаем результат.'}]};
 const accepted=validateMaterial(lesson,learningRequest);
 expect(accepted.sections[0].visualization.value).toBe(3);
 expect(accepted.sections[1].visualization.steps).toHaveLength(2);
 const unsafe=structuredClone(lesson); unsafe.sections[0].visualization.script='<script>alert(1)</script>';
 expect(()=>validateMaterial(unsafe,learningRequest)).toThrow();
 const unbounded=structuredClone(lesson); unbounded.sections[0].visualization.max=5000;
 expect(()=>validateMaterial(unbounded,learningRequest)).toThrow();
 const specification=dynamicSpecification({...context,node:curriculum.nodes[0],runtimeLanguage:'python'});
 expect(specification.schema.properties.lesson.properties.sections.items.required).not.toContain('visualization');
 expect(specification.instructions).toContain('These closed data formats are rendered by CodePath');
});
it('keeps Zig print theory, exercises and answer feedback on stderr without claiming compilation',async()=>{
 const zigContext={...context,learningRequest:{...learningRequest,locale:'ru',level:'beginner',subject:{kind:'language',key:'custom-language:zig',title:'Zig'}},
  node:{id:'zig-print',title:'Вывод строки',outcome:'Вывести сообщение в терминал',prerequisites:[]}};
 expect(zigPrintRequest(zigContext).instructions).toContain('complete noun phrase');
 expect(zigPrintRequest(zigContext).instructions).toContain('Do not use commands');
 const lesson=await generateZigPrintLesson(zigContext,{respond:async()=>({title:'Вывод строки в Zig',messages:['Пошёл снег','Читаю книгу','Еду домой','Варю суп','Слушаю музыку','Рисую дом']})},AbortSignal.timeout(1000));
 expect(lesson.activitySet.items).toHaveLength(5);
 expect(lesson.activitySet.items.map(item=>item.kind).sort()).toEqual(['find-error','multiple-choice','repair-code','single-choice','write-code']);
 const find=lesson.activitySet.items.find(item=>item.kind==='find-error');
 expect(find.options.filter(option=>!option.includes('const std = @import("std");'))).toHaveLength(1);
 expect(find.options[find.answers[0]]).not.toContain('const std = @import("std");');
 expect(find.explanation).toMatch(/std/);
 const multiple=lesson.activitySet.items.find(item=>item.kind==='multiple-choice');
 const stdoutIndex=multiple.options.findIndex(option=>/stdout|стандартный поток вывода/i.test(option));
 expect(stdoutIndex).toBeGreaterThanOrEqual(0);
 expect(multiple.answers).toHaveLength(2);
 expect(multiple.answers).not.toContain(stdoutIndex);
 expect(multiple.answers.map(index=>multiple.options[index].toLowerCase()).join(' ')).toMatch(/\\n|перенос/);
 expect(multiple.answers.map(index=>multiple.options[index].toLowerCase()).join(' ')).toMatch(/библиотек/);
 expect(lesson.sections.flatMap(section=>[section.body,section.explanation]).join(' ')).not.toMatch(/(?:код|программа).{0,24}(?:запущен|скомпилир)/iu);
 expect(lesson.practice).not.toHaveProperty('verification');
});
it('rejects marking a fact from subject theory as an incorrect choice',()=>{
 const quality=subjectQuality({subject:{kind:'topic',key:'course:computer-science',title:'Основы информатики'},goal:'Информатика'},[]);
 const sections=[{body:'Основные направления включают программирование, алгоритмизацию, теорию информации и искусственный интеллект.'}];
 const activity={kind:'multiple-choice',title:'Основные направления',prompt:'Выбери верные варианты',options:['Программирование','Алгоритмизация','Теория информации','Искусственный интеллект'],answers:[0,1,2]};
 expect(()=>assertSubjectActivity(activity,quality,sections)).toThrow(subjectChoiceContradictsTheory);
 expect(()=>assertSubjectActivity({...activity,answers:[0,1,2,3]},quality,sections)).not.toThrow();
 const negated={kind:'single-choice',title:'Проверь утверждение',prompt:'Какое направление не входит?',options:['Искусственный интеллект','Музыка'],answers:[1]};
 expect(()=>assertSubjectActivity(negated,quality,[{body:'Основные направления не включают искусственный интеллект.'}])).not.toThrow();
});
it('uses the Boolean result for a keyed single-choice question instead of treating a distractor value as a theory fact',()=>{
 const subject={kind:'topic',key:'course:computer-science',title:'Основы информатики'};
 const quality=subjectQuality({subject,goal:'Логика'},[]);
 const sections=[{body:'Операция AND возвращает true только когда оба значения true, иначе возвращает false.'}];
 const activity={kind:'single-choice',title:'Результат AND',prompt:'Если A = true и B = false, какое значение вернёт A AND B?',
  options:['true','false','null'],answers:[1],explanation:'AND возвращает false, если один аргумент false.',starter:null};
 expect(()=>assertSubjectActivity(activity,quality,sections)).not.toThrow();
 expect(()=>assertSubjectActivity({...activity,answers:[0]},quality,sections)).toThrow('Boolean result choice has an incorrect answer key');
 const literal={...activity,title:'Результат выражения',prompt:'Какое значение вернёт выражение: true AND false?'};
 expect(()=>assertSubjectActivity(literal,quality,sections)).not.toThrow();
 expect(()=>assertSubjectActivity({...literal,answers:[0]},quality,sections)).toThrow('Boolean result choice has an incorrect answer key');
 const underspecified={...activity,title:'Результат операции AND',prompt:'Какой результат операции AND?'};
 expect(()=>assertSubjectActivity(underspecified,quality,sections)).toThrow('Boolean result choice has no concrete input values');
 const nested={...activity,title:'Определите значение выражения: (true AND false) OR true',prompt:'Какое значение принимает выражение?',options:['true','false','undefined'],answers:[0]};
 expect(()=>assertSubjectActivity(nested,quality,sections)).not.toThrow();
 expect(()=>assertSubjectActivity({...nested,answers:[1]},quality,sections)).toThrow('Boolean result choice has an incorrect answer key');
 const cOperators={...nested,kind:'multiple-choice',title:'Определите значение выражения: (true && false) || true',options:['true','false','null','undefined'],answers:[0]};
 expect(()=>assertSubjectActivity(cOperators,quality,sections)).not.toThrow();
 expect(()=>assertSubjectActivity({...cOperators,answers:[0,3]},quality,sections)).toThrow('Boolean result choice has an incorrect answer key');
 const noColon={...cOperators,kind:'single-choice',title:'Какое значение имеет выражение (true && false)?',prompt:'Определите значение логического выражения.',options:['true','false','null'],answers:[1]};
 expect(()=>assertSubjectActivity(noColon,quality,sections)).not.toThrow();
 const comparison={...noColon,title:'Какое значение имеет выражение 5 > 3?',prompt:'Выберите правильное значение выражения.',options:['true','false','null'],answers:[0]};
 expect(()=>assertSubjectActivity(comparison,quality,sections)).not.toThrow();
 expect(()=>assertSubjectActivity({...comparison,title:'Какое значение имеет выражение 5 < 3?',answers:[1]},quality,sections)).not.toThrow();
 expect(()=>assertSubjectActivity({...comparison,answers:[1]},quality,sections)).toThrow('Boolean result choice has an incorrect answer key');
 const variables={...noColon,title:'Какое значение принимает выражение?',prompt:'Какое значение принимает логическое выражение (a > 5) AND (b < 10), если a = 7 и b = 9?',options:['true','false','null'],answers:[0]};
 expect(()=>assertSubjectActivity(variables,quality,sections)).not.toThrow();
 expect(()=>assertSubjectActivity({...variables,answers:[1]},quality,sections)).toThrow('Boolean result choice has an incorrect answer key');
});
it('rejects a subject repair that says a broken task is already correct and can fix a sum example narrowly',()=>{
 const subject={kind:'topic',key:'course:computer-science',title:'Основы информатики'};
 const quality=subjectQuality({subject,goal:'Логика, алгоритмы и устройство компьютера'},[]);
 const activity={kind:'repair-code',title:'Исправьте ошибку в алгоритме суммы',prompt:'Исправьте алгоритм сложения двух чисел.',starter:'Ввести число A\nВвести число B\nВывести A + B',
  explanation:'Алгоритм корректен, менять ничего не нужно.'};
 expect(()=>assertSubjectActivity(activity,quality,[])).toThrow(subjectRepairAlreadyCorrect);
 const fixed=makeSubjectSumRepairIncorrect(activity,'ru');
 expect(fixed.starter).toContain('Вывести A - B');
 expect(fixed.explanation).toContain('Замени минус на плюс');
 expect(()=>assertSubjectActivity(fixed,quality,[])).not.toThrow();
 expect(()=>assertSubjectActivity({...activity,title:'Исправьте выражение',explanation:'Выражение уже верно, исправление не требуется.'},quality,[])).toThrow(subjectRepairAlreadyCorrect);
});
it('rejects a repair whose branches both calculate the same sum',()=>{
 const quality=subjectQuality({subject:{kind:'topic',key:'course:computer-science',title:'Основы информатики'},goal:'Логика, алгоритмы и устройство компьютера'},[]);
 const activity={kind:'repair-code',title:'Исправьте ошибку в алгоритме',prompt:'Исправьте алгоритм: вывести x + y',starter:'НАЧАЛО; ввести x; ввести y; ЕСЛИ x > y ТО вывести y + x ИНАЧЕ вывести x + y; КОНЕЦ.',explanation:'Уберите лишнее условие.'};
 expect(()=>assertSubjectActivity(activity,quality,[])).toThrow(subjectRepairAlreadyCorrect);
 const fixed=makeSubjectSumRepairIncorrect(activity,'ru');
 expect(fixed.starter).toContain('ВЫВЕСТИ y - x');expect(fixed.explanation).toContain('y + x');
 expect(()=>assertSubjectActivity(fixed,quality,[])).not.toThrow();
 expect(()=>assertSubjectActivity({...activity,starter:activity.starter.replace('вывести y + x','вывести y - x')},quality,[])).not.toThrow();
});
it('retries one choice correction when its replacement still contradicts theory',async()=>{
 const output=lesson();
 const single=output.lesson.practice.activitySet.items.find(item=>item.kind==='single-choice');
 const subject={kind:'topic',key:'course:computer-science',title:'Основы информатики'};
 output.lesson.practice.language=subject.title;
 output.lesson.sections.forEach(section=>{section.example=null;});
 output.lesson.practice.activitySet.items.find(item=>item.kind==='repair-code').starter='если A и B тогда\n вывести ИСТИНА\nиначе\n вывести ЛОЖЬ';
 const write=output.lesson.practice.activitySet.items.find(item=>item.kind==='write-code');
 write.title='Запишите логическое выражение';write.prompt='Запишите равенство для операции И с двумя входами.';
 output.lesson.sections[0].body='Логическая операция возвращает истину или ложь. Логическая операция используется для создания условий.';
 Object.assign(single,{title:'Что возвращает операция?',prompt:'Выбери один ответ.',options:[
  'Логическая операция возвращает истину или ложь',
  'Логическая операция используется для создания условий',
  'Логическая операция всегда возвращает число',
 ],answers:[0],explanation:'Логическая операция возвращает истину или ложь.'});
 const topicContext={...context,learningRequest:{...learningRequest,subject,goal:'Логика и алгоритмы'}};let calls=0;
 const result=await correctedMaterial(output,topicContext,{respond:async draft=>{
  calls++;
  if(calls===1)return {activity:{...single},verification:null};
  expect(draft.activityDraft.reason).toContain('Предыдущая замена всё ещё помечает');
  expect(draft.activityDraft.previous.options).toContain('Логическая операция используется для создания условий');
  return {activity:{...single},verification:null};
 }},AbortSignal.timeout(1000));
 expect(calls).toBe(2);
 const repaired=result.activitySet.items.find(item=>item.id===single.id);
 expect(repaired.answers).toEqual([0]);
 expect(repaired.prompt).toBe('Выбери одно утверждение, прямо сказанное в теории.');
 expect(repaired.options[0]).toContain('возвращает истину или ложь');
 expect(repaired.options[1]).toContain('Теория отрицает');
});
it('repairs a multiple-choice item with only one theory-supported option',()=>{
 const subject={kind:'topic',key:'course:computer-science',title:'Основы информатики'};
 const section={body:'Логическая операция возвращает истину или ложь.'};
 const activity={id:'multiple',kind:'multiple-choice',title:'Выбери варианты',prompt:'Выбери все верные варианты.',
  options:['Логическая операция возвращает истину или ложь','Логическая операция всегда возвращает число','Логическая операция всегда возвращает символы'],
  answers:[1,2],explanation:'Операции.',starter:null};
 const repaired=makeTheoryQuoteChoice(activity,[section],'ru');
 expect(repaired.prompt).toContain('все утверждения');
 expect(repaired.options).toHaveLength(4);
 expect(repaired.answers).toEqual([0,1]);
 expect(()=>assertSubjectActivity(repaired,subjectQuality({subject,goal:'Логика'},[]),[section])).not.toThrow();
 expect(()=>validateGeneratedActivity(repaired,{kind:'model-review-v1'})).not.toThrow();
});
it('repairs theory-backed choices when the supported option is too long to duplicate safely',()=>{
 const subject={kind:'topic',key:'course:computer-science',title:'Основы информатики'};
 const quality=subjectQuality({subject,goal:'Логика и алгоритмы'},[]);
 const longFact='Информатика изучает способы представления, хранения, обработки и передачи информации в системах человека, общества, науки и техники, а также общие принципы построения алгоритмов для решения практических задач. Она помогает описывать задачи и выбирать способы их решения.';
 const shortFact='Алгоритм состоит из последовательных шагов.';
 expect(longFact.length).toBeGreaterThan(210);
 const sections=[{body:longFact+' '+shortFact}];
 const single={id:'single-long',kind:'single-choice',title:'Определение',prompt:'Выбери верное утверждение.',
  options:[longFact,'Информатика изучает только музыку.','Алгоритм — это музыкальный инструмент.'],answers:[1],explanation:'Выбран неверный вариант.',starter:null};
 const repairedSingle=makeTheoryQuoteChoice(single,sections,'ru');
 expect(repairedSingle.options).toEqual(['Да','Нет']);
 expect(repairedSingle.prompt).toContain(longFact);
 expect(repairedSingle.answers).toEqual([0]);
 expect(()=>assertSubjectActivity(repairedSingle,quality,sections)).not.toThrow();
 expect(()=>validateGeneratedActivity(repairedSingle,{kind:'model-review-v1'})).not.toThrow();
 const multiple={id:'multiple-long',kind:'multiple-choice',title:'Факты',prompt:'Выбери все верные варианты.',
  options:[longFact,'Информатика изучает только музыку.','Алгоритм — это музыкальный инструмент.'],answers:[1,2],
  explanation:'Выбраны неверные варианты.',starter:null};
 const repairedMultiple=makeTheoryQuoteChoice(multiple,sections,'ru');
 expect(repairedMultiple.options[0]).toContain('Она помогает описывать задачи');
 expect(repairedMultiple.answers).toEqual([0,1]);
 expect(()=>assertSubjectActivity(repairedMultiple,quality,sections)).not.toThrow();
 expect(()=>validateGeneratedActivity(repairedMultiple,{kind:'model-review-v1'})).not.toThrow();
});
it('retries one pseudocode correction when the replacement is still not actionable',async()=>{
 const subject={kind:'topic',key:'course:computer-science',title:'Основы информатики'};
 const draft={lesson:{title:'Операция И',sections:[
  {id:'s1',title:'Правило',body:'Логическая операция И истинна, когда оба входа истинны; иначе результат ложен.',example:null,explanation:'Проверь оба входа.'},
  {id:'s2',title:'Псевдокод',body:'Псевдокод задаёт шаги алгоритма независимо от синтаксиса языка.',example:null,explanation:'Каждый шаг описывает действие.'},
 ],sources:[],practice:{kind:'model-review-v1',language:subject.title,activitySet:{version:1,items:[
  {id:'single',kind:'single-choice',title:'Операция И',prompt:'Какой результат верен?',options:['ИСТИНА И ИСТИНА = ИСТИНА','ИСТИНА И ЛОЖЬ = ИСТИНА','ЛОЖЬ И ЛОЖЬ = ИСТИНА'],answers:[0],explanation:'И требует, чтобы оба входа были истинны.',starter:null},
  {id:'multi',kind:'multiple-choice',title:'Логические операции',prompt:'Выбери логические операции.',options:['И','ИЛИ','НЕ','Плюс'],answers:[0,1,2],explanation:'Плюс — арифметическая операция.',starter:null},
  {id:'find',kind:'find-error',title:'Найди неверное равенство',prompt:'Какое равенство ложно?',options:['ИСТИНА И ИСТИНА = ИСТИНА','ИСТИНА И ЛОЖЬ = ИСТИНА','ЛОЖЬ И ЛОЖЬ = ЛОЖЬ'],answers:[1],explanation:'ИСТИНА И ЛОЖЬ даёт ЛОЖЬ.',starter:null},
  {id:'repair',kind:'repair-code',title:'Исправь псевдокод',prompt:'Исправь псевдокод операции И: для A=ИСТИНА и B=ЛОЖЬ результат должен быть ЛОЖЬ.',options:[],answers:[],explanation:'Оба входа должны быть истинны.',starter:'Логическая операция принимает два значения и возвращает результат.'},
  {id:'write',kind:'write-code',title:'Запиши выражение',prompt:'Запиши логическое выражение для операции И с переменными A и B.',options:[],answers:[],explanation:'Операция И требует истинности обоих входов.',starter:null},
 ]}}}};
 const topicContext={...context,learningRequest:{...learningRequest,subject,goal:'Логика и алгоритмы'}};let calls=0;
 const result=await correctedMaterial(draft,topicContext,{respond:async input=>{
  calls++;
  const previous=input.activityDraft.previous;
  if(calls===1)return {activity:{...previous,starter:'Это описание правила логической операции.'},verification:null};
  expect(input.activityDraft.reason).toContain('Предыдущая замена всё ещё является описанием');
  return {activity:{...previous,starter:'начало\nA = ИСТИНА\nB = ЛОЖЬ\nесли A и B тогда\n  вывести ЛОЖЬ\nиначе\n  вывести ИСТИНА\nконец'},verification:null};
 }},AbortSignal.timeout(1000));
 expect(calls).toBe(2);
 expect(result.activitySet.items.find(item=>item.id==='repair').starter).toContain('если A и B тогда');
});
it('routes an explicit first Zig program lesson through the deterministic print lesson',()=>{
 const zigContext={...context,learningRequest:{...learningRequest,locale:'ru',level:'beginner',subject:{kind:'language',key:'custom-language:zig',title:'Zig'}},
  node:{id:'lesson-one',title:'Запуск первой программы',outcome:'Написать и запустить первую программу на Zig',prerequisites:[]}};
 expect(isZigPrintLesson(zigContext)).toBe(true);
 const qwen8bFirstLesson={...zigContext,node:{id:'lesson-one',title:'Знакомство с Zig',outcome:'Ученик запустит первый пример «Hello, world!» на Zig.',prerequisites:[]}};
 expect(isZigPrintLesson(qwen8bFirstLesson)).toBe(true);
 expect(isZigPrintLesson({...zigContext,node:{id:'lesson-two',title:'Простые переменные',outcome:'Создать и использовать переменные в Zig',prerequisites:['lesson-one']}})).toBe(false);
 expect(isZigPrintLesson({...qwen8bFirstLesson,node:{...qwen8bFirstLesson.node,prerequisites:['lesson-one']}})).toBe(false);
});
it('rejects mixed Cyrillic and Latin prose across invisible and combining Unicode marks',()=>{
 expect(hasMixedAlphabetWord('конsole')).toBe(true);
 expect(hasMixedAlphabetWord('кон'+String.fromCodePoint(0x200b)+'sole')).toBe(true);
 expect(hasMixedAlphabetWord('кон'+String.fromCodePoint(0x301)+'sole')).toBe(true);
 expect(hasMixedAlphabetWord('JavaScript')).toBe(false);
 expect(hasMixedAlphabetWord('Node.js')).toBe(false);
});
it('rejects Python syntax in an informatics exercise even when called pseudocode',()=>{
 const quality=subjectQuality({subject:{kind:'topic',key:'course:computer-science',title:'Основы информатики'},goal:'Логика, алгоритмы и устройство компьютера'},[]);
 for(const starter of ["if x > 0 and x < 10: print('True') else: print('False')",'if A and B: return true else: return false']){
  const exercise={kind:'repair-code',title:'Исправь выражение',prompt:'Исправь проверку.',starter};
  expect(()=>assertSubjectActivity(exercise,quality)).toThrow(unexpectedPython);
  expect(()=>assertSubjectActivity({...exercise,title:'Исправь псевдокод',prompt:'Псевдокод: исправь проверку.'},quality)).toThrow(unexpectedPython);
 }
 const correct={kind:'repair-code',title:'Псевдокод: проверка условия',prompt:'Исправь псевдокод, чтобы он проверял, является ли число x положительным и меньше 10.',starter:"если x > 0 и x < 10 то\n вывести 'истинно'\nиначе\n вывести 'ложно'"};
 expect(()=>assertSubjectActivity(correct,quality)).toThrow(subjectRepairAlreadyCorrect);
 expect(()=>assertSubjectActivity({...correct,starter:"если x > 0 и x > 10 то\n вывести 'истинно'\nиначе\n вывести 'ложно'"},quality)).not.toThrow();
 const repairable=makeSubjectIntervalRepairIncorrect(correct,'ru');
 expect(repairable.starter).toContain('или');
 expect(repairable.explanation).toContain('Замени «или» на «и»');
 expect(()=>assertSubjectActivity(repairable,quality)).not.toThrow();
 const bounded={...correct,title:'Исправьте логическое выражение',prompt:'Исправьте логическое выражение, которое проверяет, что число x больше 5 и меньше 10.',starter:'Если x > 5 и x < 10, то верно'};
 expect(()=>assertSubjectActivity(bounded,quality)).toThrow(subjectRepairAlreadyCorrect);
 const boundedRepair=makeSubjectIntervalRepairIncorrect(bounded,'ru');
 expect(boundedRepair.starter).toContain('x > 5 или x < 10');
 expect(boundedRepair.explanation).toContain('одну границу');
 expect(()=>assertSubjectActivity(boundedRepair,quality)).not.toThrow();
});
it('asks for language-independent pseudocode without echoing rejected Python',async()=>{
 const draft=lesson();
 draft.lesson.sections.forEach((section,index)=>{section.example=index?'A И B = ложь':'A = истина; B = ложь';});
 const repair=draft.lesson.practice.activitySet.items.find(item=>item.kind==='repair-code');
 repair.starter="if x > 0 and x < 10: print('True') else: print('False')";
 const subject={kind:'topic',key:'course:computer-science',title:'Основы информатики'};
 const topicContext={...context,learningRequest:{...learningRequest,subject,goal:'Логика, алгоритмы и устройство компьютера'}};
 let correction;
 await expect(correctedMaterial(draft,topicContext,{respond:async request=>{correction=request;throw Error('stop after inspecting correction request');}},AbortSignal.timeout(1000))).rejects.toThrow('stop after inspecting correction request');
 expect(correction.activityDraft.previous).not.toHaveProperty('starter');
 expect(correction.activityDraft.reason).toContain('Псевдокод');
 expect(correction.activityDraft.reason).toContain('if/else');
});
it('rejects and corrects an unrequested JavaScript snippet in an informatics lesson',async()=>{
 const source="if (number > 5) { console.log('Большое число'); } else { console.log('Маленькое число'); }";
 const subject={kind:'topic',key:'course:computer-science',title:'Основы информатики'},goal='Логика, алгоритмы и устройство компьютера';
 const quality=subjectQuality({subject,goal},[]),exercise={kind:'repair-code',title:'Исправь пример',prompt:'Исправь условие.',starter:source};
 expect(()=>assertSubjectActivity(exercise,quality)).toThrow(unexpectedJavaScript);
 expect(()=>assertSubjectTheory({practice:{},sections:[{example:source}]},quality)).toThrow(unexpectedJavaScript);
 expect(()=>assertSubjectActivity({...exercise,title:'Псевдокод: условие',prompt:'Псевдокод: исправь условие.'},quality)).toThrow(unexpectedJavaScript);
 const draft=lesson();draft.lesson.sections.forEach(section=>{section.example='A И B = ложь';});
 const repair=draft.lesson.practice.activitySet.items.find(item=>item.kind==='repair-code');repair.starter=source;
 const topicContext={...context,learningRequest:{...learningRequest,subject,goal}};let correction;
 await expect(correctedMaterial(draft,topicContext,{respond:async request=>{correction=request;throw Error('stop after inspecting correction request');}},AbortSignal.timeout(1000))).rejects.toThrow('stop after inspecting correction request');
 expect(correction.activityDraft.previous).not.toHaveProperty('starter');
 expect(correction.activityDraft.reason).toContain('Псевдокод');
 expect(correction.activityDraft.reason).toContain('console.log');
});
it('requires one semantically incorrect option in a subject find-error exercise',()=>{
 const specification=dynamicSpecification({...context,learningRequest:{...learningRequest,subject:{kind:'topic',key:'course:computer-science',title:'Основы информатики'}}});
 expect(specification.instructions).toContain('exactly one clearly true option');
 expect(specification.instructions).toContain('exactly one option must contradict the lesson theory');
 expect(specification.instructions).toContain('Do not make multiple options false');
});
it('rejects a selected error label when the find-error explanation says there is no error',async()=>{
 const draft=lesson(),items=draft.lesson.practice.activitySet.items;
 const activity=items.find(item=>item.kind==='find-error');
 Object.assign(activity,{title:'Найди ошибку',prompt:'Укажи, какой фрагмент содержит неверный синтаксис.',options:['print(1)','Ошибочка в условии'],answers:[1],explanation:"Ошибочка в условии. В коде используется 'if (a > b) { ... } else { ... }', что верно. Ошибки нет."});
 expect(()=>checkedMaterial(draft,{...context,lessonTransport:'compact-v1'})).toThrow('Find-error explanation claims every option is correct');
 let correction;
 const repaired=await correctedMaterial(draft,{...context,lessonTransport:'compact-v1'},{respond:async request=>{
  correction=request.activityDraft;
  return {activity:{id:activity.id,kind:'find-error',title:'Найди ошибку в сравнении',prompt:'Какой вариант использует неверный знак для поиска меньшего значения?',options:['Ошибочка: вместо < используется >','Знак < выбирает меньшее значение','Знак > выбирает большее значение'],answers:[0],explanation:'В первом варианте знак перепутан: для поиска меньшего значения нужно использовать <.' ,starter:null},verification:null};
 }},AbortSignal.timeout(1000));
 expect(correction.id).toBe(activity.id);
 expect(correction.reason).toContain('выбранная подпись указывает на ошибку');
 expect(correction.reason).toContain('выбери именно его в answers');
 expect(correction.previous).not.toHaveProperty('starter');
 expect(repaired.activitySet.items.find(item=>item.id===activity.id).explanation).toContain('для поиска меньшего значения нужно использовать <');
});
it('corrects Python theory syntax without treating a pseudocode label as an exemption',async()=>{
 const source="if x > 0: print('positive')";
 const subject={kind:'topic',key:'course:computer-science',title:'Основы информатики'},goal='Логика, алгоритмы и устройство компьютера';
 const quality=subjectQuality({subject,goal},[]);
 expect(()=>assertSubjectTheory({practice:{},sections:[{title:'Псевдокод',example:source}]},quality)).toThrow(unexpectedPython);
 const draft=lesson();draft.lesson.sections[0].example=source;
 const topicContext={...context,learningRequest:{...learningRequest,subject,goal}};let correction;
 await expect(correctedMaterial(draft,topicContext,{respond:async request=>{correction=request;throw Error('stop after inspecting theory correction request');}},AbortSignal.timeout(1000))).rejects.toThrow('stop after inspecting theory correction request');
 expect(correction.correction.reason).toContain('Remove executable code from theory examples');
 expect(correction.correction.reason).toContain('a pseudocode label does not make Python or JavaScript syntax acceptable');
});
it('rejects prose disguised as pseudocode and non-algorithm writing prompts',async()=>{
 const subject={kind:'topic',key:'course:computer-science',title:'Основы информатики'};
 const quality=subjectQuality({subject,goal:'Логика, алгоритмы и устройство компьютера'},[]);
 const exercise={kind:'repair-code',title:'Исправьте ошибку в утверждении',prompt:'Исправьте утверждение, чтобы оно стало верным.',starter:'Информатика не связана с алгоритмами.'};
 expect(()=>assertSubjectActivity(exercise,quality)).toThrow(subjectPseudocodeMissingStructure);
 expect(()=>assertSubjectActivity({...exercise,title:'Исправьте псевдокод',prompt:'Исправьте алгоритм обработки данных.',starter:'начало\n  ввод(данные)\n  обработка(данные)\n  вывод(результат)\nконец'} ,quality)).not.toThrow();
 expect(()=>assertSubjectActivity({kind:'write-code',title:'Составьте определение информатики',prompt:'Напишите краткое определение информатики.',starter:null},quality)).toThrow(subjectWriteTaskNotAlgorithmic);
 const draft=lesson();draft.lesson.sections.forEach(section=>{section.example='A И B = ложь';});
 const repair=draft.lesson.practice.activitySet.items.find(item=>item.kind==='repair-code');Object.assign(repair,exercise);
 const topicContext={...context,learningRequest:{...learningRequest,subject,goal:'Логика, алгоритмы и устройство компьютера'}};let correction;
 await expect(correctedMaterial(draft,topicContext,{respond:async request=>{correction=request;throw Error('stop after inspecting correction request');}},AbortSignal.timeout(1000))).rejects.toThrow('stop after inspecting correction request');
 expect(correction.activityDraft.previous.starter).toBe(exercise.starter);
 expect(correction.activityDraft.reason).toContain('конкретную вычислимую цель');
});
it('does not echo an already-correct JavaScript repair into a non-language lesson correction',async()=>{
 const draft=lesson();draft.lesson.sections.forEach(section=>{section.example='A И B = ложь';});
 const repair=draft.lesson.practice.activitySet.items.find(item=>item.kind==='repair-code');
 repair.starter="if (number % 2 === 0) { console.log('Чётное'); }";repair.explanation='Код уже корректен.';
 const subject={kind:'topic',key:'course:computer-science',title:'Основы информатики'},goal='Логика, алгоритмы и устройство компьютера';
 const topicContext={...context,learningRequest:{...learningRequest,subject,goal}};let correction;
 await expect(correctedMaterial(draft,topicContext,{respond:async request=>{correction=request;throw Error('stop after inspecting correction request');}},AbortSignal.timeout(1000))).rejects.toThrow('stop after inspecting correction request');
 expect(correction.activityDraft.previous).not.toHaveProperty('starter');
 expect(correction.activityDraft.reason).toContain('короткий языконезависимый псевдокод');
 expect(correction.activityDraft.reason).toContain('не используй синтаксис Python/JavaScript');
});
it('turns a correct parity algorithm into a real repair task with an accurate explanation',()=>{
 const activity={kind:'repair-code',title:'Исправьте ошибку в алгоритме',prompt:'Найдите ошибку в алгоритме определения чётности числа.',starter:"алгоритм:\nначало\n  ввести число\n  если (число % 2 == 0) тогда\n    вывести 'Чётное'\n  иначе\n    вывести 'Нечётное'\nконец"};
 const repaired=makeSubjectParityRepairIncorrect(activity,'ru');
 expect(repaired.starter).toContain('число % 2 != 0');
 expect(repaired.explanation).toContain('условие намеренно перепутано');
 const alreadyBroken=makeSubjectParityRepairIncorrect({...activity,starter:activity.starter.replace('== 0','!= 0')},'ru');
 expect(alreadyBroken.starter).toContain('число % 2 != 0');
 expect(alreadyBroken.explanation).toContain('условие перепутано');
});
it('rejects a pseudocode repair starter that already produces the requested result',()=>{
 const quality=subjectQuality({subject:{kind:'topic',key:'course:computer-science',title:'Основы информатики'},goal:'Логика и алгоритмы'},[]);
 const activity={kind:'repair-code',title:'Исправьте ошибку в псевдокоде',prompt:"Исправьте следующий псевдокод, чтобы он выводил 'x больше 5' если x больше 5.",starter:"если x > 5 тогда\n вывести 'x больше 5'\nконец если"};
 expect(()=>assertSubjectActivity(activity,quality)).toThrow(subjectRepairAlreadyCorrect);
 const repaired=makeSubjectConditionRepairIncorrect(activity,'ru');
 expect(repaired.starter).toContain('x <= 5');
 expect(repaired.explanation).toContain('вместо «>» стоит «<=' );
});
it('detects a correct variable comparison and makes its repair feedback match the broken starter',()=>{
 const quality=subjectQuality({subject:{kind:'topic',key:'course:computer-science',title:'Основы информатики'},goal:'Логика и алгоритмы'},[]);
 const activity={kind:'repair-code',title:'Исправьте псевдокод',prompt:"Напишите псевдокод, который выведет 'Да' если a > b, и 'Нет' в противном случае.",starter:"Псевдокод\nесли a > b то\n вывести 'Да'\nиначе\n вывести 'Нет'"};
 expect(()=>assertSubjectActivity(activity,quality)).toThrow(subjectRepairAlreadyCorrect);
 const repaired=makeSubjectConditionRepairIncorrect(activity,'ru');
 expect(repaired.starter).toContain('a <= b');
 expect(repaired.explanation).toContain('Верни «>»');
 expect(repaired.explanation).not.toContain('уже выдаёт нужный результат');
 expect(()=>assertSubjectActivity(repaired,quality)).not.toThrow();
});
it('converts an already-correct interval exercise through the bounded correction path',async()=>{
 const draft=lesson(),items=draft.lesson.practice.activitySet.items;
 draft.lesson.title='Основы информатики';
 draft.lesson.sections.forEach((section,index)=>{section.title=index?'Алгоритмы':'Логические условия';section.body=index?'Алгоритм задаёт порядок действий для решения задачи.':'Логическое условие проверяет, выполняются ли заданные границы.';section.example=null;section.explanation=index?'Каждый шаг выполняется в заданной последовательности.':'Составное условие объединяет два сравнения.';});
 draft.lesson.practice.language='Основы информатики';
 const repair=items.find(item=>item.kind==='repair-code');
 Object.assign(repair,{title:'Исправьте логическое выражение',prompt:'Исправьте логическое выражение, которое проверяет, что число x больше 5 и меньше 10.',starter:'Если x > 5 и x < 10, то верно',explanation:'Исправьте условие, чтобы оно проверяло обе границы.'});
 Object.assign(items.find(item=>item.kind==='write-code'),{title:'Запишите псевдокод условия',prompt:'Запишите псевдокод, который выводит «Да», если число y больше 20, иначе «Нет».',explanation:'Сравните y с 20 и выберите нужный вывод.'});
 const subject={kind:'topic',key:'course:computer-science',title:'Основы информатики'},goal='Логика, алгоритмы и устройство компьютера';
 const topicContext={...context,learningRequest:{...learningRequest,subject,goal}};let request;
 const result=await correctedMaterial(draft,topicContext,{respond:async value=>{request=value;return {activity:{...repair,id:value.activityDraft.id,kind:value.activityDraft.kind,explanation:'Исправь оператор связи между условиями.'},verification:null};}},AbortSignal.timeout(1000));
 expect(request.activityDraft.reason).toContain('уже выполняет условие задания');
 const accepted=result.activitySet.items.find(item=>item.kind==='repair-code');
 expect(accepted.starter).toContain('x > 5 или x < 10');
 expect(accepted.explanation).toContain('Замени «или» на «и»');
});

it('turns the accepted 8B informatics threshold pseudocode into a real repair task',()=>{
 const activity={kind:'repair-code',title:'Исправьте ошибку в псевдокоде',
  prompt:"Исправьте псевдокод, чтобы он выводил 'Число больше 10' при условии, что число больше 10.",
  starter:"Если число > 10, то вывести 'Число больше 10' иначе вывести 'Число меньше или равно 10'."};
 const repaired=makeSubjectConditionRepairIncorrect(activity,'ru');
 expect(repaired.starter).toContain('число <= 10');
 expect(repaired.explanation).toContain('вместо «>» стоит «<=' );
 const worded=makeSubjectConditionRepairIncorrect({...activity,starter:activity.starter.replace('> 10','больше 10')},'ru');
 expect(worded.starter).toContain('число <= 10');
});
it('includes the rejected repair starter when correcting a non-actionable subject pseudocode task',async()=>{
 const draft=lesson(),items=draft.lesson.practice.activitySet.items;
 const lessonDraft=draft.lesson;
 lessonDraft.title='Основы информатики';
 lessonDraft.sections.forEach((section,index)=>{section.body=index?'Условие определяет выбор дальнейшего действия.':'Алгоритм задаёт последовательность действий для получения результата.';section.example=null;section.explanation=index?'После проверки выбирается соответствующее действие.':'Каждый шаг алгоритма должен быть понятен и проверяем.';});
 lessonDraft.practice.language='Основы информатики';
 const repair=items.find(item=>item.kind==='repair-code');
 Object.assign(repair,{title:'Исправьте псевдокод',prompt:'Исправьте псевдокод, чтобы вывести «да», когда x больше 5.',starter:'Проверить число x и вывести подходящий ответ.',explanation:'Сравните число с порогом.'});
 const topicContext={...context,learningRequest:{...learningRequest,subject:{kind:'topic',key:'course:computer-science',title:'Основы информатики'},goal:'Логика, алгоритмы и устройство компьютера'}};
 let firstCorrection,secondCorrection,calls=0;
 const invalidReplacement='Проверить число x и вывести подходящий ответ.';
 await expect(correctedMaterial(draft,topicContext,{respond:async request=>{
  calls++;
  if(calls===1){firstCorrection=request;return {activity:{...repair,starter:invalidReplacement},verification:null};}
  secondCorrection=request;throw new Error('capture second correction request');
 }},AbortSignal.timeout(1000))).rejects.toThrow('capture second correction request');
 expect(firstCorrection.activityDraft.kind).toBe('repair-code');
 expect(firstCorrection.activityDraft.previous.starter).toBe(repair.starter);
 expect(secondCorrection.activityDraft.previous.starter).toBe(invalidReplacement);
 expect(secondCorrection.activityDraft.reason).toContain('3–6 отдельных строк на русском');
});
it('repairs the live Informatics kind mismatch and quotes the exact statement in the repair starter',async()=>{
 const draft=lesson(),items=draft.lesson.practice.activitySet.items;
 draft.lesson.title='Основы информатики';
 draft.lesson.sections.forEach((section,index)=>{section.title=index?'Алгоритмы':'Логические утверждения';section.body=index?'Алгоритм состоит из последовательных шагов для получения результата.':'Логическое утверждение может быть истинным или ложным.';section.example=null;section.explanation=index?'Каждый шаг выполняет конкретное действие.':'Истинность утверждения проверяется по фактам.';});
 draft.lesson.practice.language='Основы информатики';
 const repair=items.find(item=>item.kind==='repair-code');
 Object.assign(repair,{title:'Исправьте утверждение',prompt:'Исправьте утверждение: «Все прямоугольники — это квадраты».',starter:'НАЧАЛО\nЕСЛИ a = b ТО\nВЫВЕСТИ «Это квадрат»\nКОНЕЦ',explanation:'Поменяйте местами понятия.'});
 const write=items.find(item=>item.kind==='write-code');
 Object.assign(write,{title:'Исправьте ошибку в алгоритме',prompt:'Исправьте псевдокод, который проверяет чётность числа.',explanation:'Ошибка — знак сравнения.'});
 const topicContext={...context,learningRequest:{...learningRequest,subject:{kind:'topic',key:'course:computer-science',title:'Основы информатики'},goal:'Логика, алгоритмы и устройство компьютера'}};
 const requested=[];
 const result=await correctedMaterial(draft,topicContext,{respond:async request=>{
  const item=request.activityDraft.previous;requested.push({kind:item.kind,reason:request.activityDraft.reason});
  if(item.kind==='repair-code')return {activity:{...item,id:request.activityDraft.id,starter:'Все прямоугольники — это квадраты.',explanation:'Исправление: не все прямоугольники являются квадратами.'},verification:null};
  return {activity:{...item,id:request.activityDraft.id,title:'Составь алгоритм проверки',prompt:'Запиши псевдокод, который определяет чётность числа 6.',starter:null,explanation:'Сравни остаток деления на 2 и выведи результат.'},verification:null};
 }},AbortSignal.timeout(1000));
 expect(requested.map(item=>item.kind)).toEqual(['repair-code','write-code']);
 expect(requested[0].reason).toContain('цитируемое ошибочное утверждение');
 expect(requested[1].reason).toContain('Попроси ученика составить новый алгоритм');
 expect(result.activitySet.items.find(item=>item.kind==='repair-code').starter).toBe('Все прямоугольники — это квадраты.');
 expect(result.activitySet.items.find(item=>item.kind==='write-code').prompt).toContain('Запиши псевдокод');
});
it('applies the 8B threshold repair through the bounded lesson correction path',async()=>{
 const draft=lesson(),items=draft.lesson.practice.activitySet.items;
 draft.lesson.title='Основы информатики';
 draft.lesson.sections.forEach((section,index)=>{section.body=index?'Цикл повторяет действия пока условие остаётся истинным.':'Переменная хранит текущее значение алгоритма.';section.example=null;section.explanation=index?'После каждого прохода проверяется условие продолжения.':'Новое значение записывается в выбранную переменную.';});
 draft.lesson.practice.language='Основы информатики';
 const repair=items.find(item=>item.kind==='repair-code');
 Object.assign(repair,{title:'Исправьте ошибку в псевдокоде',prompt:"Исправьте псевдокод, чтобы он выводил 'Число больше 10' при условии, что число больше 10.",starter:"Если число > 10, то вывести 'Число больше 10' иначе вывести 'Число меньше или равно 10'."});
 const write=items.find(item=>item.kind==='write-code');
 Object.assign(write,{title:'Запишите алгоритм проверки',prompt:'Запишите псевдокод алгоритма, который определяет, больше ли число 10.',explanation:'Алгоритм сравнивает число с порогом 10 и выводит результат.'});
 const topicContext={...context,learningRequest:{...learningRequest,subject:{kind:'topic',key:'course:computer-science',title:'Основы информатики'},goal:'Логика, алгоритмы и устройство компьютера'}};
 const result=await correctedMaterial(draft,topicContext,{respond:async request=>({activity:{...repair,id:request.activityDraft.id},verification:null})},AbortSignal.timeout(1000));
 const accepted=result.activitySet.items.find(item=>item.kind==='repair-code');
 expect(accepted.starter).toContain('число <= 10');
 expect(accepted.explanation).toContain('вместо «>» стоит «<=' );
});
it('makes the 8B uninitialized-variable repair genuinely incorrect in both prompt and starter',()=>{
 const starter='START\n  n = 5\n  sum = 0\n  i = 1\n  WHILE i <= n DO\n    sum = sum + i\n    i = i + 1\n  ENDWHILE\n  PRINT sum\nEND';
 const activity={kind:'repair-code',title:'Исправьте ошибку в алгоритме',prompt:'Исправьте следующий псевдокод:\n'+starter,
  starter,explanation:'Переменная i не инициализируется, поэтому цикл бесконечен. Правильный алгоритм должен инициализировать i = 1 перед циклом.'};
 const fixed=makeSubjectUninitializedVariableRepairIncorrect(activity);
 expect(fixed.starter).not.toMatch(/^\s*i\s*=\s*1\s*$/mu);
 expect(fixed.prompt).not.toMatch(/^\s*i\s*=\s*1\s*$/mu);
 expect(fixed.explanation).toContain('инициализировать i = 1');
});
it('normalizes a contradictory uninitialized-variable repair before accepting a subject lesson',()=>{
 const draft=lesson(),items=draft.lesson.practice.activitySet.items;
 draft.lesson.title='Основы информатики';
 draft.lesson.sections.forEach((section,index)=>{section.body=index?'Цикл повторяет действия пока условие остаётся истинным.':'Переменная хранит текущее значение алгоритма.';section.example=null;section.explanation=index?'После каждого прохода проверяется условие продолжения.':'Новое значение записывается в выбранную переменную.';});
 draft.lesson.practice.language='Основы информатики';
 const repair=items.find(item=>item.kind==='repair-code');
 const starter='START\n  n = 5\n  sum = 0\n  i = 1\n  WHILE i <= n DO\n    sum = sum + i\n    i = i + 1\n  ENDWHILE\n  PRINT sum\nEND';
 Object.assign(repair,{title:'Исправьте ошибку в алгоритме',prompt:'Исправьте следующий псевдокод:\n'+starter,starter,
  explanation:'Переменная i не инициализируется, поэтому цикл бесконечен. Правильный алгоритм должен инициализировать i = 1 перед циклом.'});
 const write=items.find(item=>item.kind==='write-code');
 Object.assign(write,{title:'Запишите алгоритм суммы',prompt:'Запишите псевдокод алгоритма, который находит сумму чисел от 1 до n с помощью цикла.',explanation:'Нужно задать сумму, перебрать числа и накапливать результат.'});
 const result=checkedMaterial(draft,{...context,learningRequest:{...learningRequest,subject:{kind:'topic',key:'course:computer-science',title:'Основы информатики'},goal:'Алгоритмы и циклы'}});
 const accepted=result.activitySet.items.find(item=>item.kind==='repair-code');
 expect(accepted.starter).not.toContain('i = 1');
 expect(accepted.prompt).not.toContain('i = 1');
});
it('regenerates browser-only JavaScript theory examples for the Node.js executor',async()=>{
 const draft=lesson();draft.lesson.practice.language='JavaScript';
 draft.lesson.sections[0].example="function bind() { document.querySelector('#save').addEventListener('click', handler); }";
 const nodeContext={...context,learningRequest:{...learningRequest,subject:{kind:'language',key:'javascript',title:'JavaScript'},goal:'DOM и браузерные события'}};
 expect(()=>checkedMaterial(draft,nodeContext)).toThrow(/browser API unavailable in Node\.js/);
 let reason;
 await expect(correctedMaterial(draft,nodeContext,{respond:async request=>{reason=request.correction?.reason;throw Error('captured Node theory correction');}},AbortSignal.timeout(1000))).rejects.toThrow('captured Node theory correction');
 expect(reason).toContain('plain function');
 expect(reason).toContain('Do not use document');
});
it('requests a Node-compatible event object when a JavaScript activity contains browser DOM code',async()=>{
 const draft=lesson(),repair=draft.lesson.practice.activitySet.items.find(item=>item.kind==='repair-code');
 draft.lesson.practice.language='JavaScript';
 Object.assign(repair,{title:'Исправь обработчик события',prompt:'Исправь обработчик браузерного события.',
  starter:"function bind() { document.querySelector('#save').addEventListener('click', handler); }",explanation:'Обработчик должен вывести тип события.'});
 const nodeContext={...context,learningRequest:{...learningRequest,subject:{kind:'language',key:'javascript',title:'JavaScript'},goal:'Объект события с полем type'}};
 expect(()=>checkedMaterial(draft,nodeContext)).toThrow(/browser API unavailable in Node\.js/);
 let correction;
 await expect(correctedMaterial(draft,nodeContext,{respond:async request=>{correction=request.activityDraft;throw Error('captured Node activity correction');}},AbortSignal.timeout(1000))).rejects.toThrow('captured Node activity correction');
 expect(correction.reason).toContain('тестовым объектом события');
 expect(correction.previous).not.toHaveProperty('starter');
});
it('rejects generic console exercises for a browser DOM lesson on a Node.js executor',()=>{
 const base={activitySet:{items:[
  {kind:'single-choice',prompt:'Что выведет программа?\n\nconst sampleData = { message: "Кнопка" };\nconsole.log(sampleData.message);'},
  {kind:'multiple-choice',prompt:'Выбери строки: console.log("Кнопка")'},
  {kind:'find-error',prompt:'Какой вывод неверен? print("Кнопка")'},
  {kind:'repair-code',prompt:'Исправь console.log("Кнопка")',starter:'console.log("Кнопка")'},
  {kind:'write-code',prompt:'Напиши console.log("Кнопка")'},
 ]}};
 const context={runtimeLanguage:'javascript',learningRequest:{subject:{kind:'language',key:'javascript',title:'JavaScript'},goal:'Изучить браузерный DOM и события'},node:{title:'Примеры работы с DOM',outcome:'Вывод текста в консоль'}};
 expect(()=>assertNodeBrowserGoalPractice(base,context)).toThrow(nodeBrowserGoalMismatch);
 const dom={...base,activitySet:{items:[...base.activitySet.items,{kind:'write-code',prompt:'const element = { id: "save", textContent: "Сохранить" }; console.log(element.textContent);'}]}};
 expect(()=>assertNodeBrowserGoalPractice(dom,context)).not.toThrow();
 const domAndEvent={...dom,activitySet:{items:[...dom.activitySet.items,{kind:'write-code',prompt:'const event = { type: "click" }; console.log(event.type);'}]}};
 expect(()=>assertNodeBrowserGoalPractice(domAndEvent,context)).not.toThrow();
});
function lesson(){const value=structuredClone(activityMaterial());value.activitySet.items=value.activitySet.items.filter(item=>item.kind!=='remove-line');value.practice={kind:'model-review-v1',language:'Python',activitySet:value.activitySet};delete value.activitySet;delete value.question;return {lesson:value};}
it('replaces only the invalid hidden Python negative with an independent executable probe',async()=>{
 const draft=lesson();
 const checks=draft.lesson.practice.activitySet.items.filter(item=>['write-code','repair-code'].includes(item.kind))
  .map(item=>({activityId:item.id,reference:'print(2)',incorrect:'print(2)',tests:[{stdin:'',stdout:'2\n'}]}));
 delete checks[0].incorrect;
 draft.lesson.practice.verification={language:'python',checks};
 const runtimeContext={...context,runtimeLanguage:'python'};
 expect(()=>checkedMaterial(draft,runtimeContext)).toThrow();
 const result=await correctedMaterial(draft,runtimeContext,{engine:'embedded',respond:async()=>{throw Error('Unexpected extra request');}},AbortSignal.timeout(1000),()=>{});
 expect(result.practice.verification.checks).toEqual(checks.map(check=>({...check,incorrect:'print(3)\n'})));
});
it('does not send a contradictory Python repair back to the model as a template',async()=>{
 const draft=lesson(),items=draft.lesson.practice.activitySet.items;
 const repair=items.find(item=>item.kind==='repair-code'),write=items.find(item=>item.kind==='write-code');
 repair.explanation='Код уже корректен.';
 const check=activityId=>({activityId,reference:'print(6)',incorrect:'print(7)',tests:[{stdin:'',stdout:'6\n'}]});
 draft.lesson.practice.verification={language:'python',checks:[check(repair.id),check(write.id)]};
 const contextWithRuntime={...context,runtimeLanguage:'python'};
 const provider={engine:'embedded',respond:async request=>{
  expect(request.activityDraft).not.toHaveProperty('previous');
  expect(request.activityDraft.reason).toContain('different expected result');
  expect(request.recentExercises).toContainEqual({kind:'write-code',prompt:write.prompt});
  return {activity:{...repair,prompt:'Исправь вывод так, чтобы получить 9.',explanation:'Измени переданное число.',starter:'print(7)'},
   verification:{...check(repair.id),reference:'print(9)',tests:[{stdin:'',stdout:'9\n'}]}};
 }};
 const corrected=await correctedMaterial(draft,contextWithRuntime,provider,AbortSignal.timeout(1000),()=>{});
 expect(corrected.practice.verification.checks.find(item=>item.activityId===repair.id).tests[0].stdout).toBe('9\n');
});
it('replaces a contradictory event repair before material execution without changing its test',async()=>{
 const draft=lesson(),items=draft.lesson.practice.activitySet.items;
 const repair=items.find(item=>item.kind==='repair-code'),write=items.find(item=>item.kind==='write-code');
 const browser="function logEvent(event) { console.log(event.type); }\naddEventListener('click', logEvent);";
 Object.assign(repair,{prompt:'Исправь вывод типа события.',starter:browser,explanation:'Код уже корректен.'});
 draft.lesson.practice.language='JavaScript';
 const tests=[{stdin:'',stdout:'click\n'}];
 draft.lesson.practice.verification={language:'javascript',checks:[{activityId:repair.id,reference:browser,incorrect:browser,tests},
  {activityId:write.id,reference:'console.log(2);',incorrect:'console.log(3);',tests:[{stdin:'',stdout:'2\n'}]}]};
 const nodeContext={...context,runtimeLanguage:'javascript',learningRequest:{...learningRequest,goal:'Передать объект события с полем type',subject:{kind:'language',key:'javascript',title:'JavaScript'}}};
 const provider={engine:'embedded',respond:async request=>{

  expect(request.runtimeLesson).toEqual({phase:'node-event-source',facts:{repair:true}});
  return {functionName:'eventType',bodyLines:['return event.type;'],brokenBodyLines:['return event.target;']};
 }};
 const execute=async input=>{
  expect(input.files['main.js']).toContain('eventType({"type":"keydown"})');
  return {status:'success',stdout:'keydown\n',stderr:''};
 };
 const result=await correctedMaterial(draft,nodeContext,provider,AbortSignal.timeout(1000),execute);
 expect(result.activitySet.items.find(item=>item.id===repair.id).starter).toContain('return event.target;');
 expect(result.practice.verification.checks.find(item=>item.activityId===repair.id).tests).toEqual(tests);
});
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

it('rejects duplicate theory sections even when their code examples differ',()=>{
 const draft=lesson();
 const [first,second]=draft.lesson.sections;
 second.title=first.title;
 second.body=first.body;
 second.explanation=first.explanation;
 expect(()=>checkedMaterial(draft,context)).toThrow('same theory content');
});

it('rejects shallowly reworded Python print theory with different string literals',()=>{
 const draft=lesson();
 Object.assign(draft.lesson.sections[0],{title:'Вывод текста в Python',body:'Используйте функцию print для вывода текста на экран.',example:'print("Солнечный день")',explanation:'Функция print выводит текст и добавляет новую строку.'});
 Object.assign(draft.lesson.sections[1],{title:'Вывод текста в Python',body:'Используйте print для вывода текста на экран.',example:'print("Дождливый день")\nprint("Моя собака")',explanation:'Каждый вызов print выводит текст, затем переходит на новую строку.'});
 expect(()=>checkedMaterial(draft,{...context,runtimeLanguage:'python',lessonTransport:'grounded-v1'})).toThrow('same theory content');
});
it('rejects the 4B Python theory sections that repeat print-to-screen instruction under a new title',()=>{
 const draft=lesson();
 Object.assign(draft.lesson.sections[0],{title:'Приветствие на Python',body:'В Python можно использовать print() для вывода текста на экран.',example:'print("Здравствуйте")',explanation:'Код показывает приветствие на экране.'});
 Object.assign(draft.lesson.sections[1],{title:'Использование print() в Python',body:'В Python функция print() используется для вывода текста на экран.',example:'print("Как вы")\nprint("Пиши программу")',explanation:'Вызовы print() выводят текст на экран.'});
 expect(()=>checkedMaterial(draft,{...context,lessonTransport:'grounded-v1'})).toThrow('same theory content');
});

it('rejects the 8B print lesson paraphrase even when its titles differ',()=>{
 const draft=lesson();
 Object.assign(draft.lesson.sections[0],{title:'Вывод текста в Python',body:'В Python можно выводить текст на экран с помощью функции print.',example:'print("Погода в городе")',explanation:'Команда print выводит текст на экран.'});
 Object.assign(draft.lesson.sections[1],{title:'Вывод текста на экран',body:'Используйте команду print для вывода текста на экран.',example:'print("Мой питомец")\nprint("День рождения")',explanation:'Два вызова печатают две строки по очереди.'});
 expect(()=>checkedMaterial(draft,{...context,lessonTransport:'grounded-v1'})).toThrow('same theory content');
});

it('rejects repeated print theory when a different title and second clause hide the overlap',()=>{
 const draft=lesson();
 Object.assign(draft.lesson.sections[0],{title:'Вывод текста в Python',body:'Используйте функцию print для вывода текста на экран.',example:'print("Книга")',explanation:'Функция print показывает текст.'});
 Object.assign(draft.lesson.sections[1],{title:'Как работает функция print',body:'Функция print выводит текст на экран. Каждый вызов print отображает строку.',example:'print("Книга")\nprint("Погода")',explanation:'Два вызова print выводят две строки.'});
 expect(()=>checkedMaterial(draft,{...context,lessonTransport:'grounded-v1'})).toThrow('same theory content');
});

it('asks for a distinct concept when repairing repeated theory',async()=>{
 const draft=lesson();
 Object.assign(draft.lesson.sections[0],{title:'Вывод текста в Python',body:'Используйте функцию print для вывода текста на экран.',example:'print("Книга")',explanation:'Функция print показывает текст.'});
 Object.assign(draft.lesson.sections[1],{title:'Как работает функция print',body:'Функция print выводит текст на экран. Каждый вызов print отображает строку.',example:'print("Книга")\nprint("Погода")',explanation:'Два вызова print выводят две строки.'});
 const replacement=lesson();
 Object.assign(replacement.lesson.sections[0],{title:'Вывод текста в Python',body:'Вызови print с текстом в кавычках.',example:'print("Книга")',explanation:'Команда показывает сообщение.'});
 Object.assign(replacement.lesson.sections[1],{title:'Каждая команда — отдельная строка',body:'Два последовательных вызова print выводят две строки по порядку.',example:'print("Книга")\nprint("Погода")',explanation:'Порядок вызовов задаёт порядок строк.'});
 let correction;
 const result=await correctedMaterial(draft,{...context,lessonTransport:'grounded-v1'},{respond:async request=>{correction=request;return replacement;}},new AbortController().signal);
 expect(correction.correction.reason).toContain('genuinely different concept');
 expect(result.sections[1].title).toBe('Каждая команда — отдельная строка');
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

it('regenerates the complete lesson once when its theory fails validation',async()=>{
 const valid=lesson(),invalid=structuredClone(valid);
 invalid.lesson.sections[0].body='';
 const requests=[];
 const provider={respond:async request=>{requests.push(request);return valid;}};
 const signal=AbortSignal.timeout(1000);
 const result=await correctedMaterial(invalid,context,provider,signal);
 expect(result.sections).toEqual(valid.lesson.sections);
 expect(requests).toHaveLength(1);
 expect(requests[0].correction).toEqual({reason:expect.stringContaining('Check theory')});
 expect(requests[0]).not.toHaveProperty('activityDraft');
 let invalidCalls=0;
 await expect(correctedMaterial(invalid,context,{respond:async()=>{invalidCalls++;return invalid;}},signal)).rejects.toThrow('sections');
 expect(invalidCalls).toBe(1);
});

it('recovers a malformed exercise set in one request without resending the rejected content',async()=>{
 const valid=lesson(),invalid=structuredClone(valid);
 invalid.lesson.practice.activitySet.items.pop();
 const requests=[];
 const result=await correctedMaterial(invalid,context,{respond:async request=>{requests.push(request);return valid;}},AbortSignal.timeout(1000));
 expect(result.activitySet.items).toHaveLength(5);
 expect(requests).toHaveLength(1);
 expect(requests[0].correction).toEqual({reason:expect.stringContaining('all five required kinds')});
});

it('rejects a newly generated repair declaring its starter correct while preserving saved-format readability',()=>{
 const value=lesson(),item=value.lesson.practice.activitySet.items.find(item=>item.kind==='repair-code');item.explanation='Код уже корректен. Нет ошибок.';
 expect(()=>checkedMaterial(value,context)).toThrow('Repair starter claimed to need no changes');
 expect(validateModelMaterial(value,learningRequest,'activities-v2').practice.kind).toBe('model-review-v1');
 item.explanation='Код уже работает правильно.';
 expect(()=>checkedMaterial(value,context)).toThrow('Repair starter claimed to need no changes');
 item.explanation='Код уже корректно выполняет условие. Нет необходимости в исправлении.';
 expect(()=>checkedMaterial(value,context)).toThrow('Repair starter claimed to need no changes');
 item.explanation='После исправления код выводит требуемое значение';expect(()=>checkedMaterial(value,context)).not.toThrow();
});
it('repairs only the contradictory exercise and retains all other model-authored content',async()=>{
 const value=lesson(),items=value.lesson.practice.activitySet.items,index=items.findIndex(item=>item.kind==='repair-code');items[index].explanation='The provided code is already correct. No changes are needed.';
 items[index].explanation='Псевдокод уже корректно работает, поэтому его не нужно исправлять.';
 expect(()=>checkedMaterial(value,context)).toThrow('Repair starter claimed to need no changes');
 items[index].explanation='The provided code is already correct. No changes are needed.';
 const requests=[];const provider={respond:async request=>{requests.push(request);return {activity:{...items[index],explanation:'Исправь возвращаемое значение'},verification:null};}};
 const result=await correctedMaterial(value,context,provider,AbortSignal.timeout(1000));expect(requests).toHaveLength(1);expect(requests[0].activityDraft.reason).toContain('Пояснение сообщает, что стартовый псевдокод уже правильный');
 expect(result.activitySet.items.filter((_,i)=>i!==index)).toEqual(items.filter((_,i)=>i!==index));
});

it('repairs mixed alphabets in generated theory without rewriting saved material',async()=>{
 const invalid=lesson(),valid=lesson();
 invalid.lesson.sections[0].body='Выведи результат в конsole.';
 valid.lesson.sections[0].body='Выведи результат в консоль через console.log.';
 expect(()=>validateModelMaterial(invalid,learningRequest,'activities-v2')).not.toThrow();
 const provider={respond:async request=>{
  expect(request.correction.reason).toContain('mixes Cyrillic and Latin');
  return valid;
 }};
 const content=await correctedMaterial(invalid,context,provider,AbortSignal.timeout(1000));
 expect(content.sections[0].body).toBe(valid.lesson.sections[0].body);
});
it('checks find-error contradictions while preserving exact task output',()=>{
 const value=lesson(),code=value.lesson.practice.activitySet.items.filter(item=>['write-code','repair-code'].includes(item.kind));
 value.lesson.practice.verification={language:'python',checks:code.map(item=>({activityId:item.id,reference:'print("конsole")',incorrect:'print(7)',tests:[{stdin:'',stdout:'конsole\n'}]}))};
 code[0].prompt='Выведи «конsole».';
 expect(()=>checkedMaterial(value,context)).not.toThrow();
 value.lesson.practice.activitySet.items.find(item=>item.kind==='find-error').explanation='Все варианты верны.';
 expect(()=>checkedMaterial(value,context)).toThrow('every option is correct');
});
it('rejects singular multiple-choice keys and recursive algorithms marked as sequential',()=>{
 const quality=subjectQuality({subject:{kind:'topic',key:'course:computer-science',title:'Основы информатики'},goal:'Алгоритмы'},[]);
 const singular={kind:'multiple-choice',title:'Последовательность',prompt:'Какой из алгоритмов выполняется по шагам?',options:['Алгоритм с ветвлением','Алгоритм с циклом','Алгоритм с последовательностью','Рекурсивный алгоритм'],answers:[2,3],explanation:'Выбраны оба.'};
 expect(()=>assertSubjectActivity(singular,quality)).toThrow(subjectSingularChoiceHasMultipleKeys);
 const plural={...singular,prompt:'Какие алгоритмы всегда выполняются без ветвлений и циклов?',explanation:'Последовательный алгоритм выполняется без ветвлений и циклов.'};
 expect(()=>assertSubjectActivity(plural,quality)).toThrow(subjectRecursiveMarkedSequential);
});
it('detects a repair exercise whose explanation admits the pseudocode is already correct',()=>{
 const exercise={kind:'repair-code',explanation:'Псевдокод уже содержит правильный алгоритм вывода строки, поэтому он уже исправлен.'};
 expect(()=>assertRepairNeedsChange(exercise)).toThrow(repairAlreadyCorrect);
});
it('corrects a valid NOT expression falsely labelled as a logical error',async()=>{
 const topic={...context,lessonTransport:'grounded-v1',learningRequest:{...learningRequest,subject:{kind:'topic',key:'course:computer-science',title:'Основы информатики'},goal:'Логические операции'}};
 const value=lesson();value.lesson.practice.language='Основы информатики';value.lesson.sections=[
  {id:'logic',title:'Логические операции',body:'НЕ меняет истинность выражения на противоположную.',example:null,explanation:'Отрицание применяется к одному выражению.'},
  {id:'condition',title:'Условия',body:'Условие сравнивает истинность выражений.',example:null,explanation:'Связки объединяют выражения.'},
 ];
 const find=value.lesson.practice.activitySet.items.find(item=>item.kind==='find-error');
 Object.assign(find,{title:'Найди логическую ошибку',prompt:'Выбери строку, содержащую логическую ошибку.',options:['Если A и B, то C','Если A или B, то C','Если не A, то C'],answers:[2],explanation:'Отрицание не является допустимой логической операцией.'});
 const repair=value.lesson.practice.activitySet.items.find(item=>item.kind==='repair-code');
 Object.assign(repair,{title:'Исправь псевдокод',prompt:'Исправь алгоритм проверки условия.',starter:'Если x > 5, то вывести результат; иначе вывести другой результат.'});
 const write=value.lesson.practice.activitySet.items.find(item=>item.kind==='write-code');
 Object.assign(write,{title:'Запиши условие',prompt:'Запиши логическое выражение для двух истинных переменных.',explanation:'Соедини оба условия.'});
 const outputs=[];const provider={respond:async request=>{outputs.push(request.activityDraft.reason);return {activity:{id:find.id,kind:'find-error',title:'Найди ложное равенство',prompt:'Какое равенство ложно?',options:['ИСТИНА И ЛОЖЬ = ЛОЖЬ','НЕ ЛОЖЬ = ИСТИНА','ИСТИНА И ЛОЖЬ = ИСТИНА'],answers:[2],explanation:'В третьем равенстве левая часть ложна, а справа указана истина.',starter:null},verification:null};}};
 const result=await correctedMaterial(value,topic,provider,AbortSignal.timeout(1000));
 expect(outputs).toHaveLength(1);expect(outputs[0]).toContain('допустимая логическая операция');
 expect(result.activitySet.items.find(item=>item.kind==='find-error').answers).toEqual([2]);
});

it('regenerates a new Zig lesson containing shell commands or the previously invented std.io APIs',async()=>{
 const zigContext={...context,learningRequest:{...learningRequest,subject:{kind:'language',key:'custom-language:zig',title:'Zig'}}};
 const valid=lesson();
 valid.lesson.practice.language='Zig';
 valid.lesson.sections[0].example='const std = @import("std");\npub fn main() void { std.debug.print("Hi!\\n", .{}); }';
 valid.lesson.sections[1].example=null;
 const invalid=structuredClone(valid);
 invalid.lesson.sections[0].example='std.io.write("Hi!");';
 expect(()=>checkedMaterial(invalid,zigContext)).toThrow('invented std.io call');
 invalid.lesson.sections[0].example='zig run hello.zig';
 const provider={respond:async request=>{
  expect(request.correction.reason).toContain('shell command');
  return valid;
 }};
 const result=await correctedMaterial(invalid,zigContext,provider,AbortSignal.timeout(1000));
 expect(result.sections[0].example).toBe(valid.lesson.sections[0].example);
 expect(result.practice).not.toHaveProperty('verification');
 const incompleteMain = valid.lesson.sections[0].example.split('\n')[1];
 invalid.lesson.sections[0].example=incompleteMain;
 expect(()=>checkedMaterial(invalid,zigContext)).toThrow('without declaring std');
 invalid.lesson.sections[0].example='std.debug.print("Hi!\\n", .{});';
 expect(()=>checkedMaterial(invalid,zigContext)).toThrow('outside a complete program');
 invalid.lesson.sections[0].example=valid.lesson.sections[0].example;
 invalid.lesson.sections[1].body=invalid.lesson.sections[0].body;
 expect(()=>checkedMaterial(invalid,zigContext)).toThrow('same theory content');
 const find=valid.lesson.practice.activitySet.items.find(item=>item.kind==='find-error');
 const validIndex=find.options.findIndex((_, index)=>!find.answers.includes(index));
 find.options[validIndex]=incompleteMain;
 expect(()=>checkedMaterial(valid,zigContext)).toThrow('without declaring std');
});

it('requests distinct source roles once after duplicate executable choices and derives the shuffled answer',async()=>{
 const invalid=lesson(),items=invalid.lesson.practice.activitySet.items;
 invalid.lesson.practice.verification={language:'python',checks:items
  .filter(item=>['write-code','repair-code'].includes(item.kind))
  .map(item=>({activityId:item.id,reference:'print(6)',incorrect:'print(7)',tests:[{stdin:'',stdout:'6\\n'}]}))};
 const find=items.find(item=>item.kind==='find-error');
 find.options=['print(1)','print(1)','print(1)'];
 find.answers=[0];
 const reply={activity:{id:find.id,kind:'find-error',title:'Найди ошибку',prompt:'Какой пример не запустится?',
  validA:'print(1)',validB:'print(2)',broken:'print(3',explanation:'В одном примере не закрыта скобка.'},verification:null};
 const provider={respond:async request=>{
  expect(request.activityDraft.useChoiceRoles).toBe(true);
  expect(dynamicSpecification(request).schema.properties.activity.required).toContain('broken');
  return reply;
 }};
 const runtimeContext={...context,runtimeLanguage:'python'};
 const result=await correctedMaterial(invalid,runtimeContext,provider,AbortSignal.timeout(1000));
 const corrected=result.activitySet.items.find(item=>item.id===find.id);
 expect(corrected.options[corrected.answers[0]]).toBe(reply.activity.broken);
 reply.activity.validA=reply.activity.validB;
 await expect(correctedMaterial(invalid,runtimeContext,provider,AbortSignal.timeout(1000))).rejects.toThrow('duplicate options');
});

it('repairs duplicate Zig choices without claiming runtime verification',async()=>{
 const zigContext={...context,learningRequest:{...learningRequest,subject:{kind:'language',key:'custom-language:zig',title:'Zig'}}};
 const draft=lesson();
 draft.lesson.practice.language='Zig';
 const find=draft.lesson.practice.activitySet.items.find(item=>item.kind==='find-error');
 const source=text=>'const std = @import("std");\npub fn main() void { std.debug.print("'+text+'\\n", .{}); }';
 const broken=source('Broken').replace(', .{}','');
 find.options=[source('Hi'),source('Hi'),broken];
 find.answers=[2];
 let calls=0;
 const result=await correctedMaterial(draft,zigContext,{respond:async request=>{
  calls++;
  expect(request.activityDraft.useChoiceRoles).toBe(true);
  expect(dynamicSpecification(request).schema.properties.activity.required).toContain('broken');
  return {activity:{id:find.id,kind:'find-error',title:'Аргументы функции',prompt:'Какой пример содержит ошибку?',
   broken,validA:source('Hi'),validB:source('Bye'),explanation:'В ошибочном примере отсутствует второй аргумент.'},verification:null};
 }},AbortSignal.timeout(1000));
 expect(calls).toBe(1);
 const repaired=result.activitySet.items.find(item=>item.id===find.id);
 expect(repaired.options[repaired.answers[0]]).toBe(broken);
 expect(result.practice.verification).toBeUndefined();
});

it('ignores only checks attached to known choices and still requires every code test',()=>{
 const value=lesson(),items=value.lesson.practice.activitySet.items;
 const check=activityId=>({activityId,reference:'print(6)',incorrect:'print(7)',tests:[{stdin:'',stdout:'6\\n'}]});
 const codeChecks=items.filter(item=>['write-code','repair-code'].includes(item.kind)).map(item=>check(item.id));
 const choiceCheck=check(items.find(item=>item.kind==='find-error').id);
 const verification={language:'python',checks:[choiceCheck,...codeChecks]};
 value.lesson.practice.verification=verification;
 const runtimeContext={...context,runtimeLanguage:'python'};
 expect(checkedMaterial(value,runtimeContext).practice.verification.checks).toEqual(codeChecks);
 expect(verification.checks).toHaveLength(3);
 verification.checks=[choiceCheck,codeChecks[0],codeChecks[0]];
 expect(()=>checkedMaterial(value,runtimeContext)).toThrow();
 verification.checks=[...codeChecks,check('unknown-choice')];
 expect(()=>checkedMaterial(value,runtimeContext)).toThrow();
});

it('repairs a repeated language exercise without a server runtime and validates the full lesson', async () => {
  const draft=lesson(), items=draft.lesson.practice.activitySet.items;
  const original=structuredClone(items[1]);
  items[1].prompt=items[0].prompt;
  expect(()=>checkedMaterial(draft,context)).toThrow(/повторила условие/);
  let calls=0;
  const result=await correctedMaterial(draft,context,{respond:async request=>{
    calls++;
    expect(request.activityDraft.id).toBe(original.id);
    return {activity:original,verification:null};
  }},AbortSignal.timeout(1000));
  expect(calls).toBe(1);
  expect(result.activitySet.items[1].prompt).toBe(original.prompt);
});

it('repairs an English instruction in a Russian lesson without replacing its other activities',async()=>{
 const draft=lesson();
 const item=draft.lesson.practice.activitySet.items.find(item=>item.kind==='single-choice');
 const original=structuredClone(item);
 item.prompt='Which answer is correct?';
 let calls=0;
 const result=await correctedMaterial(draft,context,{respond:async request=>{
  calls++;
  expect(request.activityDraft.id).toBe(original.id);
  expect(request.activityDraft.reason).toContain('по-русски');
  return {activity:original,verification:null};
 }},AbortSignal.timeout(1000));
 expect(calls).toBe(1);
 expect(result.activitySet.items.find(item=>item.id===original.id)).toEqual(original);
});

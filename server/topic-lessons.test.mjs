import {expect,it} from 'vitest';
import {checkedMaterial,correctedMaterial} from './generated-material.mjs';
import {dynamicContext,dynamicSpecification,validateModelMaterial} from '../src/content/dynamic-contract.mjs';
import {activityMaterial,curriculum,learningRequest} from '../tests/dynamic-fixtures.mjs';
import {assertSubjectActivity,makeSubjectSumRepairIncorrect,repairSubjectExerciseKindMismatch,subjectBooleanPrecedenceMisclaimed,subjectChoiceContradictsTheory,subjectExerciseKindMismatch,subjectFindErrorMarksArithmeticOperation,subjectQuality,subjectRepairAlreadyCorrect,subjectRepairTargetMismatch,subjectSingularChoiceHasMultipleKeys} from './subject-lesson-quality.mjs';
const request={...learningRequest,subject:{kind:'topic',key:'course:computer-science',title:'Основы информатики'}};
const context=dynamicContext({intent:'curriculum-material',consent:true,question:'Подготовь занятие',languageId:'dynamic',completedLessonIds:[],learningRequest:request,curriculum,nodeId:curriculum.nodes[0].id,revisionNote:'',lessonFormat:'activities-v2'});
it('new subject lessons request the same five forms without imposing a Python runtime',()=>{
 const spec=dynamicSpecification(context);
 expect(spec.schema.properties.lesson.properties.practice.properties.kind.enum).toEqual(['model-review-v1']);
 expect(spec.schema.properties.lesson.properties.practice.properties.language.enum).toEqual(['Основы информатики']);
 expect(spec.instructions).toContain('This is a SUBJECT');
 expect(spec.instructions).not.toContain('practice.kind=python-output');
 expect(spec.instructions).not.toContain('complete standalone programs');
 expect(spec.instructions).toContain('single-choice, multiple-choice, find-error, repair-code, write-code');
 expect(spec.instructions).toContain('НАЧАЛО; присвоить x значение; ЕСЛИ условие ТО; ВЫВЕСТИ результат; КОНЕЦ');
 expect(spec.instructions).toContain('Never use Python/JavaScript syntax');
 expect(context.validationCapability).toBe('unavailable');expect(context.runtimeLanguage).toBeUndefined();
});
it('keeps the pseudocode-only informatics rule conditional on the learner not requesting programming',()=>{
 const programmingContext={...context,learningRequest:{...request,goal:'Программирование на Python'}};
 expect(dynamicSpecification(programmingContext).instructions).not.toContain('For this non-programming Informatics goal');
});
it('gives an Informatics repair request an explicit language-independent starter shape',()=>{
 const spec=dynamicSpecification({...context,activityDraft:{id:'repair-1',kind:'repair-code',previous:{starter:'Объяснение вместо шагов'},reason:'non-actionable pseudocode'}});
 expect(spec.instructions).toContain('НАЧАЛО, ввод/присваивание, ЕСЛИ ... ТО');
 expect(spec.instructions).toContain('не заменяй шаги описанием намерения');
});
it('rejects a write task that asks for a repair and a repair starter unrelated to its quoted statement',()=>{
 const quality=subjectQuality(request,[]);
 const wrongWrite={kind:'write-code',title:'Исправьте ошибку в алгоритме',prompt:'Исправьте псевдокод, который проверяет чётность числа.',options:[],answers:[],starter:null,explanation:'Ошибка — знак сравнения.'};
 expect(()=>assertSubjectActivity(wrongWrite,quality)).toThrow(subjectExerciseKindMismatch);
 const mismatchedRepair={kind:'repair-code',title:'Исправьте утверждение',prompt:'Исправьте утверждение: «Все прямоугольники — это квадраты».',options:[],answers:[],starter:'НАЧАЛО\nЕСЛИ a = b ТО\nВЫВЕСТИ «Это квадрат»\nКОНЕЦ',explanation:'Поменяйте местами понятия.'};
 expect(()=>assertSubjectActivity(mismatchedRepair,quality)).toThrow(subjectRepairTargetMismatch);
 const alignedRepair={...mismatchedRepair,starter:'Все прямоугольники — это квадраты.'};
 expect(()=>assertSubjectActivity(alignedRepair,quality)).not.toThrow();
 const repairedWrite=repairSubjectExerciseKindMismatch(wrongWrite,subjectExerciseKindMismatch,'ru');
 expect(repairedWrite).toMatchObject({kind:'write-code',starter:null});
 expect(()=>assertSubjectActivity(repairedWrite,quality)).not.toThrow();
 const repairedStatement=repairSubjectExerciseKindMismatch(mismatchedRepair,subjectRepairTargetMismatch,'ru');
 expect(repairedStatement.starter).toBe('Все прямоугольники — это квадраты');
 expect(()=>assertSubjectActivity(repairedStatement,quality)).not.toThrow();
});
it('switches an Informatics statement repair from pseudocode rules to matching quoted text',()=>{
 const spec=dynamicSpecification({...context,activityDraft:{id:'repair-1',kind:'repair-code',reason:'Это repair-code для исправления утверждения'}});
 expect(spec.instructions).toContain('точное исходное ошибочное утверждение в кавычках');
 expect(spec.instructions).not.toContain('starter обязан быть построчным русским псевдокодом');
});
it('subject activities retain five forms and model assessment without invented execution',()=>{
 const {question,activitySet,practice,...teaching}=activityMaterial();
 const content=validateModelMaterial({lesson:{...teaching,practice:{kind:'model-review-v1',language:request.subject.title,activitySet:{...activitySet,items:activitySet.items.filter(item=>item.kind!=='remove-line')}}}},request,'activities-v2');
 expect(new Set(content.activitySet.items.map(item=>item.kind))).toEqual(new Set(['single-choice','multiple-choice','find-error','write-code','repair-code']));
 expect(content.practice.kind).toBe('model-review-v1');expect(content.practice.verification).toBeUndefined();
});

it('rejects a valid Boolean expression falsely marked invalid because of precedence',()=>{
 const activity={kind:'find-error',title:'Найдите ошибку в выражении',prompt:'Какое из выражений содержит ошибку?',
  options:['true && true','false || false','true && false || true'],answers:[2],
  explanation:'Выражение true && false || true не является корректным, так как не учитывает приоритет операторов.'};
 const quality=subjectQuality(request,[]);
 expect(()=>assertSubjectActivity(activity,quality,[])).toThrow(subjectBooleanPrecedenceMisclaimed);
});

it('rejects a subject repair whose proposed parentheses preserve the starter result',()=>{
 const activity={kind:'repair-code',title:'Исправьте логическое выражение',
  prompt:'Исправьте следующее выражение: result = true && false || true',
  starter:'result = true && false || true',
  explanation:'Исправленное выражение: result = (true && false) || true.'};
 const quality=subjectQuality(request,[]);
 expect(()=>assertSubjectActivity(activity,quality,[])).toThrow(subjectRepairAlreadyCorrect);
});

it('matches inflected Russian facts when checking a subject multiple-choice key',()=>{
 const activity={kind:'multiple-choice',title:'Основные направления информатики',
  prompt:'Какие направления относятся к информатике?',
  options:['Алгоритмика','Программирование','Теория информации','Вычислительная техника'],answers:[0,1,2],
  explanation:'Все перечисленные направления относятся к информатике.'};
 const sections=[{body:'Основные направления включают алгоритмику, программирование, теорию информации, вычислительную технику и компьютерные сети.'}];
 expect(()=>assertSubjectActivity(activity,subjectQuality(request,sections),sections)).toThrow(subjectChoiceContradictsTheory);
});

it('allows a negative choice that correctly selects the item outside the lesson facts',()=>{
 const activity={kind:'single-choice',title:'Какие направления включает в себя информатика?',
  prompt:'Какое из следующих направлений не относится к информатике?',
  options:['Теория информации','Вычислительная техника','Физика'],answers:[2],
  explanation:'Физика не является направлением информатики.'};
 const sections=[{body:'Основные направления включают теорию информации и вычислительную технику.'}];
 expect(()=>assertSubjectActivity(activity,subjectQuality(request,sections),sections)).not.toThrow();
});

it('rejects plural answer keys on a singular result question',()=>{
 const activity={kind:'multiple-choice',title:'Значение переменной',
  prompt:'Какое значение имеет выражение 5 + 3?',options:['8','10','12'],answers:[0,1,2],explanation:'8.'};
 expect(()=>assertSubjectActivity(activity,subjectQuality(request,[]),[])).toThrow(subjectSingularChoiceHasMultipleKeys);
});

it('rejects a find-error task claiming an arithmetic operator is not arithmetic',()=>{
 const activity={kind:'find-error',title:'Какой оператор не используется для выполнения арифметических операций?',
  prompt:'Какой оператор не используется для выполнения арифметических операций?',
  options:['+','-','*'],answers:[1],explanation:'Минус не используется для арифметики.'};
 expect(()=>assertSubjectActivity(activity,subjectQuality(request,[]),[])).toThrow(subjectFindErrorMarksArithmeticOperation);
});

it('makes a recognized correct sum repair genuinely incorrect',()=>{
 const activity={kind:'repair-code',title:'Исправьте код',prompt:'Исправьте код, чтобы он вычислял сумму двух чисел.',
  starter:'a = 5\nb = 10\nresult = a + b'};
 expect(()=>assertSubjectActivity(activity,subjectQuality(request,[]),[])).toThrow(subjectRepairAlreadyCorrect);
 const repaired=makeSubjectSumRepairIncorrect(activity);
 expect(repaired.starter).toContain('result = a - b');
 expect(repaired.explanation).toContain('вместо A + B записано A - B');
});

it('rejects a repair explanation that says the subject starter already works',()=>{
 const activity={kind:'repair-code',title:'Исправьте код, который не работает. Псевдокод',
  prompt:'Исправьте псевдокод, чтобы вычислить сумму двух чисел.',
  starter:'a = 10\nb = 5\nresult = a + b\nВывести result',
  explanation:'Код работает правильно, но нужно убедиться, что переменные a и b определены.'};
 expect(()=>assertSubjectActivity(activity,subjectQuality(request,[]),[])).toThrow(subjectRepairAlreadyCorrect);
});

it('repairs one duplicate subject exercise prompt without regenerating the whole lesson',async()=>{
 const output=subjectDraft();
 const items=output.lesson.practice.activitySet.items;
 const single=items.find(item=>item.kind==='single-choice'),multiple=items.find(item=>item.kind==='multiple-choice');
 multiple.prompt=single.prompt;
 let calls=0;
 const result=await correctedMaterial(output,context,{respond:async draft=>{
  calls++;
  expect(draft.activityDraft.kind).toBe('multiple-choice');
  expect(draft.activityDraft.reason).toContain('дословно повторяет другое');
  expect(draft.recentExercises.some(item=>item.prompt===single.prompt)).toBe(true);
  return {activity:{...multiple,prompt:'Какие утверждения из теории подтверждаются уроком?'},verification:null};
 }},AbortSignal.timeout(1000));
 expect(calls).toBe(1);
 expect(new Set(result.activitySet.items.map(item=>item.prompt)).size).toBe(result.activitySet.items.length);
 expect(new Set(result.activitySet.items.map(item=>item.kind))).toEqual(new Set(['single-choice','multiple-choice','find-error','repair-code','write-code']));
});

it('repairs duplicate subject prompts after a whole-lesson replacement',async()=>{
 const output=subjectDraft();
 output.lesson.sources=[{title:'Placeholder',url:'https://example.com/placeholder'}];
 let replacement=subjectDraft();
 const items=replacement.lesson.practice.activitySet.items;
 const single=items.find(item=>item.kind==='single-choice'),write=items.find(item=>item.kind==='write-code');
 write.prompt=single.prompt;
 let calls=0;
 const result=await correctedMaterial(output,context,{respond:async draft=>{
  calls++;
  if(draft.correction){expect(draft.correction.reason).toContain('invalid or placeholder source URL');return replacement;}
  expect(draft.activityDraft.kind).toBe('write-code');
  return {activity:{...write,title:'Запиши псевдокод',prompt:'Запиши псевдокод алгоритма проверки двух чисел.'},verification:null};
 }},AbortSignal.timeout(1000));
 expect(calls).toBe(2);
 expect(new Set(result.activitySet.items.map(item=>item.prompt)).size).toBe(result.activitySet.items.length);
});

it('repairs a non-actionable subject repair after a whole-lesson replacement',async()=>{
 const output=subjectDraft();
 output.lesson.sources=[{title:'Placeholder',url:'https://example.com/placeholder'}];
 const replacement=subjectDraft();
 const repair=replacement.lesson.practice.activitySet.items.find(item=>item.kind==='repair-code');
 Object.assign(repair,{title:'Исправьте логическое выражение',prompt:'Исправьте следующее выражение: (x == 5) AND (y != 10) OR (z > 5).',starter:'(x == 5) AND (y != 10) OR (z > 5)'});
 expect(()=>checkedMaterial(replacement,context)).toThrow();
 let calls=0;
 const result=await correctedMaterial(output,context,{respond:async draft=>{
  calls++;
  if(draft.correction){expect(draft.correction.reason).toContain('invalid or placeholder source URL');return replacement;}
  expect(draft.activityDraft.kind).toBe('repair-code');
  expect(draft.activityDraft.reason).toContain('пошаговым псевдокодом');
  return {activity:{...repair,title:'Исправь псевдокод AND',
   starter:'A = ИСТИНА\nB = ЛОЖЬ\nесли A И B то\n результат = ИСТИНА\nиначе\n результат = ЛОЖЬ\nвывести результат',
   explanation:'Ветви результата перепутаны: операция И при ложном B должна вывести ЛОЖЬ, поэтому поменяй значения результата в ветвях.'},verification:null};
 }},AbortSignal.timeout(1000));
 expect(calls).toBe(2);
 expect(result.activitySet.items.find(item=>item.id===repair.id).starter).toContain('если A И B');
});


function subjectDraft(){
 const {question,activitySet,practice,...teaching}=structuredClone(activityMaterial());
 for(const section of teaching.sections)section.example=null;
 activitySet.items.find(item=>item.kind==='repair-code').starter='ИСТИНА И ЛОЖЬ = ИСТИНА';
 Object.assign(activitySet.items.find(item=>item.kind==='write-code'),{title:'Запишите алгоритм площади',prompt:'Запишите псевдокод алгоритма вычисления площади по двум сторонам.'});
 return {lesson:{...teaching,practice:{kind:'model-review-v1',language:request.subject.title,
   activitySet:{version:1,items:activitySet.items.filter(item=>item.kind!=='remove-line')}}}};
}
it('retries a subject repair once when the model again claims it needs no changes',async()=>{
 const output=subjectDraft();
 const repair=output.lesson.practice.activitySet.items.find(item=>item.kind==='repair-code');
 Object.assign(repair,{title:'Исправь псевдокод операции И',
  prompt:'Исправь псевдокод: при A=ИСТИНА и B=ЛОЖЬ результат операции И должен быть ЛОЖЬ.',
  explanation:'Псевдокод уже работает правильно, менять ничего не нужно.',
  starter:'A = ИСТИНА\nB = ЛОЖЬ\nрезультат = ИСТИНА'});
 const find=output.lesson.practice.activitySet.items.find(item=>item.kind==='find-error');
 Object.assign(find,{prompt:'Какое равенство ложно?',options:['ИСТИНА И ИСТИНА = ИСТИНА','ИСТИНА И ЛОЖЬ = ИСТИНА','ЛОЖЬ И ЛОЖЬ = ЛОЖЬ'],answers:[1],explanation:'ИСТИНА И ЛОЖЬ даёт ЛОЖЬ.'});
 let calls=0;
 const result=await correctedMaterial(output,context,{respond:async draft=>{
  calls++;
  if(calls===1){
   expect(draft.activityDraft.reason).toContain('Стартовый код уже объявлен правильным');
   return {activity:{...repair,explanation:'Псевдокод уже работает правильно, менять ничего не нужно.'},verification:null};
  }
  expect(draft.activityDraft.reason).toContain('Предыдущая замена опять говорит');
  return {activity:{...repair,explanation:'Стартер ошибочно задаёт результат ИСТИНА при ложном входе B. Исправь результат, чтобы операция И вернула ЛОЖЬ.'},verification:null};
 }},AbortSignal.timeout(1000));
 expect(calls).toBe(2);
 expect(result.activitySet.items.find(item=>item.id===repair.id).explanation).toContain('операция И вернула ЛОЖЬ');
});
it('checks exact Boolean equalities and asks to repair a wrong find-error key once',async()=>{
 const output=subjectDraft();
 const find=output.lesson.practice.activitySet.items.find(item=>item.kind==='find-error');
 find.options=['ИСТИНА И ИСТИНА = ИСТИНА','ИСТИНА И НЕ ИСТИНА = ИСТИНА','ИСТИНА ИЛИ ИСТИНА = НЕ ИСТИНА'];
 find.answers=[2];
 expect(()=>validateModelMaterial(output,request,'activities-v2')).not.toThrow();
 expect(()=>checkedMaterial(output,context)).toThrow('truth values');
 let calls=0;
 const result=await correctedMaterial(output,context,{respond:async draft=>{
  calls++;
  expect(draft.activityDraft.reason).toContain('truth values');
  return {activity:{...find,options:[find.options[0],'ИСТИНА И НЕ ИСТИНА = ЛОЖЬ',find.options[2]]},verification:null};
 }},AbortSignal.timeout(1000));
 expect(calls).toBe(1);
 expect(result.activitySet.items.find(item=>item.id===find.id).answers).toEqual([2]);
});

it('repairs an AND result question that omits its inputs',async()=>{
 const output=subjectDraft();
 const single=output.lesson.practice.activitySet.items.find(item=>item.kind==='single-choice');
 Object.assign(single,{title:'Результат операции AND',prompt:'Какой результат операции AND?',options:['ИСТИНА','ЛОЖЬ','НЕ ОПРЕДЕЛЕНО'],answers:[1]});
 let calls=0;
 const result=await correctedMaterial(output,context,{respond:async draft=>{
  calls++;
  expect(draft.activityDraft.reason).toContain('не задаёт входные значения');
  return {activity:{...single,title:'Вычисли AND',prompt:'Если A=ИСТИНА и B=ЛОЖЬ, какое значение вернёт A И B?',options:['ИСТИНА','ЛОЖЬ','НЕ ОПРЕДЕЛЕНО'],answers:[1]},verification:null};
 }},AbortSignal.timeout(1000));
 expect(calls).toBe(1);
 expect(result.activitySet.items.find(item=>item.id===single.id).prompt).toContain('A=ИСТИНА');
});

it('converts an already-correct sum repair into a concrete one-error pseudocode task',async()=>{
 const output=subjectDraft();
 const repair=output.lesson.practice.activitySet.items.find(item=>item.kind==='repair-code');
 Object.assign(repair,{title:'Исправьте ошибку в алгоритме суммы',prompt:'Исправьте алгоритм, который должен вывести сумму двух чисел.',
  starter:'Ввести число A\nВвести число B\nВывести A + B',explanation:'Алгоритм корректен, менять ничего не нужно.'});
 let calls=0;
 const result=await correctedMaterial(output,context,{respond:async draft=>{
  calls++;
  expect(draft.activityDraft.reason).toContain('неверное сравнение, значение или действие');
  return {activity:{...repair},verification:null};
 }},AbortSignal.timeout(1000));
 expect(calls).toBe(0);
 const fixed=result.activitySet.items.find(item=>item.id===repair.id);
 expect(fixed.starter).toContain('Вывести A - B');
 expect(fixed.explanation).toContain('Замени минус на плюс');
});

it('rejects a false error key for a standalone well-formed Boolean expression',()=>{
 const output=subjectDraft();
 const find=output.lesson.practice.activitySet.items.find(item=>item.kind==='find-error');
 find.prompt='Найдите ошибку в следующем выражении: (A и B) или (C и D).';
 find.options=['Нет ошибок','Неправильное использование оператора ИЛИ','Неправильное использование оператора И'];
 find.answers=[1];
 expect(()=>checkedMaterial(output,context)).toThrow('well-formed Boolean expression');
 expect(()=>validateModelMaterial(output,request,'activities-v2')).not.toThrow();
 find.answers=[0];
 expect(()=>checkedMaterial(output,context)).not.toThrow();
 find.answers=[1];
 find.prompt+=' По условию все четыре входа должны быть истинными.';
 expect(()=>checkedMaterial(output,context)).not.toThrow();
});
it('allows explicitly labelled pseudocode and rejects unsolicited Python in a subject example',()=>{
 const output=subjectDraft();
 const section=output.lesson.sections[0];
 section.example='print(2 + 3)';
 expect(()=>checkedMaterial(output,context)).toThrow('introduces Python');
 section.example=null;
 section.body='Псевдокод: команда print обозначает вывод.';
 expect(()=>checkedMaterial(output,context)).not.toThrow();
 const repair=output.lesson.practice.activitySet.items.find(item=>item.kind==='repair-code');
 section.body='Что такое информатика.';
 section.example=null;
 repair.starter='print(2 + 3)';
 expect(()=>checkedMaterial(output,context)).toThrow('introduces Python');
 expect(()=>checkedMaterial(output,{...context,learningRequest:{...request,goal:'Покажи пример на Python'}})).not.toThrow();
});

it('repairs an exercise that asks for a program despite a notation-only goal',async()=>{
 const notationContext={...context,learningRequest:{...request,goal:'Изучить булеву логику без языка программирования.'}};
 const output=subjectDraft();
 const exercise=output.lesson.practice.activitySet.items.find(item=>item.kind==='write-code');
 exercise.title='Операция И';
 exercise.prompt='Напишите программу, которая возвращает ИСТИНА, если оба входа истинны.';
 expect(()=>checkedMaterial(output,notationContext)).toThrow('Exercise asks for a program');
 const result=await correctedMaterial(output,notationContext,{respond:async draft=>{
  expect(draft.activityDraft.id).toBe(exercise.id);
  const instructions=dynamicSpecification(draft).instructions;
  expect(instructions).toContain('Use subject notation');
  expect(instructions).not.toContain('exact stdout tests');
  return {activity:{...exercise,prompt:'Запишите равенство для операции И с двумя истинными входами.'},verification:null};
 }},AbortSignal.timeout(1000));
 expect(result.activitySet.items.find(item=>item.id===exercise.id).prompt).toMatch(/^Запишите равенство/);
 expect(result.practice.verification).toBeUndefined();
});


it('keeps a subject named after a language in model assessment when it has no registered runtime',()=>{
 const output=subjectDraft();
 const custom={...request,subject:{kind:'topic',key:'topic:python',title:'Python'}};
 const practice=output.lesson.practice;
 practice.language=custom.subject.title;
 practice.verification={language:'python',checks:practice.activitySet.items.filter(item=>['repair-code','write-code'].includes(item.kind))
  .map(item=>({activityId:item.id,reference:'print(2)',incorrect:'print(3)',tests:[{stdin:'',stdout:'2\n'}]}))};
 expect(()=>validateModelMaterial(output,custom,'activities-v2')).not.toThrow();
 expect(()=>checkedMaterial(output,{...context,learningRequest:custom})).toThrow('runtime verification for a model-assessed activity');
});

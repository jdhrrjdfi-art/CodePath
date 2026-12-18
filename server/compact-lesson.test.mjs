import {expect,it} from 'vitest';
import {compactLessonSpecification,expandCompactLesson,revisePythonDraft} from './compact-lesson.mjs';
import {checkedMaterial,correctedMaterial} from './generated-material.mjs';
import {providerContext} from './provider-contract.mjs';
const context={intent:'curriculum-material',lessonFormat:'activities-v2',lessonTransport:'compact-v1',runtimeLanguage:'python',learningRequest:{subject:{kind:'language',key:'python',title:'Python'},goal:'Первые программы',level:'beginner',style:'examples',locale:'ru'}};
const exercise={title:'Вопрос',prompt:'Выбери ответ',explanation:'Пояснение'};
function sample(){return {compactLesson:{title:'Вывод текста',
 overview:{title:'Первая строка',body:'print выводит текст',example:'print("Утро")',explanation:'Выводится Утро'},
 application:{title:'Две строки',body:'Вызовы выполняются по порядку',example:'print("День")\nprint("Вечер")',explanation:'День и Вечер на разных строках'},
 singleChoice:{...exercise,code:'print("Утро")',prompt:'Что напечатает программа?',correct:'Утро',wrongA:'Вечер',wrongB:'Ничего'},
 multipleChoice:{...exercise,code:null,prompt:'Какие вызовы выводят текст?',correctA:'print("День")',correctB:"print('Вечер')",wrong:'delete("День")'},
 findError:{...exercise,prompt:'В каком фрагменте ошибка?',validA:'print("А")',broken:'print("Б"',validB:'print("В")'},
 repairCode:{...exercise,prompt:'Исправь вывод слова А',starter:'print("А"',reference:'print("А")',test:{stdin:'',stdoutLines:['А'],trailingNewline:true}},
 writeCode:{...exercise,prompt:'Выведи слово День',reference:'print("День")',test:{stdin:'',stdoutLines:['День'],trailingNewline:true}},
}};}
it('preserves model content and correct semantic answers while hiding wire roles',()=>{
 const output=sample(),before=structuredClone(output),content=checkedMaterial(output,context);
 expect(output).toEqual(before);expect(content.sections.map(item=>item.example)).toEqual([output.compactLesson.overview.example,output.compactLesson.application.example]);
 expect(content.activitySet.items.map(item=>item.kind)).toEqual(['single-choice','multiple-choice','find-error','repair-code','write-code']);
 const [single,multi,error]=content.activitySet.items;
 expect(single.answers.map(index=>single.options[index])).toEqual(['Утро']);
 expect(single.prompt).toContain('print("Утро")');expect(multi.prompt).toBe('Какие вызовы выводят текст?');
 expect(new Set(multi.answers.map(index=>multi.options[index]))).toEqual(new Set(['print("День")',"print('Вечер')"]));
 expect(error.answers.map(index=>error.options[index])).toEqual(['print("Б"']);
 expect(content.practice.verification.checks[1]).toEqual({activityId:'write-code',reference:'print("День")',incorrect:'print(2)\n',tests:[{stdin:'',stdout:'День\n'}]});
});
it('expands the new ten-step lesson in learning order without changing legacy five-step lessons',()=>{
 const output=sample();
 output.compactLesson.singleChoice2={...output.compactLesson.singleChoice,prompt:'Какой вызов покажет слово Река?',correct:'print("Река")',wrongA:'print("Лес")',wrongB:'input("Река")'};
 output.compactLesson.singleChoice3={...output.compactLesson.singleChoice,prompt:'Какая строка будет второй?',correct:'День',wrongA:'Утро',wrongB:'Вечер'};
 output.compactLesson.multipleChoice2={...output.compactLesson.multipleChoice,prompt:'Какие два вызова покажут числа?',correctA:'print(1)',correctB:'print(2)',wrong:'input(1)'};
 output.compactLesson.multipleChoice3={...output.compactLesson.multipleChoice,prompt:'Какие два вызова покажут слова?',correctA:'print("А")',correctB:'print("Б")',wrong:'input("А")'};
 output.compactLesson.findError2={...output.compactLesson.findError,prompt:'Какой другой фрагмент не выполнится?',validA:'print(1)',broken:'print(2',validB:'print(3)'};
 const result=expandCompactLesson(output,context);
 expect(result.lesson.practice.activitySet.items.map(item=>item.kind)).toEqual(['single-choice','single-choice','single-choice','multiple-choice','multiple-choice','multiple-choice','find-error','find-error','repair-code','write-code']);
 expect(new Set(result.lesson.practice.activitySet.items.map(item=>item.id)).size).toBe(10);
});
it('retains independent validation instead of accepting duplicate roles or vacuous checks',async()=>{
 const duplicate=sample();duplicate.compactLesson.singleChoice.wrongA=duplicate.compactLesson.singleChoice.correct;
 expect(()=>checkedMaterial(duplicate,context)).toThrow(/duplicate/);
 const invalid=sample();invalid.compactLesson.writeCode.test.stdoutLines=[];
 expect(()=>checkedMaterial(invalid,context)).toThrow();
 let repairs=0;
 const result=await correctedMaterial(duplicate,context,{respond:async draft=>{repairs++;const valid=checkedMaterial(sample(),context).activitySet.items[0];return {activity:{...valid,id:draft.activityDraft.id},verification:null};}},new AbortController().signal);
 expect(result.activitySet.items).toHaveLength(5);expect(repairs).toBe(1);
});
it('does not reinterpret legacy output or accept unsolicited compact fields',()=>{
 const legacy={lesson:{title:'old'}};expect(expandCompactLesson(legacy,context)).toBe(legacy);
 expect(()=>expandCompactLesson(sample(),{...context,lessonTransport:undefined})).toThrow('Unexpected');
 expect(()=>expandCompactLesson(sample(),{...context,lessonFormat:'activities-v1'})).toThrow();
 const extra=sample();extra.compactLesson.findError.script='unwanted';expect(()=>expandCompactLesson(extra,context)).toThrow('fields');
});
it('preserves explicit final-newline choices and rejects embedded newlines instead of changing expected output to match execution',()=>{
 const output=sample();output.compactLesson.writeCode.test.trailingNewline=false;
 expect(checkedMaterial(output,context).practice.verification.checks[1].tests[0].stdout).toBe('День');
 output.compactLesson.writeCode.test.stdoutLines=['День\n'];expect(()=>checkedMaterial(output,context)).toThrow('Invalid output lines');
});
it('rejects repeated theory and identical code exercise goals instead of calling them diverse',()=>{
 const theory=sample();theory.compactLesson.application.example=theory.compactLesson.overview.example;
 expect(()=>checkedMaterial(theory,context)).toThrow('Repeated compact theory');
 const code=sample();code.compactLesson.writeCode.test=structuredClone(code.compactLesson.repairCode.test);
 expect(()=>checkedMaterial(code,context)).toThrow('Repeated compact code exercise goal');
});
it('keeps unknown languages exact and removes unrelated curriculum from the model request',()=>{
 const custom={...context,runtimeLanguage:undefined,learningRequest:{...context.learningRequest,subject:{kind:'language',key:'custom:zig',title:'Zig'}},node:{prerequisites:['one']},curriculum:{nodes:[{id:'one',title:'Basics',outcome:'Types'},{id:'unrelated',title:'Other'}]}};
 expect(compactLessonSpecification(custom).schema.properties.compactLesson.properties.writeCode.properties).not.toHaveProperty('reference');
 const sent=providerContext(custom);expect(sent.learningRequest.subject.title).toBe('Zig');expect(sent).not.toHaveProperty('curriculum');expect(sent.prerequisites).toEqual([{title:'Basics',outcome:'Types'}]);
});

it('preserves all three model steps and rejects missing Informatics actions',()=>{
 const request={...context,runtimeLanguage:undefined,cloudLesson:true,learningRequest:{...context.learningRequest,subject:{kind:'topic',title:'Информатика',key:'course:computer-science'}}};
 const output=sample();
 output.compactLesson.repairCode={...exercise,starter:{input:'цены',process:'вычесть цены',output:'итог'}};
 output.compactLesson.writeCode={...exercise};
 const before=structuredClone(output);
 const {lesson}=expandCompactLesson(output,request);
 expect(lesson.practice.activitySet.items.find(item=>item.kind==='repair-code').starter).toBe('ВВОД цены\nОБРАБОТКА вычесть цены\nВЫВОД итог');
 expect(output).toEqual(before);
 delete output.compactLesson.repairCode.starter.process;
 expect(()=>expandCompactLesson(output,request)).toThrow();
});

it('repairs the input exercise with missing stdin once and leaves the other exercises intact',async()=>{
 const request={...context,pythonSkill:'general',pythonTopic:'input'};
 const output=sample(),{compactLesson:lesson}=output;
 lesson.overview.stdin='';lesson.application.stdin='';
 lesson.repairCode.reference='name = input()\nprint(name)';
 lesson.repairCode.test.stdoutLines=['Аня'];
 lesson.writeCode.reference='print("Привет,", input())';
 lesson.writeCode.test={stdin:'Коля',stdoutLines:['Привет, Коля'],trailingNewline:true};
 const before=structuredClone(output),calls=[];
 expect(await revisePythonDraft(output,request,async draft=>{
  calls.push(draft.compactRepair);
  return {repairCode:{...lesson.repairCode,test:{...lesson.repairCode.test,stdin:'Аня'}}};
 },new AbortController().signal)).toBe(output);
 expect(calls).toHaveLength(1);
 expect(calls[0]).toMatchObject({part:'repairCode',reason:expect.stringContaining('test.stdin is empty')});
 expect(checkedMaterial(output,request).practice.verification.checks[0].tests).toEqual([{stdin:'Аня',stdout:'Аня\n'}]);
 expect({...output,compactLesson:{...lesson,repairCode:before.compactLesson.repairCode}}).toEqual(before);
 let attempts=0;
 await expect(revisePythonDraft(before,request,async()=>{
  attempts++;return {repairCode:before.compactLesson.repairCode};
 },new AbortController().signal)).rejects.toThrow('Missing stdin');
 expect(attempts).toBe(1);
});

it('asks once for the later compact exercise when its displayed prompt repeats',async()=>{
 const request={...context,pythonSkill:'general',pythonTopic:'loop'};
 const output=sample(),{compactLesson:lesson}=output;
 lesson.findError.prompt='Исправь вывод слова А';
 lesson.repairCode.prompt='ИСПРАВЬ   вывод слова А';
 lesson.repairCode.reference='for i in range(1):\n    print("А")';
 lesson.writeCode.reference='for i in range(1):\n    print("День")';
 const next={...lesson.repairCode,prompt:'Исправь незакрытую скобку при выводе слова А'};
 const calls=[];
 await revisePythonDraft(output,request,async draft=>{
  calls.push(draft.compactRepair);
  return {repairCode:next};
 },new AbortController().signal);
 expect(calls).toHaveLength(1);
 expect(calls[0]).toMatchObject({part:'repairCode',reason:expect.stringContaining('repeats another prompt')});
 expect(checkedMaterial(output,request).activitySet.items.find(item=>item.kind==='repair-code').prompt).toBe(next.prompt);
});

it('rejects output-only loop replacements and even a repaired generic exercise if it has no concrete goal',async()=>{
 const request={...context,pythonSkill:'general',pythonTopic:'loop'};
 const output=sample(),{compactLesson:lesson}=output;
 lesson.repairCode.prompt='Исправьте ошибку в коде.';
 lesson.repairCode.reference=lesson.repairCode.starter='print("А")';
 const calls=[];
 await expect(revisePythonDraft(output,request,async draft=>{
  calls.push(draft.compactRepair);
  return {repairCode:{...lesson.repairCode,prompt:'Напиши программу.',reference:'for i in range(1):\n    print("А")'}};
 },new AbortController().signal)).rejects.toThrow('Missing concrete behavior');
 expect(calls).toHaveLength(1);
 expect(calls[0]).toMatchObject({part:'repairCode',reason:expect.stringContaining('Do not hard-code an output transcript')});
 expect(calls[0].reason).toContain('does not already pass');
});

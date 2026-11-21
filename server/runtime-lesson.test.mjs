import {expect,it,vi} from 'vitest';
import {generateRuntimeLesson,runtimeLessonRequest} from './runtime-lesson.mjs';
import {providerContext,providerSpecification} from './provider-contract.mjs';
import {learningRequest} from '../tests/dynamic-fixtures.mjs';
import {dynamicContext} from '../src/content/dynamic-contract.mjs';
import {trustedPythonAnalyzer} from './python-source-facts.mjs';
const context={intent:'curriculum-material',lessonFormat:'activities-v2',lessonTransport:'runtime-v1',runtimeLanguage:'python',learningRequest:{...learningRequest,subject:{kind:'language',key:'python',title:'Python'}},node:{outcome:'Сложение чисел'},recentMaterials:[]};
const prose={overview:{title:'Числа',body:'Первый пример выводит число',explanation:'print показывает результат'},application:{title:'Другой пример',body:'Второй пример выводит другое число',explanation:'Числа в программах различаются'},single:{title:'Полный вывод',prompt:'Какой полный вывод получится?',explanation:'Сравни значение в программе с выводом'},multiple:{title:'Пары',prompt:'Какие пары программы и вывода верны?',explanation:'Программа 1 и программа 2 имеют разные результаты'},find:{title:'Ошибка',prompt:'Какой фрагмент завершится ошибкой?',explanation:'Обращение к неизвестному имени вызывает ошибку'}};
const physicalInput=value=>value?value.replace(/\n$/,'').split('\n'):[];
function wireGoal(goal){const {tests,...rest}=structuredClone(goal);return {...rest,inputLines:physicalInput(tests[0].stdin),stdout:tests[0].stdout,additionalTests:tests.slice(1).map(test=>({inputLines:physicalInput(test.stdin),stdout:test.stdout}))};}
function fixture(withInput=false){
 const stdin=withInput?'3\n5\n':'';
 const codes=withInput?['a=int(input())\nb=int(input())\nprint(a+b)','a=int(input())\nb=int(input())\nprint(a*b)','a=int(input())\nb=int(input())\nprint(a-b)','print(missing)']:['print(6)','print(9)','print(12)','print(missing)'];
 const references=withInput?['a=int(input())\nb=int(input())\nprint(a+b+1)','a=int(input())\nb=int(input())\nprint(a*b+1)']:['a=5\nb=3\nprint(a+b)','a=7\nb=4\nprint(a+b)'];
 const values=withInput?['8\n','15\n','-2\n','9\n','16\n']:['6\n','9\n','12\n','8\n','11\n'];
 const outputs=new Map([...codes.slice(0,3),...references].map((code,index)=>[code,values[index]]));
 const test=(value)=>({stdin,stdout:value});
 const goals={repair:{title:'Исправление суммы',prompt:'Вычисли требуемую сумму',givens:'Даны числа 5 и 3',tests:[test(values[3])]},write:{title:'Своё вычисление',prompt:'Напиши второе вычисление',givens:'Даны числа 7 и 4',tests:[test(values[4])]}};
 if(withInput){goals.repair.tests.push({stdin:'1\n2\n',stdout:'4\n'});goals.write.tests.push({stdin:'1\n2\n',stdout:'3\n'});}
 const scope={inputRequired:withInput,allowedArithmetic:withInput?['add','multiply','subtract']:['add'],allowedCalls:withInput?['input','int','print']:['print']};
 const model={respond:vi.fn(async request=>{
  const {phase}=request.runtimeLesson;
  if(phase==='scope')return structuredClone(scope);
  if(phase==='bank')return {title:'Вычисления',inputLines:stdin?stdin.trimEnd().split('\n'):[],first:codes[0].split('\n'),second:codes[1].split('\n'),third:codes[2].split('\n'),failing:codes[3].split('\n')};
  if(phase==='goals')return {first:wireGoal(goals.repair),second:wireGoal(goals.write)};
  if(phase==='reference')return {codeLines:references[request.runtimeLesson.facts.goal.title===goals.repair.title?0:1].split('\n')};
  if(phase==='narrative')return structuredClone(prose[request.runtimeLesson.facts.role]);
  throw new Error('Unexpected model phase');
 })};
 const execute=vi.fn(async input=>{
  const code=input.files['main.py'];
  if(code===trustedPythonAnalyzer)return {status:'success',stderr:'',stdout:JSON.stringify(JSON.parse(input.stdin).map(({id,source})=>({id,syntax:true,features:[],arithmetic:[],namedCalls:withInput&&codes.slice(0,3).includes(source)?['input','int','print']:['print'],indirectCalls:false,reboundBuiltins:false,syntacticInputCallSites:withInput&&codes.slice(0,3).includes(source)?2:0,linearInputCallCount:withInput&&codes.slice(0,3).includes(source)?2:0})))};
  if(code===codes[3])return {status:'error',stdout:'',stderr:'NameError: missing is not defined'};
  let stdout=outputs.get(code)??'2\n';
  if(withInput&&input.stdin!==stdin&&references.includes(code))stdout=references.indexOf(code)?'3\n':'4\n';
  return {status:'success',stdout,stderr:''};
 });
 return {model,execute,codes,references,goals,stdin,outputs,scope};
}
it('uses executed answer keys and immutable model goals without speculative code hints',async()=>{
 const f=fixture(),result=await generateRuntimeLesson(context,f.model,f.execute,AbortSignal.timeout(1000));
 expect(result.activitySet.items.map(item=>item.kind)).toEqual(['single-choice','multiple-choice','find-error','repair-code','write-code']);
 const [single,multiple,find,repair,write]=result.activitySet.items;
 expect(single.options[single.answers[0]]).toBe('6\n');
 for(const [index,option]of multiple.options.entries()){
  const match=/Программа (\d) → ([\s\S]*)/.exec(option);
  expect(multiple.answers.includes(index)).toBe(match[2]===f.outputs.get(f.codes[Number(match[1])-1]));
 }
 expect(find.options[find.answers[0]]).toBe('print(missing)');
 expect(repair.starter).toBe(f.codes[2]);
 expect(repair.explanation).toBe(f.goals.repair.prompt+'\n'+f.goals.repair.givens);
 expect(write.explanation).toBe(f.goals.write.prompt+'\n'+f.goals.write.givens);
 expect(result.practice.verification.checks.map(check=>check.tests)).toEqual([f.goals.repair.tests,f.goals.write.tests]);
 expect(f.model.respond.mock.calls.map(([request])=>request.runtimeLesson.phase)).toEqual(['scope','bank','goals','reference','reference','narrative','narrative','narrative','narrative','narrative']);
 for(const reference of f.references)expect(JSON.stringify(result.sections)+JSON.stringify(result.activitySet)).not.toContain(reference.replaceAll('\n','\\n'));
});
it('keeps common input in theory, choice prompts, both fresh observations and independent tests',async()=>{
 const f=fixture(true),result=await generateRuntimeLesson(context,f.model,f.execute,AbortSignal.timeout(1000));
 expect(result.sections.map(section=>section.stdin)).toEqual([f.stdin,f.stdin]);
 for(const item of result.activitySet.items.slice(0,3))expect(item.prompt).toContain(f.stdin);
 for(const code of f.codes){const calls=f.execute.mock.calls.filter(([input])=>input.files['main.py']===code);expect(calls.slice(0,2).map(([input])=>input.stdin)).toEqual([f.stdin,f.stdin]);expect(calls[1][2]).toEqual({fresh:true});}
 expect(result.practice.verification.checks.every(check=>check.tests.length===2)).toBe(true);
});
it('does not adjust a fixed target or request replacement goals when a reference fails',async()=>{
 const f=fixture();f.outputs.set(f.references[0],'999\n');
 await expect(generateRuntimeLesson(context,f.model,f.execute,AbortSignal.timeout(1000))).rejects.toThrow('immutable');
 expect(f.model.respond.mock.calls.map(([request])=>request.runtimeLesson.phase)).toEqual(['scope','bank','goals','reference']);
 expect(f.goals.repair.tests[0].stdout).toBe('8\n');
});
it('keeps execution outages distinct from model defects without another AI request',async()=>{
 const f=fixture();f.execute.mockResolvedValue({status:'unavailable',stdout:'',stderr:''});
 await expect(generateRuntimeLesson(context,f.model,f.execute,AbortSignal.timeout(1000))).rejects.toMatchObject({code:'EXECUTION_UNAVAILABLE'});
 expect(f.model.respond).toHaveBeenCalledTimes(2);
});
it('rejects duplicate test inputs, repeated code goals and hidden solution disclosure',async()=>{
 const f=fixture();f.goals.repair.tests.push(structuredClone(f.goals.repair.tests[0]));
 await expect(generateRuntimeLesson(context,f.model,f.execute,AbortSignal.timeout(1000))).rejects.toThrow('fixed');
 const repeated=fixture();repeated.goals.write.tests=structuredClone(repeated.goals.repair.tests);
 await expect(generateRuntimeLesson(context,repeated.model,repeated.execute,AbortSignal.timeout(1000))).rejects.toThrow('Repeated');
 const leaking=fixture();leaking.model.respond.mockImplementation(async request=>request.runtimeLesson.phase==='scope'?leaking.scope:request.runtimeLesson.phase==='narrative'?{...structuredClone(prose[request.runtimeLesson.facts.role]),...(request.runtimeLesson.facts.role==='single'?{prompt:leaking.references[1]}:{})}:request.runtimeLesson.phase==='bank'?{title:'Вычисления',inputLines:[],first:leaking.codes[0].split('\n'),second:leaking.codes[1].split('\n'),third:leaking.codes[2].split('\n'),failing:leaking.codes[3].split('\n')}:request.runtimeLesson.phase==='goals'?{first:wireGoal(leaking.goals.repair),second:wireGoal(leaking.goals.write)}:{codeLines:leaking.references[request.runtimeLesson.facts.goal.title===leaking.goals.repair.title?0:1].split('\n')});
 await expect(generateRuntimeLesson(context,leaking.model,leaking.execute,AbortSignal.timeout(1000))).rejects.toThrow(/solution|reference/i);
});
it('bounds missing-bank corrections instead of publishing ambiguous answers',async()=>{
 const f=fixture();f.model.respond.mockImplementation(async request=>request.runtimeLesson?.phase==='scope'?f.scope:request.runtimeLesson?.phase==='contrast-target'?{stdout:'10\n'}:request.runtimeLesson?.phase==='bank'?{title:'Вычисления',inputLines:[],first:f.codes[0].split('\n'),second:f.codes[0].split('\n'),third:f.codes[0].split('\n'),failing:f.codes[3].split('\n')}:{codeLines:f.codes[0].split('\n')});
 await expect(generateRuntimeLesson(context,f.model,f.execute,AbortSignal.timeout(1000))).rejects.toThrow('three actual outputs');
 expect(f.model.respond).toHaveBeenCalledTimes(5);
 expect(f.execute).toHaveBeenCalledTimes(4);
 const corrections=f.model.respond.mock.calls.map(([request])=>request.runtimeLesson).filter(request=>request.phase==='contrast');
 expect(corrections[0].facts).not.toHaveProperty('previousRejection');
 expect(corrections[1].facts.previousRejection).toEqual({code:f.codes[0],reason:'repeated-source',actualOutputs:['6\n']});
 expect(corrections[1].facts).not.toEqual(corrections[0].facts);
});
it('private provider phases omit learner source, history and unrelated metadata',()=>{
 const request={...context,privateMetadata:'unrelated profile details',studyFacts:{source:'learner code'},runtimeLesson:{phase:'reference',facts:{goal:{prompt:'fixed goal',tests:[{stdin:'',stdout:'8\n'}]}}}};
 expect(providerContext(request)).not.toHaveProperty('privateMetadata');expect(JSON.stringify(providerContext(request))).not.toContain('learner code');
 expect(providerContext({...request,learningRequest:{...context.learningRequest,goal:'Build an entire game'}}).request).not.toHaveProperty('goal');
 expect(providerSpecification(request).schema.properties.codeLines.maxItems).toBe(16);
 expect(()=>runtimeLessonRequest({...request,lessonTransport:undefined})).toThrow('Unexpected');
 expect(()=>runtimeLessonRequest({...request,runtimeLesson:{phase:'other',facts:{}}})).toThrow('Invalid');
 expect(()=>dynamicContext({...request,runtimeLesson:{phase:'narrative',facts:{}}})).toThrow();
});
it('cancellation after a model response prevents execution and publication',async()=>{
 const f=fixture(),controller=new AbortController(),original=f.model.respond.getMockImplementation();
 f.model.respond.mockImplementation(async request=>{const result=await original(request);controller.abort(new Error('cancelled'));return result;});
 await expect(generateRuntimeLesson(context,f.model,f.execute,controller.signal)).rejects.toThrow('cancelled');
 expect(f.execute).not.toHaveBeenCalled();
});
it('preserves a literal newline escape inside a source string without decoding it into a source line',async()=>{
 const f=fixture();f.codes[0]=String.raw`print("a\nb")`;f.outputs.set(f.codes[0],'a\nb\n');
 const result=await generateRuntimeLesson(context,f.model,f.execute,AbortSignal.timeout(1000));
 expect(result.sections[0].example).toBe(f.codes[0]);
 expect(result.activitySet.items[0].options).toContain('a\nb\n');
 expect(f.execute.mock.calls[0][0].files['main.py']).toBe(f.codes[0]);
});
it('rejects embedded physical newlines in a line item and binds an empty input goal before generation',async()=>{
 const f=fixture();f.model.respond.mockImplementation(request=>request.runtimeLesson.phase==='scope'?f.scope:{title:'Пример',inputLines:[],first:['a=2\nprint(a)'],second:['print(3)'],third:['print(4)'],failing:['print(missing)']});
 await expect(generateRuntimeLesson(context,f.model,f.execute,AbortSignal.timeout(1000))).rejects.toThrow('physical');
 expect(f.execute).not.toHaveBeenCalled();
 const spec=runtimeLessonRequest({...context,runtimeLesson:{phase:'goals',facts:{stdin:''}}});
 expect(spec.schema.properties.first.properties.additionalTests.maxItems).toBe(0);
 expect(spec.schema.properties.first.properties.stdout).toHaveProperty('type','string');
});
it('rejects a reference whose output changes on a fresh execution instead of trusting a cached success',async()=>{
 const f=fixture(),original=f.execute.getMockImplementation();
 f.execute.mockImplementation(async(input,signal,options)=>input.files['main.py']===f.references[0]&&options?.fresh?{status:'success',stdout:'999\n',stderr:''}:original(input,signal,options));
 await expect(generateRuntimeLesson(context,f.model,f.execute,AbortSignal.timeout(1000))).rejects.toThrow('did not repeat');
 expect(f.model.respond.mock.calls.some(([request])=>request.runtimeLesson?.phase==='narrative')).toBe(false);
});
it('labels a logical find-error honestly when every model-authored program executes',async()=>{
 const f=fixture(),original=f.execute.getMockImplementation();f.codes[3]='print(42)';
 f.execute.mockImplementation(async(input,signal,options)=>input.files['main.py']==='print(42)'?{status:'success',stdout:'42\n',stderr:''}:original(input,signal,options));
 const result=await generateRuntimeLesson(context,f.model,f.execute,AbortSignal.timeout(1000));
 const find=result.activitySet.items.find(item=>item.kind==='find-error');
 expect(find.options.every(option=>option.startsWith('Ожидаемый вывод:'))).toBe(true);
 const request=f.model.respond.mock.calls.find(([request])=>request.runtimeLesson?.facts.role==='find')[0];
 expect(request.runtimeLesson.facts.mode).toBe('behavioral');expect(request.runtimeLesson.facts).not.toHaveProperty('diagnostic');
 expect(runtimeLessonRequest(request).instructions).toContain('NOT a syntax/runtime error');
});
it('tests a repair candidate on its own independent input instead of borrowing the example output',async()=>{
 const f=fixture(true),original=f.execute.getMockImplementation();
 f.references[0]='x=int(input())\ny=int(input())\nprint(x*y+1)';
 f.goals.repair.tests=[{stdin:'1\n0\n',stdout:'1\n'},{stdin:'2\n0\n',stdout:'1\n'}];
 f.goals.repair.givens='Считай два числа, умножь и прибавь единицу';
 f.execute.mockImplementation(async(input,signal,options)=>{
  const code=input.files['main.py'],[a,b]=input.stdin.trim().split('\n').map(Number);
  if(code===f.references[0])return {status:'success',stdout:(a*b+1)+'\n',stderr:''};
  if(code===f.codes[2])return {status:'success',stdout:(a-b)+'\n',stderr:''};
  return original(input,signal,options);
 });
 const result=await generateRuntimeLesson(context,f.model,f.execute,AbortSignal.timeout(1000));
 expect(result.activitySet.items.find(item=>item.kind==='repair-code').starter).toBe(f.codes[3]);
 expect(f.execute.mock.calls.some(([input])=>input.files['main.py']===f.codes[2]&&input.stdin==='1\n0\n')).toBe(true);
 expect(result.practice.verification.checks[0].tests).toEqual(f.goals.repair.tests);
});
it('requests one narrow prose correction when theory copies the displayed source',async()=>{
 const f=fixture(),original=f.model.respond.getMockImplementation();
 f.model.respond.mockImplementation(async request=>request.runtimeLesson.phase==='narrative'&&request.runtimeLesson.facts.role==='overview'&&!request.runtimeLesson.facts.correction?{...prose.overview,body:f.codes[0]}:original(request));
 const result=await generateRuntimeLesson(context,f.model,f.execute,AbortSignal.timeout(1000));
 expect(result.sections[0].body).toBe(prose.overview.body);
 const correction=f.model.respond.mock.calls.find(([request])=>request.runtimeLesson?.facts.correction)[0];
 expect(correction.runtimeLesson.facts.correction).toBe('explain-in-prose');
 expect(runtimeLessonRequest(correction).instructions).toContain('UI already displays source separately');
});
it('does not mutate a provider response that may be shared by its cache',async()=>{
 const f=fixture(),original=f.model.respond.getMockImplementation();
 const bank=await original({...context,runtimeLesson:{phase:'bank',facts:{}}});
 f.model.respond.mockImplementation(request=>request.runtimeLesson.phase==='bank'?bank:original(request));
 await generateRuntimeLesson(context,f.model,f.execute,AbortSignal.timeout(1000));
 expect(bank).not.toHaveProperty('stdin');
 await expect(generateRuntimeLesson(context,f.model,f.execute,AbortSignal.timeout(1000))).resolves.toHaveProperty('activitySet');
});
it('gives each prose fragment confirmed input facts without counting unused lines or leaking references',async()=>{
 const f=fixture(true),original=f.model.respond.getMockImplementation();
 f.model.respond.mockImplementation(async request=>{
  const result=await original(request);
  if(request.runtimeLesson.phase==='bank')result.inputLines.push('99');
  return result;
 });
 await generateRuntimeLesson(context,f.model,f.execute,AbortSignal.timeout(1000));
 const requests=f.model.respond.mock.calls.map(([request])=>request).filter(request=>request.runtimeLesson.phase==='narrative');
 expect(requests[0].runtimeLesson.facts.stdin).toBe('3\n5\n99\n');
 expect(requests[0].runtimeLesson.facts.sourceFacts.confirmedLinearInputCalls).toBe(2);
 expect(requests.find(request=>request.runtimeLesson.facts.role==='find').runtimeLesson.facts.sourceFacts.confirmedLinearInputCalls).toBeNull();
 expect(requests.every(request=>f.references.every(reference=>!JSON.stringify(request.runtimeLesson.facts).includes(JSON.stringify(reference).slice(1,-1))))).toBe(true);
 expect(runtimeLessonRequest(requests[0]).instructions).toContain('consumption is unknown');
 expect(f.execute.mock.calls.filter(([input])=>input.files['main.py']===trustedPythonAnalyzer)).toHaveLength(1);
});
it('does not ask the model to explain a failed source-analysis service',async()=>{
 const f=fixture(),original=f.execute.getMockImplementation();
 f.execute.mockImplementation(input=>input.files['main.py']===trustedPythonAnalyzer?{status:'error',stdout:'',stderr:'service failure'}:original(input));
 await expect(generateRuntimeLesson(context,f.model,f.execute,AbortSignal.timeout(1000))).rejects.toMatchObject({code:'EXECUTION_UNAVAILABLE'});
 expect(f.model.respond.mock.calls.map(([request])=>request.runtimeLesson.phase)).toEqual(['scope','bank','goals','reference','reference']);
});

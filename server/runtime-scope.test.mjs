import {test} from 'vitest';
import assert from 'node:assert/strict';
import {generateRuntimeLesson,runtimeLessonRequest} from './runtime-lesson.mjs';
const context={intent:'curriculum-material',lessonFormat:'activities-v2',lessonTransport:'runtime-v1',runtimeLanguage:'python',learningRequest:{subject:{kind:'language',key:'python',title:'Python'},goal:'Small programs',level:'beginner',style:'examples',locale:'en'},node:{title:'Addition',outcome:'Assign integers, add and print'},recentMaterials:[],variationSeed:'synthetic'};
function fixture({duplicate=false,violation=false,badInput=false,wrongTarget=false}={}){
 const calls=[],executions=[];
 const reference=['a=2\nb=3\nprint(a+b)','a=3\nb=4\nprint(a+b)'];
 const outputs=new Map([['print(1)','1\n'],['print(2)','2\n'],['print(3)','3\n'],['print(4)','4\n'],[reference[0],'5\n'],[reference[1],'7\n']]);
 const provider={respond:async request=>{
  const {phase,facts}=request.runtimeLesson;calls.push({phase,facts});
  if(phase==='scope')return {inputRequired:false,allowedArithmetic:['add'],allowedCalls:['print']};
  if(phase==='bank')return {title:'Addition',inputLines:badInput?['unused']:[],first:['print(1)'],second:['print(2)'],third:[duplicate?'print(2)':'print(3)'],failing:['print(missing)']};
  if(phase==='contrast-target')return {stdout:wrongTarget?'9\n':'4\n'};
  if(phase==='contrast')return {codeLines:['print(4)']};
  if(phase==='goals')return {first:{title:'First sum',prompt:'Compute the sum of two integers',givens:'The integers are 2 and 3',inputLines:[],stdout:'5\n',additionalTests:[]},second:{title:'Second sum',prompt:'Compute the next sum of two integers',givens:'The integers are 3 and 4',inputLines:[],stdout:'7\n',additionalTests:[]}};
  if(phase==='reference')return {codeLines:reference[facts.goal.title==='First sum'?0:1].split('\n')};
  if(phase==='narrative')return ['overview','application'].includes(facts.role)?{title:facts.role,body:facts.role==='overview'?'The first program displays its integer':'The other program displays a different integer',explanation:'print displays a value'}:{title:facts.role,prompt:facts.role==='find'?'Which program has an undefined name?':'Which output or program/output pair is correct?',explanation:'Use the observed output of the numbered program'};
  throw new Error('Unexpected phase');
 }};
 const execute=async input=>{
  executions.push(input);
  const code=input.files['main.py'];
  if(code.startsWith('import ast, json'))return {status:'success',stdout:JSON.stringify(JSON.parse(input.stdin).map(({id,source})=>({id,syntax:true,features:[],arithmetic:violation&&source===reference[0]?['multiply']:[],namedCalls:['print'],indirectCalls:false,reboundBuiltins:false,syntacticInputCallSites:0,linearInputCallCount:0}))),stderr:''};
  if(code==='print(missing)')return {status:'error',stdout:'',stderr:'NameError: missing'};
  return {status:'success',stdout:outputs.get(code)??'999\n',stderr:''};
 };
 return {calls,provider,execute,executions};
}
test('scoped coordinator keeps all five exercise forms, immutable goals and private references',async()=>{
 const f=fixture();
 const result=await generateRuntimeLesson(context,f.provider,f.execute,AbortSignal.timeout(2000));
 assert.equal(result.activitySet.items.length,5);
 assert.equal(f.calls[0].phase,'scope');
 assert.equal(f.calls.find(call=>call.phase==='narrative').facts.sourceFacts.confirmedLinearInputCalls,0);
 assert.equal(runtimeLessonRequest({...context,runtimeLesson:{phase:'bank',facts:{scope:f.calls[1].facts.scope}}}).schema.properties.inputLines.maxItems,0);
});
test('a repeated output requests physical-line contrast with actual observations',async()=>{
 const f=fixture({duplicate:true});
 await generateRuntimeLesson(context,f.provider,f.execute,AbortSignal.timeout(2000));
 const contrast=f.calls.find(call=>call.phase==='contrast');assert.ok(contrast);
 assert.deepEqual(contrast.facts.avoidOutputs,['1\n','2\n']);
 assert.deepEqual(runtimeLessonRequest({...context,runtimeLesson:contrast}).schema.required,['codeLines']);
});
test('a new operation in a fixed reference fails before publishing or generating narrative',async()=>{
 const f=fixture({violation:true});
 await assert.rejects(generateRuntimeLesson(context,f.provider,f.execute,AbortSignal.timeout(2000)),/outside model-proposed lesson scope/);
 assert.equal(f.calls.some(call=>call.phase==='narrative'),false);
});
test('non-input topic cannot silently acquire input data or substitute a prepared lesson',async()=>{
 const f=fixture({badInput:true});
 await assert.rejects(generateRuntimeLesson(context,f.provider,f.execute,AbortSignal.timeout(2000)),/Bank input contradicts/);
 assert.deepEqual(f.calls.map(call=>call.phase),['scope','bank']);
});
test('a different actual output cannot replace the fixed contrast target, and a rejected source is not re-executed',async()=>{
 const f=fixture({duplicate:true,wrongTarget:true});
 await assert.rejects(generateRuntimeLesson(context,f.provider,f.execute,AbortSignal.timeout(2000)),/three actual outputs/);
 const attempts=f.calls.filter(call=>call.phase==='contrast');
 assert.deepEqual(attempts.map(call=>call.facts.targetStdout),['9\n','9\n']);
 assert.equal(attempts[1].facts.previousRejection.reason,'wrong-target-output');
 assert.deepEqual(attempts[1].facts.previousRejection.actualOutputs,['4\n']);
 assert.equal(f.calls.filter(call=>call.phase==='contrast-target').length,1);
 assert.equal(f.executions.filter(input=>input.files['main.py']==='print(4)').length,2);
 assert.equal(f.calls.some(call=>call.phase==='goals'||call.phase==='narrative'),false);
});

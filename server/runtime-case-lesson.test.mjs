import {sourceEditCandidates} from './source-edit.mjs';
import {goalApprovalKeys} from './goal-approval.mjs';
import {test} from 'vitest';
import assert from 'node:assert/strict';
import {generateRuntimeCaseLesson,runtimeCaseLessonRequest} from './runtime-case-lesson.mjs';
const context={intent:'curriculum-material',lessonFormat:'activities-v2',lessonTransport:'runtime-cases-v1',runtimeLanguage:'python',learningRequest:{subject:{kind:'language',key:'python',title:'Python'},goal:'Small programs',level:'beginner',style:'examples',locale:'en'},node:{title:'Input sums',outcome:'Read integers, add and print'},prerequisiteTopics:['print','int','variables'],recentMaterials:[],variationSeed:'synthetic-case-check'};
function fixture({unclearStemOnce=false,badFourth=false,wrongReference=false,leak=false,untaughtGoalOnce=false,duplicateReplacement=false,extraReferenceFeatures=false,ignoredInput=false,duplicateDataset=false,badOracleOnce=false,badSourceOnce=false,echoStemOnce=false}={}){
 const calls=[],two='a=int(input())\nb=int(input())\nprint(a+b)',three='a=int(input())\nb=int(input())\nc=int(input())\nprint(a+b+c)',four='a=int(input())\nb=int(input())\nc=int(input())\nd=int(input())\nprint(a+b+c+d)';
 const encode=(code,inputLines)=>({codeLines:code.split('\n'),inputLines});
 const wire=(goal,calculated)=>{const {stdout,givens,additionalTests,...rest}=structuredClone(goal);return {...rest,...(calculated?{}:{outputLines:stdout.slice(0,-1).split('\n')}),additionalTests:additionalTests.map(({stdout,...test})=>({...test,...(calculated?{}:{outputLines:stdout.slice(0,-1).split('\n')})}))};};
 const goals={first:{title:'Three values',prompt:'Add exactly three input integers',givens:'Read one integer per line',inputLines:['1','2','3'],stdout:'6\n',additionalTests:[{inputLines:['2','3','4'],stdout:'9\n'}]},second:{title:'Four values',prompt:'Add exactly four input integers',givens:'Read one integer per line',inputLines:['1','2','3','4'],stdout:'10\n',additionalTests:[{inputLines:['2','3','4','5'],stdout:'14\n'}]}};
 const provider={respond:async request=>{
  runtimeCaseLessonRequest(request);const {phase,facts}=request.runtimeLesson;calls.push({phase,facts});
  if(phase==='input-intent')return {inputRequired:true};
  if(phase==='approve-constructs')return Object.fromEntries(facts.candidates.map(item=>[item.id,true]));
  if(phase==='scope')return {inputRequired:true,allowedArithmetic:['add'],allowedCalls:['input','int','print'],allowedFeatures:extraReferenceFeatures?['branch','comparison']:[]};
  if(phase==='bank')return {title:'Independent input examples',first:encode(ignoredInput?'print(3)':two,['1','2']),second:encode(two,['3','4']),third:encode(two,['5','6']),failing:badFourth?encode(two,['bad','2']):encode('print(missing)',['1','2'])};
  if(phase==='source-edit')return {tokenId:sourceEditCandidates(facts.workingSource).find(token=>token.name==='print').id,identifier:'missing_print'};
  if(phase==='broken-case')return {codeLines:['print(missing)']};
  if(phase==='goal-input-plan')return facts.role?{inputCount:4}:{firstCount:3,secondCount:4};
  if(phase==='goal-oracle-plan'){if(badOracleOnce&&facts.role==='second'&&!facts.previousExpression)return {second:'x3+x4'};return Object.fromEntries(Object.entries(facts.counts).map(([role,count])=>[role,Array.from({length:count},(_,i)=>'x'+i).join('+')]));}
  if(phase==='goals'){const draft=wire(goals[facts.role],Boolean(facts.oracle));if(duplicateDataset&&facts.role==='second')draft.additionalTests[0].inputLines=[...draft.inputLines];return draft;}
  if(phase==='goal-data-repair')return {additionalTests:structuredClone(goals[facts.role].additionalTests.map(({inputLines})=>({inputLines})))};
  if(phase==='goal-approval'){const rejected=untaughtGoalOnce&&calls.filter(call=>call.phase==='goal-approval').length===1;return facts.oracles?{first:true,second:!rejected}:{...Object.fromEntries(goalApprovalKeys.map(key=>[key,false])),secondNeedsBranch:rejected,secondNeedsComparison:rejected};}
  if(phase==='replace-goal')return wire(duplicateReplacement&&calls.filter(call=>call.phase==='replace-goal').length===1?goals.first:goals.second,Boolean(facts.oracle));
  if(phase==='reference')return {codeLines:(badSourceOnce&&facts.goal.title==='Four values'&&!facts.correction?two:facts.goal.title==='Three values'?three:four).split('\n')};
  if(phase==='narrative')return ['overview','application'].includes(facts.role)?{title:facts.role,body:facts.role==='overview'?'The first example adds its two input values':'The next example applies the same operation to other input values',explanation:'The supplied input determines the result'}:{title:facts.role,prompt:unclearStemOnce&&facts.role==='single'&&!facts.correction?'Read integers and print their sum':echoStemOnce&&facts.role==='single'&&!facts.correction?'What is the output?\n'+two:leak&&facts.role==='single'?'What is the output?\n'+three:facts.role==='find'?'Which program/input case fails?':'Which complete output or numbered program/output pair is correct?',explanation:'Use the shown input for this numbered case'};
  throw new Error('Unexpected phase: '+phase);
 }};
 const execute=async input=>{
  const source=input.files['main.py'];
  if(source.startsWith('import ast, json'))return {status:'success',stderr:'',stdout:JSON.stringify(JSON.parse(input.stdin).map(({id,source})=>{const reads=source===two?2:source===three?3:source===four?4:source.includes('missing_print')?2:0;return {id,syntax:true,features:extraReferenceFeatures&&source===three?['branch','comparison']:[],arithmetic:reads?['add']:[],namedCalls:source.includes('missing_print')?['input','int','missing_print']:reads?['input','int','print']:['print'],indirectCalls:false,reboundBuiltins:false,syntacticInputCallSites:reads,linearInputCallCount:reads};}))};
  if(source==='print(missing)'||source.includes('missing_print'))return {status:'error',stdout:'',stderr:'NameError: missing'};
  const reads=source===two?2:source===three?3:source===four?4:0;
  if(!reads)return {status:'success',stdout:'999\n',stderr:''};
  const values=input.stdin.trim().split('\n').slice(0,reads).map(Number);
  if(values.some(value=>!Number.isFinite(value))||values.length!==reads)return {status:'error',stdout:'',stderr:'ValueError: input is not an integer'};
  return {status:'success',stdout:(wrongReference&&source===three?999:values.reduce((sum,value)=>sum+value,0))+'\n',stderr:''};
 };
 return {provider,execute,calls,two,three,goals};
}
test('same source and different inputs retain all five forms, exact theory input and correct pairs',async()=>{
 const f=fixture(),result=await generateRuntimeCaseLesson(context,f.provider,f.execute,AbortSignal.timeout(2000));
 assert.deepEqual(result.sections.map(section=>section.stdin),['1\n2\n','3\n4\n']);
 assert.equal(result.sections[0].example,result.sections[1].example);
 assert.deepEqual(result.activitySet.items.map(item=>item.kind),['single-choice','multiple-choice','find-error','repair-code','write-code']);
 const multiple=result.activitySet.items[1];assert.match(multiple.prompt,/1\n2\n/);assert.match(multiple.prompt,/3\n4\n/);
 assert.deepEqual(multiple.answers.map(index=>multiple.options[index]).sort(),['Program 1 → 3\n','Program 2 → 7\n']);
 assert.equal(result.practice.verification.checks[0].tests[0].stdin,'1\n2\n3\n');
 assert.equal(f.calls.some(call=>call.phase==='case'),false);
});
test('bad input in a working source is replaced with an actual source defect on verified input',async()=>{
 const f=fixture({badFourth:true});await generateRuntimeCaseLesson(context,f.provider,f.execute,AbortSignal.timeout(2000));
 const find=f.calls.find(call=>call.phase==='narrative'&&call.facts.role==='find');
 assert.equal(find.facts.code,f.two.replace('print','missing_print'));assert.equal(find.facts.stdin,'1\n2\n');
 assert.equal(find.facts.sourceFacts.confirmedLinearInputCalls,null);
 assert.match(find.facts.diagnostic,/NameError/);assert.equal(f.calls.filter(call=>call.phase==='source-edit').length,1);
});
test('independent tests remain fixed when a reference implementation fails',async()=>{
 const f=fixture({wrongReference:true});
 await assert.rejects(generateRuntimeCaseLesson(context,f.provider,f.execute,AbortSignal.timeout(2000)),/immutable/);
 assert.equal(f.goals.first.stdout,'6\n');assert.equal(f.calls.filter(call=>call.phase==='goals').length,2);
 assert.equal(f.calls.some(call=>call.phase==='narrative'),false);
});
test('narrative cannot expose a hidden complete reference before help',async()=>{
 const f=fixture({leak:true});
 await assert.rejects(generateRuntimeCaseLesson(context,f.provider,f.execute,AbortSignal.timeout(2000)),/Hidden reference/);
});
test('an untaught feature proposal is replaced before acceptance or reference generation',async()=>{
 const f=fixture({untaughtGoalOnce:true});await generateRuntimeCaseLesson(context,f.provider,f.execute,AbortSignal.timeout(2000));
 const approvals=f.calls.filter(call=>call.phase==='goal-approval');assert.equal(approvals.length,2);
 const replacement=f.calls.find(call=>call.phase==='replace-goal');assert.equal(replacement.facts.role,'second');
 assert.equal(replacement.facts.acceptedGoal.title,'Three values');
 assert.ok(f.calls.indexOf(approvals[1])<f.calls.findIndex(call=>call.phase==='reference'));
 assert.equal(f.goals.first.stdout,'6\n');
});
test('a reference cannot add syntax constructs absent from the accepted examples',async()=>{
 const f=fixture({extraReferenceFeatures:true});
 await assert.rejects(generateRuntimeCaseLesson(context,f.provider,f.execute,AbortSignal.timeout(2000)),/outside proposed scope/);
 assert.equal(f.calls.some(call=>call.phase==='narrative'),false);
});
test('a copied replacement contradicting its selected input plan is rejected before references',async()=>{
 const f=fixture({untaughtGoalOnce:true,duplicateReplacement:true});
 await assert.rejects(generateRuntimeCaseLesson(context,f.provider,f.execute,AbortSignal.timeout(2000)),/input-count plan/);
 assert.equal(f.calls.filter(call=>call.phase==='replace-goal').length,1);
 assert.equal(f.calls.some(call=>call.phase==='reference'),false);
 assert.equal(f.goals.first.stdout,'6\n');
});
test('an input topic cannot use a successful constant program that ignores supplied input',async()=>{
 const f=fixture({ignoredInput:true});
 await assert.rejects(generateRuntimeCaseLesson(context,f.provider,f.execute,AbortSignal.timeout(2000)),/Bank source outside accepted constructs/);
 assert.equal(f.calls.some(call=>call.phase==='goals'),false);
});
test('only additional datasets are corrected before references, keeping the semantic task and primary input',async()=>{
 const f=fixture({duplicateDataset:true});
 const result=await generateRuntimeCaseLesson(context,f.provider,f.execute,AbortSignal.timeout(2000));
 const repairs=f.calls.filter(call=>call.phase==='goal-data-repair');assert.equal(repairs.length,1);
 assert.deepEqual(repairs[0].facts.primaryInputLines,['1','2','3','4']);
 const reference=f.calls.find(call=>call.phase==='reference'&&call.facts.goal.title==='Four values');
 assert.equal(reference.facts.goal.prompt,'Add exactly four input integers');
 assert.equal(reference.facts.goal.tests[0].stdin,'1\n2\n3\n4\n');assert.equal(reference.facts.goal.tests[0].stdout,'10\n');
 assert.equal(reference.facts.goal.tests[1].stdout,'14\n');
 assert.ok(f.calls.indexOf(repairs[0])<f.calls.indexOf(reference));
 assert.match(result.activitySet.items[4].prompt,/Required formula: x0\+x1\+x2\+x3/);
});
test('an invalid expression is corrected alone before requirements or source code exist',async()=>{
 const f=fixture({badOracleOnce:true});await generateRuntimeCaseLesson(context,f.provider,f.execute,AbortSignal.timeout(2000));
 const plans=f.calls.filter(call=>call.phase==='goal-oracle-plan');assert.equal(plans.length,3);
 assert.equal(plans.filter(call=>call.facts.role==='first').length,1);
 assert.equal(plans[2].facts.previousExpression,'x3+x4');
 assert.ok(f.calls.indexOf(plans[2])<f.calls.findIndex(call=>call.phase==='goals'));
});
test('a reference with the wrong read count is corrected alone with unchanged goals and tests',async()=>{
 const f=fixture({badSourceOnce:true});const result=await generateRuntimeCaseLesson(context,f.provider,f.execute,AbortSignal.timeout(2000));
 const refs=f.calls.filter(call=>call.phase==='reference');assert.equal(refs.length,3);
 assert.deepEqual(refs[2].facts.goal,refs[1].facts.goal);
 assert.ok(refs[2].facts.correction.violations.some(item=>item.kind==='input-count'));
 assert.equal(result.practice.verification.checks[1].tests[0].stdout,'10\n');
});
test('the model stem never duplicates rendered code and primary inputs are displayed once',async()=>{
 const f=fixture({echoStemOnce:true}),result=await generateRuntimeCaseLesson(context,f.provider,f.execute,AbortSignal.timeout(2000));
 assert.equal(f.calls.filter(call=>call.phase==='narrative'&&call.facts.role==='single').length,2);
 assert.equal(result.activitySet.items[0].prompt.split(f.two).length-1,1);
 assert.equal(result.activitySet.items[3].prompt.split('1\n2\n3\n').length-1,1);
});

test('a topic description is repaired once into a clear question before rendering',async()=>{
 const f=fixture({unclearStemOnce:true}),result=await generateRuntimeCaseLesson(context,f.provider,f.execute,AbortSignal.timeout(2000));
 assert.equal(f.calls.filter(call=>call.phase==='narrative'&&call.facts.role==='single').length,2);
 assert.match(result.activitySet.items[0].prompt,/Which complete output/);
});

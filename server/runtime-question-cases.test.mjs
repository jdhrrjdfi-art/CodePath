import {test} from 'vitest';
import assert from 'node:assert/strict';
import {inspectRuntimeCases,mergeRuntimeCasePools,selectRuntimeCaseQuestions,sourceErrorPool,questionStemMatches} from './runtime-question-cases.mjs';
test('finding a code defect cannot relabel rejected input or an output label as faulty source',()=>{
 const working={code:'print(int(input()))',stdin:'3\n'},defect={code:'print(missing)',stdin:'3\n'};
 const pool={kind:'runtime-cases-v1',language:'python',groups:[{stdout:'3\n',programs:[working]}],broken:[{...working,stdin:'bad\n'},defect,{code:'print(other)',stdin:'unverified\n'},{code:'print(a + b)]}</think>',stdin:'3\n'}]};
 assert.deepEqual(sourceErrorPool(pool).broken,[defect]);assert.equal(pool.broken.length,4);
});
const code='a=int(input())\nb=int(input())\nprint(a+b)';
const cases=[{code,stdin:'1\n2\n'},{code,stdin:'3\n4\n'},{code,stdin:'5\n6\n'},{code:'BROKEN',stdin:''}];
const signal=()=>AbortSignal.timeout(30000);
const execute=async input=>input.files['main.py']==='BROKEN'?{status:'error',stdout:'',stderr:'SyntaxError'}:{status:'success',stdout:input.stdin.trim().split('\n').map(Number).reduce((a,b)=>a+b,0)+'\n',stderr:''};
test('the same source with three own inputs yields distinct cases and truthful shuffled keys',async()=>{
 const pool=await inspectRuntimeCases(cases,'python',execute,signal());
 assert.deepEqual(pool.groups.map(group=>group.stdout),['3\n','7\n','11\n']);
 const selected=selectRuntimeCaseQuestions(pool);
 assert.equal(selected.single.outputs[selected.single.answer],selected.single.case.stdout);
 for(const [index,pair]of selected.multiple.pairs.entries())assert.equal(pair.stdout===pair.case.stdout,selected.multiple.answers.includes(index));
 assert.equal(selected.findError.cases[selected.findError.answer].code,'BROKEN');
 assert.equal(new Set(pool.groups.flatMap(group=>group.programs.map(item=>item.id))).size,3);
});
test('only identical source/input cases deduplicate; repeat observation bypasses the request cache',async()=>{
 const seen=[];
 await inspectRuntimeCases([cases[0],cases[0],cases[1]],'python',async(input,s,options)=>{seen.push({stdin:input.stdin,fresh:options?.fresh});return execute(input);},signal());
 assert.equal(seen.length,4);assert.equal(seen.filter(item=>item.fresh).length,2);
 assert.equal(seen.filter(item=>item.stdin===cases[0].stdin).length,2);
});
test('merge retains different inputs and rejects contradictory observations of one exact case',async()=>{
 const first=await inspectRuntimeCases([cases[0]],'python',execute,signal()),second=await inspectRuntimeCases([cases[1]],'python',execute,signal());
 assert.equal(mergeRuntimeCasePools([first,second]).groups.length,2);
 const changed=await inspectRuntimeCases([cases[0]],'python',async()=>({status:'success',stdout:'999\n',stderr:''}),signal());
 assert.throws(()=>mergeRuntimeCasePools([first,changed]),/changed its observed result/);
});
test('logical mismatch carries each actual input and never invents a compiler diagnostic',async()=>{
 const pool=await inspectRuntimeCases(cases.slice(0,3),'python',execute,signal());
 const find=selectRuntimeCaseQuestions(pool,{allowBehavioral:true}).findError;
 assert.equal(find.mode,'behavioral');assert.equal(find.diagnostic,undefined);
 for(let index=0;index<find.cases.length;index++)assert.equal(find.cases[index].stdout!==find.expectations[index],index===find.answer);
});
test('execution is bounded to two concurrent cases and drains cancelled siblings before returning',async()=>{
 let active=0,peak=0;
 const slow=async(input,s)=>{active++;peak=Math.max(peak,active);try{await new Promise(resolve=>setTimeout(resolve,5));s.throwIfAborted();return execute(input);}finally{active--;}};
 await inspectRuntimeCases(cases,'python',slow,signal());assert.equal(active,0);assert.equal(peak,2);
 await assert.rejects(inspectRuntimeCases(cases,'python',async(input,s)=>input.stdin===cases[1].stdin?{status:'unavailable',stdout:'',stderr:''}:slow(input,s),signal()),{code:'EXECUTION_UNAVAILABLE'});
 assert.equal(active,0);
});

test('question stems ask for the actual answer category rather than repeating the learner goal',()=>{
 for(const role of ['single','find'])assert.equal(questionStemMatches(role,'Считывать целые числа через input, складывать и выводить результат'),false);
 for(const [role,text] of [['single','Какой результат выведет программа?'],['find','В какой программе есть ошибка?'],['multiple','Выбери правильные пары программ и выводов'],['multiple','Какие пары программ и выводов верны?'],['single','What is the complete output?'],['find','Which program fails?'],['multiple','Which program/output pairs match?']])assert.equal(questionStemMatches(role,text),true);
 assert.equal(questionStemMatches('find','Какой вывод программы?'),false);
});

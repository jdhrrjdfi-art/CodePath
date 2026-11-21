import {expect,it} from 'vitest';
import {execFileSync} from 'node:child_process';
import {inspectChoiceCodePool,inspectRuntimeQuestionPrograms,mergeRuntimeQuestionPools,selectChoicePrograms,selectRuntimeQuestions,choicePoolSources,generateChoiceCodePool,generateNodeChoiceCorrections} from './choice-code-pool.mjs';
import {providerContext,providerSpecification} from './provider-contract.mjs';
import {generationTokens} from '../src/content/dynamic-contract.mjs';
const sources=['program-a','program-a-equivalent','program-b','program-c','program-error'];
it('executes only the explicit bounded code fields and rejects extra prose or missing fields',()=>{
 const draft=Object.fromEntries(['equivalentA','equivalentB','differentA','differentB','broken'].map((key,index)=>[key,sources[index]]));
 expect(choicePoolSources(draft)).toEqual(sources);expect(()=>choicePoolSources({...draft,explanation:'Not a program'})).toThrow();expect(()=>choicePoolSources({...draft,broken:null})).toThrow();
});
it('keeps the pool request internal and excludes learner source and unrelated history',()=>{
 const context={intent:'curriculum-material',lessonFormat:'activities-v2',lessonTransport:'grounded-v1',choicePoolDraft:true,runtimeLanguage:'python',learningRequest:{subject:{title:'Python'},locale:'ru'},node:{outcome:'Print strings'},variationSeed:'synthetic-seed',studentCode:'private-draft',history:['private-history']};
 expect(providerSpecification(context).schema.required).toHaveLength(5);expect(generationTokens(context)).toBe(1200);
 expect(providerContext(context)).toEqual({learningRequest:context.learningRequest,node:context.node,prerequisiteTopics:[],variationSeed:'synthetic-seed'});
 expect(()=>providerSpecification({...context,lessonTransport:undefined})).toThrow('Unexpected');expect(()=>providerContext({...context,runtimeLanguage:'unknown'})).toThrow('Unexpected');
});
const run=async input=>{
 const code=Object.values(input.files)[0];
 return code==='program-error'?{status:'error',stdout:'',stderr:'Real controlled syntax error'}:{status:'success',stdout:code==='program-a'||code==='program-a-equivalent'?'A\n':code==='program-b'?'B\n':'C\n',stderr:''};
};
it('keeps declared input in both actual observations and never merges questions with a different input',async()=>{
 const calls=[],execute=async(input,_signal,options)=>{calls.push({stdin:input.stdin,fresh:options?.fresh===true});return input.files['main.py']==='broken'?{status:'error',stdout:'',stderr:'TypeError'}:{status:'success',stdout:input.files['main.py']==='sum'?'8\n':input.files['main.py']==='difference'?'-2\n':'15\n',stderr:''};};
 const signal=AbortSignal.timeout(1000),first=await inspectRuntimeQuestionPrograms(['sum','difference'],'python',execute,signal,{stdin:'3\n5\n'}),second=await inspectRuntimeQuestionPrograms(['product','broken'],'python',execute,signal,{stdin:'3\n5\n'});
 const merged=mergeRuntimeQuestionPools([first,second]),questions=selectRuntimeQuestions(merged);
 expect(merged.stdin).toBe('3\n5\n');expect(questions.findError.codes[questions.findError.answer]).toBe('broken');
 expect(calls).toHaveLength(8);expect(calls.every(call=>call.stdin==='3\n5\n')).toBe(true);expect(calls.filter(call=>call.fresh)).toHaveLength(4);
 expect(()=>mergeRuntimeQuestionPools([first,{...second,stdin:'9\n'}])).toThrow('same language and input');
 expect(()=>mergeRuntimeQuestionPools([first,{...second,language:'javascript'}])).toThrow('same language and input');
});
it.each([false,true])('reports an unavailable choice executor as infrastructure, including on a fresh repeat (%s)',async onRepeat=>{
 let calls=0;const execute=async()=>++calls===1&&onRepeat?{status:'success',stdout:'8\n',stderr:''}:{status:'unavailable',stdout:'',stderr:''};
 await expect(inspectRuntimeQuestionPrograms(['source'],'python',execute,AbortSignal.timeout(1000))).rejects.toMatchObject({code:'EXECUTION_UNAVAILABLE'});
 expect(calls).toBe(onRepeat?2:1);
});
it('derives all question keys from executed programs even with no equivalent pair or model-provided answers',async()=>{
 const source=['one','two','three','four','broken'],outputs=new Map([['one','8\n'],['two','9\n'],['three','15\n'],['four','Result: 15\n']]);
 const execute=async input=>outputs.has(input.files['main.py'])?{status:'success',stdout:outputs.get(input.files['main.py']),stderr:''}:{status:'error',stdout:'',stderr:'Actual TypeError'};
 const pool=await inspectChoiceCodePool(source,'python',execute,AbortSignal.timeout(1000));
 expect(()=>selectChoicePrograms(pool)).toThrow('equivalent pair');
 const questions=selectRuntimeQuestions(pool);
 expect(questions.single.outputs[questions.single.answer]).toBe(outputs.get(questions.single.code));
 expect(questions.multiple.pairs.flatMap((pair,index)=>outputs.get(pair.code)===pair.stdout?[index]:[])).toEqual(questions.multiple.answers);
 expect(questions.multiple.answers).toHaveLength(2);
 expect(questions.findError.codes[questions.findError.answer]).toBe('broken');
 expect(questions.findError.diagnostic).toBe('Actual TypeError');
 expect(()=>selectRuntimeQuestions({...pool,broken:[]})).toThrow('actual error');
 expect(()=>selectRuntimeQuestions({...pool,groups:pool.groups.slice(0,2)})).toThrow('three actual outputs');
});
const stagedContext={intent:'curriculum-material',lessonFormat:'activities-v2',lessonTransport:'grounded-v1',runtimeLanguage:'python',learningRequest:{subject:{title:'Python'}},node:{outcome:'Print strings'}};
it('builds staged choices from executed facts even when model role instructions are ignored',async()=>{
 const outputs=['program-a','program-b','program-error','program-a-equivalent','program-c'];
 const requests=[],executed=[];
 const result=await generateChoiceCodePool(stagedContext,{respond:async context=>{requests.push(context.sourceDraft);return {code:outputs.shift()};}},async input=>{executed.push(input);return run(input);},AbortSignal.timeout(1000));
 expect(requests).toHaveLength(5);expect(executed).toHaveLength(10);
 expect(result.selection.findError.codes[result.selection.findError.answer]).toBe('program-error');
 expect(result.selection.multiple.answers).toHaveLength(2);
 expect(requests[1].targetStdout).toBe('A\n');
});
it('caps repetitive model responses at eight calls, executes duplicates once and never substitutes prepared code',async()=>{
 let calls=0,executions=0;
 await expect(generateChoiceCodePool(stagedContext,{respond:async()=>{calls++;return {code:'program-a'};}},async input=>{executions++;return run(input);},AbortSignal.timeout(1000))).rejects.toThrow('lacks');
 expect(calls).toBe(8);expect(executions).toBe(2);
});
it('stops staged inference immediately for unavailable execution or canceled context',async()=>{
 let calls=0;
 const model={respond:async()=>{calls++;return {code:'program-a'};}};
 await expect(generateChoiceCodePool(stagedContext,model,async()=>({status:'unavailable',stdout:'',stderr:'offline'}),AbortSignal.timeout(1000))).rejects.toThrow('unavailable');
 expect(calls).toBe(1);
 const controller=new AbortController();controller.abort(new Error('Context changed'));
 await expect(generateChoiceCodePool(stagedContext,model,run,controller.signal)).rejects.toThrow('Context changed');expect(calls).toBe(1);
});
it('derives shuffled choice keys from executed outputs and errors, preserving source and language',async()=>{
 const inputs=[];const pool=await inspectChoiceCodePool(sources,'java',async input=>{inputs.push(input);return run(input);},AbortSignal.timeout(1000));
 expect(inputs).toHaveLength(10);expect(inputs.every(input=>input.entry==='Main.java'&&input.language==='java')).toBe(true);
 for(let round=0;round<10;round++){
  const selected=selectChoicePrograms(pool);expect(selected.single.outputs[selected.single.answer]).toBe('A\n');
  expect(selected.multiple.answers.map(index=>selected.multiple.codes[index]).sort()).toEqual(['program-a','program-a-equivalent']);
  expect(selected.findError.codes[selected.findError.answer]).toBe('program-error');expect(selected.findError.diagnostic).toContain('syntax error');
 }
 expect(sources).toEqual(['program-a','program-a-equivalent','program-b','program-c','program-error']);
});
it('does not turn timeout, service failure, excessive output or missing diagnostics into an answer key',async()=>{
 for(const result of [{status:'timeout',stdout:'',stderr:'timeout'},{status:'unavailable',stdout:'',stderr:'offline'},{status:'success',stdout:'A'.repeat(301),stderr:''},{status:'error',stdout:'',stderr:''}])await expect(inspectChoiceCodePool(sources,'python',async()=>result,AbortSignal.timeout(1000))).rejects.toThrow();
});
it('rejects changing output and requests a fresh execution rather than a cached repeat',async()=>{
 let count=0,fresh=false;
 await expect(generateChoiceCodePool(stagedContext,{respond:async()=>({code:'program-a'})},async(input,signal,options)=>{
  count++;if(options?.fresh)fresh=true;
  return {status:'success',stdout:count===1?'A\n':'B\n',stderr:''};
 },AbortSignal.timeout(1000))).rejects.toThrow('did not repeat');
 expect(fresh).toBe(true);expect(count).toBe(2);
});
it('rejects duplicate visible programs, unsupported languages and insufficient output diversity',async()=>{
 await expect(inspectChoiceCodePool(['a','a\n','b','c','d'],'python',run,AbortSignal.timeout(1000))).rejects.toThrow('distinct');
 await expect(inspectChoiceCodePool(sources,'uninstalled-custom-language',run,AbortSignal.timeout(1000))).rejects.toThrow();
 const pool=await inspectChoiceCodePool(sources,'python',async()=>({status:'success',stdout:'same\n',stderr:''}),AbortSignal.timeout(1000));expect(()=>selectChoicePrograms(pool)).toThrow('lacks');
});
it.each([inspectChoiceCodePool,inspectRuntimeQuestionPrograms])('cancels sibling executions after a service failure and waits for cleanup in %s',async inspect=>{
 let canceled=false;
 await expect(inspect(sources,'python',async(input,signal)=>{
  if(Object.values(input.files)[0]==='program-a'){await new Promise(resolve=>setTimeout(resolve,5));throw new Error('worker offline');}
  return new Promise((_,reject)=>signal.addEventListener('abort',()=>{canceled=true;reject(signal.reason);},{once:true}));
 },AbortSignal.timeout(1000))).rejects.toThrow('offline');expect(canceled).toBe(true);
});
it('checks independent general-question programs with at most two concurrent executions',async()=>{
 let active=0,maximum=0;
 const pool=await inspectRuntimeQuestionPrograms(sources,'python',async input=>{
  active++;maximum=Math.max(maximum,active);
  try{await Promise.resolve();return run(input);}finally{active--;}
 },AbortSignal.timeout(1000));
 expect(maximum).toBe(2);expect(active).toBe(0);expect(pool.groups).toHaveLength(3);
});
it('can explicitly ask about a logical output mismatch without inventing an interpreter error',async()=>{
 const pool=await inspectRuntimeQuestionPrograms(sources.slice(0,4),'python',run,AbortSignal.timeout(1000));
 expect(()=>selectRuntimeQuestions(pool)).toThrow('actual error');
 const selected=selectRuntimeQuestions(pool,{allowBehavioral:true}).findError;
 expect(selected.mode).toBe('behavioral');expect(selected).not.toHaveProperty('diagnostic');
 for(const [index,code]of selected.codes.entries()){
  const result=await run({files:{'main.py':code}});
  expect(result.status).toBe('success');
  expect(result.stdout!==selected.expectations[index]).toBe(index===selected.answer);
 }
});

it('replaces repeated Node.js choices with distinct programs and a real failing case within a fixed budget',async()=>{
 const context={...stagedContext,runtimeLanguage:'javascript',learningRequest:{locale:'ru',subject:{title:'JavaScript'}}};
 const draft=['program-a','program-a-equivalent','program-error','program-b'],requests=[];
 const result=await generateNodeChoiceCorrections(context,{respond:async input=>{
  requests.push(input.sourceDraft.kind);return {code:draft.shift()};
 }},run,AbortSignal.timeout(1000),[]);
 expect(requests).toEqual(['contrast','contrast','broken','contrast']);
 const single=result['single-choice'],multiple=result['multiple-choice'],find=result['find-error'];
 expect(single.options[single.answers[0]]).toBe('A\n');
 expect(multiple.answers.map(index=>multiple.options[index]).sort()).toEqual(['Программа 1 → A\n','Программа 2 → B\n']);
 expect(find.options[find.answers[0]]).toBe('program-error');
 expect(find.options).not.toContain('program-a-equivalent');
 expect(find.prompt).toContain('Node.js');
 let calls=0;
 await expect(generateNodeChoiceCorrections(context,{respond:async()=>{
  calls++;return {code:'program-a'};
 }},run,AbortSignal.timeout(1000),[])).rejects.toThrow('Distinct executed error choices unavailable');
 expect(calls).toBe(4);
});

it('reuses only working Node.js options and asks for one defect based on a verified example',async()=>{
 const context={...stagedContext,runtimeLanguage:'javascript',learningRequest:{locale:'ru',subject:{title:'JavaScript'}}};
 const requests=[];
 const execute=async input=>Object.values(input.files)[0]==='timed-out'?{status:'timeout',stdout:'',stderr:''}:run(input);
 const choices=await generateNodeChoiceCorrections(context,{respond:async input=>{
  requests.push(input.sourceDraft);
  return {code:'program-error'};
 }},execute,AbortSignal.timeout(1000),[],['timed-out','program-a','program-a','program-b']);
 expect(requests).toHaveLength(1);
 expect(requests[0]).toMatchObject({kind:'broken',source:'program-a'});
 const find=choices['find-error'];
 expect(find.options).toHaveLength(3);
 expect(find.options[find.answers[0]]).toBe('program-error');
 expect(find.options).not.toContain('timed-out');
});

it('falls back to a model-selected edit when a proposed Node.js error still runs',async()=>{
 const context={...stagedContext,runtimeLanguage:'javascript',learningRequest:{locale:'ru',subject:{title:'JavaScript'}}};
 const broken='missing_program-a',requests=[];
 const execute=async input=>Object.values(input.files)[0]===broken?{status:'error',stdout:'',stderr:'ReferenceError: missing_program is not defined'}:run(input);
 const choices=await generateNodeChoiceCorrections(context,{respond:async input=>{
  requests.push(input.runtimeLesson?.phase??input.sourceDraft.kind);
  if(!input.runtimeLesson)return {code:'program-a-equivalent'};
  expect(providerContext(input).source).toBe('program-a');
  return {tokenId:'token0',identifier:'missing_program'};
 }},execute,AbortSignal.timeout(1000),[],['program-a','program-b']);
 expect(requests).toEqual(['broken','source-edit']);
 const find=choices['find-error'];
 expect(find.options[find.answers[0]]).toBe(broken);
});

it('gets a contrasting output by editing a single literal in a working Node.js example',async()=>{
 const context={...stagedContext,runtimeLanguage:'javascript',learningRequest:{locale:'ru',subject:{title:'JavaScript'}}};
 const first='console.log("click")',second='console.log("submit")',requests=[];
 const execute=async input=>{
  const code=Object.values(input.files)[0];
  if(code===first||code===second)return {status:'success',stdout:code===first?'click\n':'submit\n',stderr:''};
  return {status:'error',stdout:'',stderr:'SyntaxError'};
 };
 const choices=await generateNodeChoiceCorrections(context,{respond:async input=>{
  requests.push(input.runtimeLesson?.phase??input.sourceDraft.kind);
  if(!input.runtimeLesson)return {code:'console.log('};
  expect(providerContext(input).literals).toEqual([{id:'literal0',text:'click'}]);
  return {literalId:'literal0',text:'submit'};
 }},execute,AbortSignal.timeout(1000),[],[first,first]);
 expect(requests).toEqual(['contrast-edit','broken']);
 expect(choices['single-choice'].options.sort()).toEqual(['click\n','submit\n']);
});

it('reports a silent Node.js listener and asks the model for a direct call',async()=>{
 const context={...stagedContext,runtimeLanguage:'javascript',learningRequest:{locale:'ru',subject:{title:'JavaScript'}}};
 const silent="process.on('message', () => console.log('event'))",drafts=[silent,'program-a','program-error','program-b'];
 const execute=async input=>Object.values(input.files)[0]===silent?{status:'success',stdout:'',stderr:''}:run(input);
 let calls=0;
 const result=await generateNodeChoiceCorrections(context,{respond:async input=>{
  if(calls===0)expect(input.sourceDraft.task).toContain('Do not register a listener with process.on');
  if(calls===1)expect(input.sourceDraft.task).toContain('exited with EMPTY stdout');
  return {code:drafts[calls++]};
 }},execute,AbortSignal.timeout(1000),[]);
 expect(calls).toBe(4);
 expect(result['single-choice'].options.sort()).toEqual(['A\n','B\n']);
});

it('derives event choices from two direct calls and one actual invalid argument in Node.js',async()=>{
 const context={...stagedContext,runtimeLanguage:'javascript',learningRequest:{locale:'ru',goal:'Передать объект события с полем type',subject:{title:'JavaScript'}}};
 const execute=async input=>{
  try{return {status:'success',stdout:execFileSync(process.execPath,['-e',input.files['main.js']],{encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','pipe']}),stderr:''};}
  catch(error){return {status:'error',stdout:error.stdout,stderr:error.stderr};}
 };
 let calls=0;
 const choices=await generateNodeChoiceCorrections(context,{respond:async input=>{
  calls++;
  expect(input.runtimeLesson.phase).toBe('node-event-source');
  return {functionName:'getType',bodyLines:['return event.type;']};
 }},execute,AbortSignal.timeout(5000),[{reference:'console.log("click")',tests:[{stdin:'',stdout:'click\n'}]}],["process.on('message', () => console.log('ignored'))"]);
 expect(calls).toBe(1);
 expect(choices['single-choice'].options.sort()).toEqual(['mousemove\n','submit\n']);
 const find=choices['find-error'];
 expect(find.options[find.answers[0]]).toContain('getType(null)');
});

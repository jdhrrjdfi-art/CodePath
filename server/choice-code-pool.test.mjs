import {expect,it} from 'vitest';
import {inspectChoiceCodePool,inspectRuntimeQuestionPrograms,mergeRuntimeQuestionPools,selectChoicePrograms,selectRuntimeQuestions,choicePoolSources,generateChoiceCodePool} from './choice-code-pool.mjs';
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

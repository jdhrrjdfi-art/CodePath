import { test } from 'vitest';
import assert from 'node:assert/strict';
import { inspectPythonSourceFacts } from './python-source-facts.mjs';
const signal = new AbortController().signal;
const fact = {id:'0',syntax:true,features:[],arithmetic:['add'],namedCalls:['input','int','print'],indirectCalls:false,reboundBuiltins:false,syntacticInputCallSites:2,linearInputCallCount:2};
const response = value => async () => ({status:'success',stdout:JSON.stringify(value)});

test('source enters only parser stdin, never the executed file, and worker output cannot mutate retained facts',async()=>{
  const code="a=int(input());b=int(input());print(a+b)";
  let payload;
  const result=await inspectPythonSourceFacts([code],async input=>{payload=input;return response([fact])();},signal);
  assert.notEqual(payload.files['main.py'],code);
  assert.equal(JSON.parse(payload.stdin)[0].source,code);
  result[0].namedCalls.push('changed');
  assert.deepEqual(fact.namedCalls,['input','int','print']);
});
test('missing, reordered or contradictory worker facts fail closed',async()=>{
  for(const output of [[],[{...fact,id:'1'}],[{...fact,indirectCalls:true}],[{...fact,reboundBuiltins:true}],[{...fact,linearInputCallCount:3}],[{...fact,arithmetic:['invented']}],[{...fact,namedCalls:['print','print']}],[{...fact,syntax:false}]]){
    await assert.rejects(inspectPythonSourceFacts(['print(1)'],response(output),signal),{code:'EXECUTION_UNAVAILABLE'});
  }
});
test('worker failure is unavailable, never a claim about student syntax',async()=>{
  for(const status of ['error','timeout','unavailable'])await assert.rejects(inspectPythonSourceFacts(['print(1)'],async()=>({status,stdout:''}),signal),{code:'EXECUTION_UNAVAILABLE'});
});
test('abort before or during analysis preserves cancellation without another job',async()=>{
  const controller=new AbortController(),reason=new Error('cancelled');controller.abort(reason);
  await assert.rejects(inspectPythonSourceFacts(['print(1)'],()=>{throw new Error('must not call');},controller.signal),error=>error===reason);
  const during=new AbortController();
  await assert.rejects(inspectPythonSourceFacts(['print(1)'],async()=>{during.abort(reason);return response([fact])();},during.signal),error=>error===reason);
});

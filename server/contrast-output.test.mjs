import {test} from 'vitest';
import assert from 'node:assert/strict';
import {contrastTargetRequest,validateContrastTarget} from './contrast-output.mjs';
test('a new output target cannot be an existing observation or smuggle a source implementation',()=>{
 assert.throws(()=>validateContrastTarget({stdout:'8\n'},['8\n']),/repeats/);
 assert.throws(()=>validateContrastTarget({stdout:'9\n',code:'print(9)'},['8\n']),/Invalid/);
 assert.throws(()=>validateContrastTarget({stdout:'x'.repeat(301)},['8\n']),/Invalid/);
 assert.deepEqual(validateContrastTarget({stdout:'9\n'},['8\n']),{stdout:'9\n'});
});
test('exact line endings are retained and accepted target remains independent of later mutable output',()=>{
 const model={stdout:'9\n\n'},target=validateContrastTarget(model,['8\n']);model.stdout='8\n';
 assert.equal(target.stdout,'9\n\n');
});
test('target selection receives only the accepted topic, prior visible source and actual observations',()=>{
 const facts={scope:{inputRequired:true,allowedArithmetic:['add'],allowedCalls:['input','int','print']},source:'a=int(input());b=int(input());print(a+b)',stdin:'5\n3\n',avoidOutputs:['8\n']};
 const result=contrastTargetRequest({learningRequest:{subject:{title:'Python'},goal:'unrelated'},node:{outcome:'Add input numbers'},privateHistory:'must stay private'},facts);
 assert.equal(result.data.privateHistory,undefined);assert.equal(result.data.goal,undefined);
 assert.deepEqual(result.schema.required,['stdout']);
 result.data.facts.avoidOutputs.push('9\n');assert.deepEqual(facts.avoidOutputs,['8\n']);
});

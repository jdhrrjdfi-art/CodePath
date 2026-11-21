import {test} from 'vitest';
import assert from 'node:assert/strict';
import {goalApprovalRequest,validateGoalApproval,goalApprovalKeys} from './goal-approval.mjs';
const scope={inputRequired:true,allowedArithmetic:['add'],allowedCalls:['input','int','print'],allowedFeatures:[]};
const empty=()=>Object.fromEntries(goalApprovalKeys.map(key=>[key,false]));
test('actual construct decisions are checked against scope, never accepted as self-assigned approval',()=>{
 const value={...empty(),firstNeedsAdd:true,secondNeedsBranch:true,secondNeedsComparison:true};
 assert.deepEqual(validateGoalApproval(value,scope),{first:true,second:false});
 assert.deepEqual(validateGoalApproval(value,{...scope,allowedFeatures:['branch','comparison']}),{first:true,second:true});
 for(const bad of [{first:true},{...value,secondNeedsBranch:'false'},{...value,extra:true}])assert.throws(()=>validateGoalApproval(bad,scope));
});
test('untaught arithmetic is rejected before requesting reference code',()=>{
 const value={...empty(),firstNeedsAdd:true,secondNeedsAdd:true,secondNeedsMultiply:true};
 assert.deepEqual(validateGoalApproval(value,scope),{first:true,second:false});
 assert.deepEqual(validateGoalApproval(value,{...scope,allowedArithmetic:['add','multiply']}),{first:true,second:true});
});
test('review receives the actual requirement and taught scope without unrelated learner history',()=>{
 const goals={first:{prompt:'Add three integers'},second:{prompt:'If the sum is negative print a message'}};
 const scope={inputRequired:true,allowedArithmetic:['add'],allowedCalls:['input','int','print'],allowedFeatures:[]};
 const request=goalApprovalRequest({learningRequest:{subject:{title:'Python'},goal:'unrelated'},node:{outcome:'Read and add'},prerequisiteTopics:['int','print'],privateHistory:'not sent'},{goals,scope});
 assert.equal(request.schema.required.length,20);assert.equal(request.data.privateHistory,undefined);
 assert.equal(request.data.requirements.second.prompt,goals.second.prompt);
});

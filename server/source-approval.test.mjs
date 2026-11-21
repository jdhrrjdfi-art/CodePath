import {test} from 'vitest';
import assert from 'node:assert/strict';
import {sourceApprovalCandidates,sourceApprovalRequest,scopeFromApproval} from './source-approval.mjs';
const facts=[{syntax:true,namedCalls:['input','int','print'],arithmetic:['add'],features:['branch','comparison']}];
test('each actual construct needs its own boolean decision; omissions and invented keys are rejected',()=>{
 const candidates=sourceApprovalCandidates(facts),decisions=Object.fromEntries(candidates.map(item=>[item.id,item.kind!=='feature']));
 const scope=scopeFromApproval(true,candidates,decisions);
 assert.deepEqual(scope.allowedCalls,['input','int','print']);assert.deepEqual(scope.allowedArithmetic,['add']);assert.deepEqual(scope.allowedFeatures,[]);
 assert.throws(()=>scopeFromApproval(true,candidates,{...decisions,extra:true}));
 const missing={...decisions};delete missing[candidates[0].id];assert.throws(()=>scopeFromApproval(true,candidates,missing));
});
test('classification sees only accepted topic/prerequisites and independently observed candidate identities',()=>{
 const context={learningRequest:{subject:{title:'Python'},goal:'unrelated'},node:{outcome:'Read integers and add'},prerequisiteTopics:['int','print'],privateHistory:'not part of classification'};
 const request=sourceApprovalRequest(context,{candidates:sourceApprovalCandidates(facts)});
 assert.equal(request.data.privateHistory,undefined);assert.equal(request.data.goal,undefined);
 assert.equal(Object.keys(request.schema.properties).length,6);
 assert.ok(Object.values(request.schema.properties).every(value=>value.type==='boolean'));
});
test('repeated source facts cannot multiply candidates or claim additional taught features',()=>{
 const candidates=sourceApprovalCandidates([...facts,...facts,{syntax:false}]);
 assert.equal(candidates.length,6);
 assert.deepEqual(scopeFromApproval(false,candidates,Object.fromEntries(candidates.map(item=>[item.id,false]))),{inputRequired:false,allowedArithmetic:[],allowedCalls:[],allowedFeatures:[]});
});

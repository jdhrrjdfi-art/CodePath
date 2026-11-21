import {test} from 'vitest';
import assert from 'node:assert/strict';
import {validateLessonScope,scopedInputLines,lessonScopeRequest,pythonScopeViolations,contrastSourceRequest} from './lesson-scope.mjs';
const scope={inputRequired:false,allowedArithmetic:['add'],allowedCalls:['print']};
const context={learningRequest:{subject:{title:'Python'},goal:'unrelated broad personal goal'},node:{outcome:'Assign integer literals and add them'},prerequisiteTopics:['print']};
const facts={syntax:true,arithmetic:['add'],namedCalls:['print'],syntacticInputCallSites:0,reboundBuiltins:false,indirectCalls:false};
test('scope is bounded, immutable and cannot smuggle extra context',()=>{
 const validated=validateLessonScope(scope);validated.allowedCalls.push('different');assert.deepEqual(scope.allowedCalls,['print']);
 for(const bad of [{...scope,inputRequired:'false'},{...scope,extra:true},{...scope,allowedArithmetic:['invented']},{...scope,allowedCalls:['print','print']}])assert.throws(()=>validateLessonScope(bad));
 assert.equal(lessonScopeRequest(context).data.goal,undefined);
});
test('input schema enforces zero lines for a non-input topic without substituting example data',()=>{
 assert.equal(scopedInputLines(scope).maxItems,0);
 assert.equal(scopedInputLines({...scope,inputRequired:true}).minItems,1);
});
test('actual parser facts detect extra arithmetic, calls, reads and unresolved aliases',()=>{
 assert.deepEqual(pythonScopeViolations(facts,scope),[]);
 assert.deepEqual(pythonScopeViolations({...facts,arithmetic:['multiply']},scope),[{kind:'arithmetic',operation:'multiply'}]);
 assert.deepEqual(pythonScopeViolations({...facts,namedCalls:['input'],syntacticInputCallSites:1},scope),[{kind:'call',name:'input'},{kind:'unrequested-input'}]);
 assert.deepEqual(pythonScopeViolations({...facts,indirectCalls:true},scope),[{kind:'unresolved-call'}]);
 assert.deepEqual(pythonScopeViolations({...facts,features:['branch','comparison']},scope),[{kind:'feature',feature:'branch'},{kind:'feature',feature:'comparison'}]);
 assert.deepEqual(pythonScopeViolations({syntax:false},scope,{allowSyntaxError:true}),[]);
 assert.deepEqual(pythonScopeViolations({syntax:false},scope),[{kind:'syntax'}]);
});
test('structured supplement preserves exact observed outputs and physical source line schema',()=>{
 const evidence={scope,kind:'contrast',stdin:'',source:'print(1)',targetStdout:'2\n',avoidSources:['print(1)'],avoidOutputs:['1\n']};
 const request=contrastSourceRequest(context,evidence);
 assert.deepEqual(request.schema.required,['codeLines']);assert.equal(request.data.facts.avoidOutputs[0],'1\n');
 request.data.facts.avoidOutputs.push('other');assert.deepEqual(evidence.avoidOutputs,['1\n']);
 assert.throws(()=>contrastSourceRequest(context,{...evidence,kind:'other'}));
});
test('input-topic examples must actually contain an input call when required',()=>{
 const inputScope={...scope,inputRequired:true,allowedCalls:['print','input']};
 assert.deepEqual(pythonScopeViolations(facts,inputScope,{requireInput:true}),[{kind:'missing-input'}]);
 assert.deepEqual(pythonScopeViolations(facts,inputScope),[]);
 assert.deepEqual(pythonScopeViolations({...facts,namedCalls:['input','print'],syntacticInputCallSites:1},inputScope,{requireInput:true}),[]);
});

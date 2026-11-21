import {test} from 'vitest';
import assert from 'node:assert/strict';
import {inputPlanChoices,inputPlanRequest,validateInputPlan,plannedGoalSchema,decodePlannedGoal} from './goal-plan.mjs';
import {goalSchema} from './runtime-lesson-shapes.mjs';
import {validateOracle} from './goal-oracle.mjs';
test('model supplies arithmetic specification and data, never the expected answer',()=>{
 const oracle=validateOracle({kind:'integer-expression-v1',inputCount:5,expression:'x0+x1+x2+x3+x4'},{inputRequired:true,allowedArithmetic:['add']});
 const draft={title:'Sum',prompt:'Read five integers and print their sum',inputLines:['5','3','2','4','1'],additionalTests:[{inputLines:['-2','4','0','1','3']}]};
 const goal=decodePlannedGoal(draft,true,5,oracle);
 assert.equal(goal.stdout,'15\n');assert.equal(goal.additionalTests[0].stdout,'6\n');
 assert.throws(()=>decodePlannedGoal({...draft,outputLines:['10']},true,5,oracle));
 assert.equal(plannedGoalSchema(true,5,true).properties.outputLines,undefined);
 draft.inputLines[0]='99';assert.equal(goal.inputLines[0],'5');
});
test('per-goal input bounds never mutate the other goal or legacy schema',()=>{
 const first=plannedGoalSchema(true,3),second=plannedGoalSchema(true,4);
 assert.equal(first.properties.additionalTests.items.properties.inputLines.maxItems,3);
 assert.equal(second.properties.additionalTests.items.properties.inputLines.maxItems,4);
 assert.equal(goalSchema(true).properties.additionalTests.items.properties.inputLines.maxItems,8);
});
test('model chooses distinct bounded input counts unlike displayed and accepted tasks',()=>{
 const facts={examples:[{stdin:'1\n2\n'}],acceptedGoal:{inputLines:['1','2','3']}};
 assert.deepEqual(inputPlanChoices(facts),[1,4,5,6,7,8]);
 assert.deepEqual(validateInputPlan({firstCount:4,secondCount:5},facts),{firstCount:4,secondCount:5});
 for(const value of [{firstCount:4,secondCount:4},{firstCount:2,secondCount:5},{firstCount:4,secondCount:'5'}])assert.throws(()=>validateInputPlan(value,facts));
 assert.deepEqual(validateInputPlan({inputCount:4},{...facts,role:'second'}),{inputCount:4});
 const request=inputPlanRequest({learningRequest:{subject:{title:'Python'}},node:{outcome:'Read and add'}},facts);
 assert.deepEqual(request.schema.properties.firstCount.enum,[1,4,5,6,7,8]);
});
test('physical expected output and literal givens are fixed before references without generated hint prose',()=>{
 const draft={title:'Add',prompt:'Add both inputs',inputLines:['1','2'],outputLines:['3'],additionalTests:[{inputLines:['4','5'],outputLines:['9']}]};
 const goal=decodePlannedGoal(draft,true,2);
 assert.equal(goal.stdout,'3\n');assert.equal(goal.additionalTests[0].stdout,'9\n');assert.equal(goal.givens,'1\n2');
 assert.deepEqual(draft.outputLines,['3']);
 assert.throws(()=>decodePlannedGoal({...draft,givens:'Use int(input())'},true,2));
 assert.throws(()=>decodePlannedGoal(draft,true,3),/input-count/);
 assert.equal(decodePlannedGoal({...draft,outputLines:['3\n']},true,2).stdout,'3\n');
 assert.throws(()=>decodePlannedGoal({...draft,outputLines:['3\n\n']},true,2));
 assert.throws(()=>decodePlannedGoal({...draft,outputLines:['3\n4']},true,2));
 assert.throws(()=>decodePlannedGoal({...draft,additionalTests:[{inputLines:['4','5'],outputLines:['9'],reference:'leak'}]},true,2));
 const schema=plannedGoalSchema(true,2);assert.equal(schema.properties.inputLines.maxItems,2);assert.equal(schema.properties.stdout,undefined);
});
test('non-input goals retain model-authored literal givens and canonical compatibility',()=>{
 const goal=decodePlannedGoal({title:'Add',prompt:'Add the given numbers',givens:'2 and 3',inputLines:[],outputLines:['5'],additionalTests:[]},false);
 assert.equal(goal.givens,'2 and 3');assert.equal(goal.stdout,'5\n');
 assert.throws(()=>plannedGoalSchema(false,2));
});

test('physical output framing preserves values before any reference is generated',()=>{
 const draft={title:'Value',prompt:'Print the supplied literal value',givens:'A literal string',inputLines:[],outputLines:[' 25 \r\n','',String.raw`literal\n`],additionalTests:[]};
 const frozen=structuredClone(draft),goal=decodePlannedGoal(draft,false);
 assert.equal(goal.stdout,' 25 \n\nliteral\\n\n');assert.deepEqual(draft,frozen);
});

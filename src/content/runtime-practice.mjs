import { executionLanguages } from './execution-contract.mjs';
const exact=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).sort().join(',')===[...keys].sort().join(',');
const string=(value,max)=>typeof value==='string'&&value.length<=max;
export const runtimeVerificationSchema=language=>({type:'object',additionalProperties:false,required:['language','checks'],properties:{
 language:{type:'string',enum:[language]},checks:{type:'array',minItems:2,maxItems:6,items:{type:'object',additionalProperties:false,required:['activityId','reference','incorrect','tests'],properties:{
  activityId:{type:'string',pattern:'^[a-z][a-z0-9-]{0,59}$',description:'ID of one repair-code or write-code activity only, never a choice activity'},reference:{type:'string',minLength:1,maxLength:2500,description:'Complete executable SOURCE CODE in the selected language, not its printed output. Must satisfy this activity prompt and every test'},incorrect:{type:'string',minLength:1,maxLength:2500,description:'Complete executable SOURCE CODE with a different result that fails at least one test, not a literal expected output'},
  tests:{type:'array',minItems:1,maxItems:3,items:{type:'object',additionalProperties:false,required:['stdin','stdout'],properties:{stdin:{type:'string',maxLength:2000},stdout:{type:'string',minLength:1,maxLength:2000,description:'Exact text printed by executing reference with stdin, including final newline when the output command adds it. This field is output, not source code'}}}},
 }}}}});
export function validateRuntimeVerification(value,activities,language){
 if(!exact(value,['language','checks'])||!executionLanguages.some(item=>item.id===value.language&&item.id===language)||!Array.isArray(value.checks)||value.checks.length<2||value.checks.length>6)throw new Error('Invalid runtime verification');
 const code=activities.items.filter(item=>['write-code','repair-code','remove-line'].includes(item.kind));
 if(value.checks.length!==code.length||new Set(value.checks.map(x=>x.activityId)).size!==code.length)throw new Error('Every code exercise requires its own tests');
 for(const check of value.checks){
  validateRuntimeExercise(check,code.map(item=>item.id));
 }
 return structuredClone(value);
}
export function validateRuntimeExercise(check,activityIds){
 if(!exact(check,['activityId','reference','incorrect','tests'])||!activityIds.includes(check.activityId)||!string(check.reference,2500)||!check.reference.trim()||!string(check.incorrect,2500)||!check.incorrect.trim()||check.reference===check.incorrect||!Array.isArray(check.tests)||!check.tests.length||check.tests.length>3||check.tests.some(test=>!exact(test,['stdin','stdout'])||!string(test.stdin,2000)||!string(test.stdout,2000)||!test.stdout))throw new Error('Invalid runtime test cases');
 return structuredClone(check);
}
export function validRuntimeCheck(check,verification){
 const task=verification?.checks.find(item=>item.activityId===check?.activityId);
 if(!task||check.assessment!=='execution'||typeof check.passed!=='boolean'||!Array.isArray(check.rows)||check.rows.length>task.tests.length||!(check.error===null||typeof check.error==='string'))return false;
 if(check.rows.some((row,index)=>JSON.stringify(row.input)!==JSON.stringify([index])||row.expected!==task.tests[index].stdout||!(row.actual===null||typeof row.actual==='string'&&row.actual.length<=65536)||row.passed!==(row.actual===row.expected)))return false;
 return check.passed===(check.error===null&&check.rows.length===task.tests.length&&check.rows.every(row=>row.passed));
}

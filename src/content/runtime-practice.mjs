import { executionLanguages } from './execution-contract.mjs';
const exact=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).sort().join(',')===[...keys].sort().join(',');
const string=(value,max)=>typeof value==='string'&&value.length<=max;
export const pythonVariableOutput='python-variable-output-v1';
export const variableOutputMissing='CODEPATH_VARIABLE_OUTPUT_REQUIRED';
export const nodeEventHandler='node-event-handler-v1';
export const eventHandlerMissing='CODEPATH_EVENT_HANDLER_REQUIRED';
const requirementLanguages={[pythonVariableOutput]:'python',[nodeEventHandler]:'javascript'};
const variableOutputRunner = `import ast
from pathlib import Path

path = Path(__file__).with_name('answer.py')
tree = ast.parse(path.read_text(encoding='utf-8'), str(path))
assigned = set()
uses_variable = False
for statement in tree.body:
    if isinstance(statement, ast.Assign):
        assigned.update(target.id for target in statement.targets if isinstance(target, ast.Name))
    elif isinstance(statement, ast.AnnAssign) and statement.value is not None and isinstance(statement.target, ast.Name):
        assigned.add(statement.target.id)
    elif isinstance(statement, ast.Expr) and isinstance(statement.value, ast.Call):
        call = statement.value
        if isinstance(call.func, ast.Name) and call.func.id == 'print':
            uses_variable |= any(isinstance(arg, ast.Name) and arg.id in assigned for arg in call.args)

if not uses_variable:
    raise SystemExit('${variableOutputMissing}')
exec(compile(tree, str(path), 'exec'), {'__name__': '__main__', '__file__': str(path)})
`;

const eventHandlerRunner = String.raw`const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, 'answer.js'), 'utf8');
const {mode, cases} = JSON.parse(fs.readFileSync(0, 'utf8'));

function rejectAnswer() {
    process.stderr.write('${eventHandlerMissing}');
    process.exit(1);
}

const handle = new Function(source + '\n;return typeof handleEvent === "function" ? handleEvent : null;')();
if (!handle) rejectAnswer();

for (const {type, messages} of cases) {
    const called = [];
    const handlers = Object.create(null);
    for (const [key, message] of Object.entries(messages)) {
        handlers[key] = () => {
            called.push(key);
            return message;
        };
    }
    const result = handle(Object.freeze({type}), Object.freeze(handlers));
    if (mode === 'select') {
        if (result !== handlers[type] || called.length !== 0) rejectAnswer();
        console.log(result());
    } else {
        if (called.length !== 1 || called[0] !== type || result !== messages[type]) rejectAnswer();
        console.log(result);
    }
}
`;

/** @param {string} entry @param {string} source @param {string} [requirement] @returns {Record<string,string>} */
export function runtimePracticeFiles(entry,source,requirement){
 if(requirement===pythonVariableOutput)return {[entry]:variableOutputRunner,'answer.py':source};
 if(requirement===nodeEventHandler)return {[entry]:eventHandlerRunner,'answer.js':source};
 return {[entry]:source};
}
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
  if(check.requirement&&requirementLanguages[check.requirement]!==language)throw new Error('Invalid runtime verification requirement');
 }
 return structuredClone(value);
}
const invalidTest = runtimeTestReason => {
 throw Object.assign(new Error('Invalid runtime test cases'), {runtimeTestReason});
};
export function validateRuntimeExercise(check,activityIds){
 const required=['activityId','reference','incorrect','tests',...(Object.hasOwn(check??{},'requirement')?['requirement']:[])];
 if(!exact(check,required)||Object.hasOwn(check,'requirement')&&!Object.hasOwn(requirementLanguages,check.requirement))invalidTest('runtime-check-fields');
 if(!activityIds.includes(check.activityId))invalidTest('runtime-check-activity');
 if(!string(check.reference,2500)||!check.reference.trim())invalidTest('runtime-check-reference');
 if(!string(check.incorrect,2500)||!check.incorrect.trim()||check.reference===check.incorrect)invalidTest('runtime-check-negative');
 if(!Array.isArray(check.tests)||!check.tests.length||check.tests.length>3)invalidTest('runtime-check-case-count');
 for(const test of check.tests){
  if(!exact(test,['stdin','stdout']))invalidTest('runtime-check-case-fields');
  if(!string(test.stdin,2000))invalidTest('runtime-check-input');
  if(!string(test.stdout,2000)||!test.stdout)invalidTest('runtime-check-output');
  if(check.requirement===nodeEventHandler&&!validHandlerTest(test))invalidTest('runtime-check-handler-cases');
 }
 return structuredClone(check);
}
function validHandlerTest({stdin,stdout}){
 let input;
 try{input=JSON.parse(stdin);}catch{return false;}
 if(!exact(input,['mode','cases'])||!['select','call'].includes(input.mode)||
   !Array.isArray(input.cases)||input.cases.length<2||input.cases.length>3)return false;
 const eventType=/^[a-z][a-z0-9-]{0,39}$/;
 const outputs=[];
 for(const sample of input.cases){
  if(!exact(sample,['type','messages'])||typeof sample.type!=='string'||!eventType.test(sample.type)||
    !sample.messages||typeof sample.messages!=='object'||Array.isArray(sample.messages)||!Object.hasOwn(sample.messages,sample.type))return false;
  const entries=Object.entries(sample.messages);
  if(entries.length<2||entries.length>6||entries.some(([key,value])=>!eventType.test(key)||!string(value,100)||!value.trim()||/[\r\n]/.test(value)))return false;
  outputs.push(sample.messages[sample.type]);
 }
 return new Set(outputs).size===outputs.length&&stdout===outputs.join('\n')+'\n';
}

export function validRuntimeCheck(check,verification){
 const task=verification?.checks.find(item=>item.activityId===check?.activityId);
 if(!task||check.assessment!=='execution'||typeof check.passed!=='boolean'||!Array.isArray(check.rows)||check.rows.length>task.tests.length||!(check.error===null||typeof check.error==='string'))return false;
 if(check.rows.some((row,index)=>JSON.stringify(row.input)!==JSON.stringify([index])||row.expected!==task.tests[index].stdout||!(row.actual===null||typeof row.actual==='string'&&row.actual.length<=65536)||row.passed!==(row.actual===row.expected)))return false;
 return check.passed===(check.error===null&&check.rows.length===task.tests.length&&check.rows.every(row=>row.passed));
}

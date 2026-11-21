import {executionExamples} from '../src/content/execution-examples.mjs';
import {validateRuntimeExercise} from '../src/content/runtime-practice.mjs';

// A hidden grader sanity check, not an AI-authored learning task or hint.
// Constant-output programs are sufficient to verify that the checker rejects
// a mismatching stdout. References and repair starters still run independently.
export function negativeProbe(language,reference,tests){
 const example=Object.hasOwn(executionExamples,language)?executionExamples[language]:null;
 if(!example||typeof reference!=='string'||!Array.isArray(tests)||!tests.length||tests.length>3||tests.some(test=>!test||typeof test.stdin!=='string'||typeof test.stdout!=='string'||!test.stdout))throw new Error('Invalid negative probe contract');
 for(const number of ['2','3']){
  const code=example.replaceAll('2',number);
  if(code!==reference&&tests.some(test=>test.stdout!==number+'\n'))return code;
 }
 throw new Error('No negative probe fits the reference contract');
}

export function withIndependentNegativeProbe(check, language) {
 if(!check||typeof check.activityId!=='string'||typeof check.reference!=='string'||!check.reference.trim())return check;
 const missing=!Object.hasOwn(check,'incorrect');
 const duplicate=typeof check.incorrect==='string'&&(!check.incorrect.trim()||check.reference.trim()===check.incorrect.trim());
 if(!missing&&!duplicate)return check;
 try {
  const candidate={...check,incorrect:negativeProbe(language,check.reference,check.tests)};
  validateRuntimeExercise(candidate,[check.activityId]);
  return candidate;
 } catch {
  return check;
 }
}

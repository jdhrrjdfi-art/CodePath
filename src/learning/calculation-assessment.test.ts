import { describe, expect, it } from 'vitest';
import { getPythonLesson } from '../content/catalog';
import { calculationRule, freeCalculationRule, numeric, operation, sameExpression, validArithmeticTrace } from '../content/calculation-contracts.mjs';
import type { PythonExercise } from '../domain/python';
import type { ExerciseContext } from '../domain/practice';
import type { VariantSpec } from '../domain/variants';
import type { NumericExpression } from '../domain/exercise-contract';
import { assessExercise } from './exercise-feedback';
import { createProfile } from '../storage/database';
import { recordExerciseCheck } from './practice-progress';
import { currentVariantExercise } from './variants';
import { buildVariantExercise, preparedSpecs } from '../content/exercise-templates.mjs';
const lesson=getPythonLesson('python-arithmetic')!,exercise=lesson.exercises[0];
const plus=(first:number,second:number)=>operation('+',numeric(first),numeric(second)) as NumericExpression;
function assess(expression:NumericExpression,stdout='12\n'){
  const context:ExerciseContext={lessonId:lesson.id,exerciseId:exercise.id,practiceVersion:1,code:'synthetic context for pure checker',goal:exercise.prompt,expected:{kind:'calculation',printCalls:1},execution:{status:'success',stdout,stderr:'',durationMs:1},printCalls:1,help:{hintLevel:0},features:{variableOutput:false,calculationOutput:true,arithmeticTrace:{version:1,supported:true,printed:[expression]}}};
  return assessExercise(exercise,context);
}
describe('separate calculation criteria, not stdout equivalence',()=>{
  it('accepts source data in either addition order but not a different sum with the same answer',()=>{
    expect(assess(plus(7,5)).results.every(item=>item.passed)).toBe(true);
    expect(assess(plus(5,7)).results.every(item=>item.passed)).toBe(true);
    const wrong=assess(plus(1,11));expect(wrong.results[0].passed).toBe(true);expect(wrong.results[1].passed).toBe(false);
    expect(wrong.contract!.checks.find(item=>item.kind==='inputs')!.passed).toBe(false);
    expect(wrong.diagnosis!.id).toBe('contract-inputs');expect(wrong.diagnosis!.expected).toBeUndefined();
  });
  it('requires the printed expression, not a ready literal after an unused correct calculation',()=>{
    const result=assess(numeric(12) as NumericExpression);expect(result.results.every(item=>item.passed)).toBe(false);
    expect(result.diagnosis!.id).toBe('contract-construct');
  });
  it('distinguishes correct input data from operation/order mistakes without showing the answer',()=>{
    const result=assess(operation('*',numeric(7),numeric(5)) as NumericExpression,'35\n');
    expect(result.contract!.checks.find(item=>item.kind==='inputs')!.passed).toBe(true);
    expect(result.contract!.checks.find(item=>item.kind==='operations')!.passed).toBe(false);
    expect(result.diagnosis!.expected).toBeUndefined();expect(result.diagnosis!.message).not.toContain('12');
  });
  it('has a free calculation contract without forcing a preselected number',()=>{
    const free={...exercise,rule:freeCalculationRule()} as PythonExercise;
    expect(assessExercise(free,assess(plus(1,11)).context).results.every(item=>item.passed)).toBe(true);
    expect(assessExercise(free,assess(numeric(12) as NumericExpression).context).results.every(item=>item.passed)).toBe(false);
  });
  it('records checker version and failed criteria without revoking historical completions',()=>{
    const old={...createProfile(),completed:{[lesson.id]:'historical'}};
    const saved=recordExerciseCheck(old,lesson,assess(plus(1,11)),'now');
    expect(saved.completed).toBe(old.completed);expect(saved.attempts[0].contractVersion).toBe(1);expect(saved.attempts[0].failedCriteria).toContain('inputs');
  });
  it('upgrades checking of frozen legacy arithmetic variants without changing their conditions/code/history',()=>{
    const spec=preparedSpecs('python.arithmetic')[0] as VariantSpec,legacy=buildVariantExercise(spec,'variant-fixture') as PythonExercise;
    if(legacy.rule.kind!=='calculation')throw new Error('fixture');
    delete legacy.rule.contract;
    const item={id:'fixture-0001',version:1 as const,spec,lessonId:lesson.id,parentExerciseId:exercise.id,origin:'prepared' as const,purpose:'alternate' as const,createdAt:'old',exercise:legacy,help:{hintLevel:0},attempts:[]};
    const result=currentVariantExercise(item);expect(result.prompt).toBe(legacy.prompt);expect(result.rule).toMatchObject({contract:{version:1}});
    expect(legacy.rule.contract).toBeUndefined();expect(item.attempts).toEqual([]);
  });
  it('explains right-nested division from its actual structure rather than pretending it was left-associative', () => {
    const division = lesson.exercises[1];
    const expression = operation('/', numeric(15), operation('/', numeric(6), numeric(2))) as NumericExpression;
    const context = assess(plus(7,5)).context;
    const result = assessExercise(division, { ...context, exerciseId: division.id, code: 'print(15 / (6 / 2))', goal: division.prompt,
      execution: { ...context.execution, stdout: '5\n' }, features: { variableOutput: false, calculationOutput: true, arithmeticTrace: { version: 1, supported: true, printed: [expression] } } });
    expect(result.results.every(check => check.passed)).toBe(false);
    expect(result.diagnosis!.message).toContain('как делитель');
    expect(result.diagnosis!.message).not.toContain('получившееся число делит ещё раз');
    expect(result.diagnosis!.expected).toBeUndefined();
  });
  it('bounds trace structure and canonicalizes only supported numeric algebra',()=>{
    expect(validArithmeticTrace({version:1,supported:true,printed:[{kind:'number',value:Infinity}]})).toBe(false);
    expect(sameExpression(operation('*',plus(7,5),numeric(3)),operation('*',numeric(3),plus(5,7)))).toBe(true);
    expect(sameExpression(operation('-',numeric(7),numeric(5)),operation('-',numeric(5),numeric(7)))).toBe(false);
    expect(calculationRule(plus(7,5)).expected).toBe(12);
  });
});

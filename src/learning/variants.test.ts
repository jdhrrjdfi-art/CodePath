import { describe, expect, it } from 'vitest';
import { buildVariantExercise, preparedSpecs, validateVariantSpec, variantSchema } from '../content/exercise-templates.mjs';
import { createProfile } from '../storage/database';
import { getPythonLesson } from '../content/catalog';
import { createVariant, chooseVariant, checkVariant, variantHelp, nextPreparedSpec, variantDraftId } from './variants';
import { assessExercise } from './exercise-feedback';
import { skillEvidence, skillForLesson, skillReport } from './skills';
import type { VariantSpec } from '../domain/variants';
const at='2026-10-19T12:00:00Z';
const lesson=getPythonLesson('python-first-program')!;
const specs=preparedSpecs('python.print') as VariantSpec[];
const ready=()=>({...createProfile(),completed:{[lesson.id]:at,'hello-web':at}});
describe('trusted variant templates',()=>{
  it('has distinct prepared templates for each supported skill and canonical strict schemas',()=>{
    let count=0;
    for(const skill of ['python.print','python.variables','python.arithmetic']){
      const options=preparedSpecs(skill);count+=options.length;
      expect(new Set(options.map(item=>item.templateId)).size).toBeGreaterThan(1);
      expect(variantSchema(skill).additionalProperties).toBe(false);
      for(const spec of options){
        expect(validateVariantSpec(spec,skill)).toEqual(spec);
        const exercise=buildVariantExercise(spec,'test');
        expect(exercise.starter).toBe('');expect((exercise.example ?? '').length).toBeGreaterThan(0);expect(exercise.hints).toHaveLength(3);
      }
    }expect(count).toBe(14);
  });
  it('rejects invented criteria, foreign skills, division by zero, oversized numbers, executable extras and unsupported versions',()=>{
    const source=specs[0];
    for(const spec of [{...source,tests:[]},{...source,templateVersion:2},{...source,skillId:'javascript.print'},{...source,templateId:'eval'}, {...source,parameters:{...source.parameters,text:'x'.repeat(81)}},{...source,parameters:{...source.parameters,code:'print(1)'}}]){
      expect(()=>validateVariantSpec(spec,'python.print')).toThrow();
    }
    const binary=preparedSpecs('python.arithmetic')[0];
    expect(()=>validateVariantSpec({...binary,parameters:{...binary.parameters,operation:'/',b:0}},'python.arithmetic')).toThrow();
    expect(()=>validateVariantSpec({...binary,parameters:{...binary.parameters,a:101}},'python.arithmetic')).toThrow();
  });
});
describe('separate immutable variant attempts',()=>{
  it('keeps historical completions/main practice/preferences and every code attempt through serialization and switching',()=>{
    const old=ready();
    let profile=createVariant(old,lesson,lesson.exercises[0].id,specs[0],'prepared','alternate','variant-0001',at);
    expect(profile.completed).toBe(old.completed);expect(profile.lessonPractice).toBe(old.lessonPractice);expect(profile.settings).toBe(old.settings);
    const item=profile.exerciseVariants!.items['variant-0001'];
    const context={lessonId:lesson.id,exerciseId:item.exercise.id,practiceVersion:lesson.practiceVersion,code:item.exercise.example,goal:item.exercise.prompt,expected:{kind:item.exercise.rule.kind,printCalls:1},execution:{status:'success' as const,stdout:specs[0].parameters.text+'\n',stderr:'',durationMs:1},printCalls:1,help:item.help};
    profile=checkVariant(profile,item.id,lesson,assessExercise(item.exercise,context),at);
    expect(profile.exerciseVariants!.items[item.id].attempts[0]).toMatchObject({code:item.exercise.example,passed:true});
    profile=variantHelp(profile,item.id,'solution',at);
    profile=checkVariant(profile,item.id,lesson,assessExercise(item.exercise,{...context,code:'print("other")',execution:{...context.execution,stdout:'other\n'}}),at);
    expect(profile.exerciseVariants!.items[item.id].attempts[0].help.solutionViewedAt).toBeUndefined();
    expect(profile.exerciseVariants!.items[item.id].attempts[1].help.solutionViewedAt).toBe(at);
    const restored=JSON.parse(JSON.stringify(chooseVariant(profile,lesson.id)));
    expect(restored.exerciseVariants.items[item.id].attempts).toHaveLength(2);
    expect(restored.exerciseVariants.activeByLesson[lesson.id]).toBeUndefined();
    expect(variantDraftId(item)).not.toBe(lesson.id);
    expect(skillReport(profile,skillForLesson(lesson.id)!).independent).toBe(1);
    expect(skillEvidence(profile,skillForLesson(lesson.id)!).some(item=>item.kind==='transfer')).toBe(true);
    expect(profile.completed).toBe(old.completed);
  });
  it('gates practice, rejects duplicate IDs/AI repeats/foreign parent, and cycles prepared variants without replacing history',()=>{
    expect(()=>createVariant(createProfile(),lesson,lesson.exercises[0].id,specs[0],'prepared','alternate','variant-0001',at)).toThrow();
    let profile=createVariant(ready(),lesson,lesson.exercises[0].id,specs[0],'prepared','alternate','variant-0001',at);
    expect(()=>createVariant(profile,lesson,lesson.exercises[0].id,specs[0],'ai','alternate','variant-0002',at)).toThrow();
    expect(()=>createVariant(profile,lesson,'other',specs[0],'prepared','alternate','variant-0002',at)).toThrow();
    expect(nextPreparedSpec(profile,lesson)).toEqual(specs[1]);
    profile=variantHelp(profile,'variant-0001','solution',at);
    profile=createVariant(profile,lesson,lesson.exercises[0].id,specs[1],'prepared','reinforce','variant-0002',at);
    expect(profile.exerciseVariants!.items['variant-0002'].help.relatedSolutionViewedAt).toBe(at);
  });
});

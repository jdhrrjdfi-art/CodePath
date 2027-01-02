import {expect,it} from 'vitest';
import type {VariantCollection, VariantSpec} from '../domain/variants';
import {createProfile} from './database';
import {getPythonLesson} from '../content/catalog';
import {preparedSpecs} from '../content/exercise-templates.mjs';
import {createVariant} from '../learning/variants';
import {mergeBackupVariants} from './profile-import-variants';

const id='restore-variant',at='2026-12-18T12:00:00.000Z',lesson=getPythonLesson('python-first-program')!;
function collection(idValue=id, index=0):VariantCollection{
  return createVariant({...createProfile(),completed:{[lesson.id]:at}},lesson,lesson.exercises[0].id,
    preparedSpecs('python.print')[index] as VariantSpec,'prepared','alternate',idValue,at).exerciseVariants!;
}
const attempt=(code:string)=>({at,passed:true,code,help:{hintLevel:0},failedTests:[]});

it('unions checked code for the same variant, including distinct simultaneous checks; replay is idempotent',()=>{
  const a=collection(),b=collection(),item=a.items[id],backup=b.items[id];
  item.attempts=[attempt('common'),attempt('common'),attempt('device')];
  backup.attempts=[attempt('common'),attempt('backup')];
  item.help={hintLevel:1,solutionViewedAt:at};backup.help={hintLevel:2};
  const result=mergeBackupVariants(a,b)!;
  expect(result.items[id].attempts.map(x=>x.code)).toEqual(['common','common','device','backup']);
  expect(result.items[id].help).toEqual({hintLevel:2,solutionViewedAt:at});
  expect(mergeBackupVariants(result,b)).toEqual(result);
  expect(mergeBackupVariants(result,undefined)).toEqual(result);
});
it('rejects an ID collision between different exercises instead of rewriting either source',()=>{
  const a=collection(),b=collection(id,1),before=structuredClone(a);
  expect(()=>mergeBackupVariants(a,b)).toThrow('Некорректный файл истории');
  expect(a).toEqual(before);
});
it('does not drop an item to make room when two valid collections would exceed the 200-variant limit',()=>{
  const a=collection(),b=collection('another-variant');
  for(let i=0;i<199;i++){const key='variant-'+i;a.items[key]={...a.items[id],id:key};}
  expect(()=>mergeBackupVariants(a,b)).toThrow('Файл истории слишком большой');
  expect(Object.keys(a.items)).toHaveLength(200);
});

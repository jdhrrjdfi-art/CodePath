import {describe,expect,it,vi} from 'vitest';
import {createProfile} from './database';
import {exportedProfile, importedProfile, profileBackupBlob, readProfileBackup, PROFILE_BACKUP_MAX_BYTES} from './profile-transfer';
import {preparedSpecs} from '../content/exercise-templates.mjs';
import {getPythonLesson} from '../content/catalog';
import {assessExercise} from '../learning/exercise-feedback';
import {checkVariant,createVariant} from '../learning/variants';
import type {VariantSpec} from '../domain/variants';

const at='2026-12-18T00:00:00.000Z';
const lesson=getPythonLesson('python-first-program')!;
function largeGuestProfile(){
  const spec=(preparedSpecs('python.print') as VariantSpec[])[0];
  let p=createVariant({...createProfile(),completed:{[lesson.id]:at}},lesson,lesson.exercises[0].id,spec,'prepared','alternate','variant-backup',at);
  const item=p.exerciseVariants!.items['variant-backup'];
  const code=item.exercise.example+'\n# '+'я'.repeat(11_000);
  const assessment=assessExercise(item.exercise,{lessonId:lesson.id,exerciseId:item.exercise.id,practiceVersion:lesson.practiceVersion,code,goal:item.exercise.prompt,expected:{kind:item.exercise.rule.kind,printCalls:1},execution:{status:'success',stdout:spec.parameters.text+'\n',stderr:'',durationMs:1},printCalls:1,help:item.help});
  for(let i=0;i<100;i++)p=checkVariant(p,item.id,lesson,assessment,new Date(Date.parse(at)+i).toISOString());
  return p;
}

describe('history backup files',()=>{
  it('round-trips a regular Cyrillic exercise history in both current and older indented files',async()=>{
    const p=largeGuestProfile(), portable=exportedProfile(p);
    expect(importedProfile(portable).exerciseVariants).toEqual(p.exerciseVariants);
    const old=new Blob([JSON.stringify(portable,null,2)]);
    expect(old.size).toBeGreaterThan(2_000_000);
    const compact=profileBackupBlob(p);
    expect(compact.size).toBeLessThan(old.size);
    for(const blob of [old,compact]){
      const restored=await readProfileBackup(new File([blob],'codepath-progress.json'));
      expect(restored.exerciseVariants).toEqual(p.exerciseVariants);
      expect(restored.attempts).toEqual(p.attempts);
    }
  });
  it('bounds bytes before reading and still enforces the independent structured profile limits',async()=>{
    const text=vi.fn(async()=>'{}');
    await expect(readProfileBackup({name:'history.json',size:PROFILE_BACKUP_MAX_BYTES+1,text})).rejects.toThrow('Файл истории слишком большой');
    expect(text).not.toHaveBeenCalled();
    const file=new File([JSON.stringify({...createProfile(),extra:'x'.repeat(1_800_000)})],'history.json');
    await expect(readProfileBackup(file)).rejects.toThrow('Данные слишком большие');
  });
});

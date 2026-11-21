import {expect,it} from 'vitest';
import {createProfile} from '../storage/database';
import {isRestorableProfile} from '../storage/profile-format';
import {applyDynamic,dynamicReady} from './dynamic';
import {createPreparedCourse,preparedCourseId,preparedProgramId,canonicalPreparedMaterial} from '../content/prepared/catalog';
const at='2026-10-29T12:00:00.000Z';
it('opens ten prepared lessons with five exercise forms without a provider or consent, preserving earlier results',()=>{
 const previous=createProfile();previous.completed={'python-first-program':at};const started=applyDynamic(previous,{kind:'prepared-start',courseId:preparedCourseId,locale:'ru'},at,'prepared-test');
 expect(previous.dynamicLearning).toBeUndefined();expect(started.completed).toEqual(previous.completed);expect(started.aiConsent).toEqual(previous.aiConsent);
 const state=started.dynamicLearning!,program=state.programs[preparedProgramId];
 expect(program.providerKind).toBe('prepared');expect(program.guide).toBeUndefined();expect(program.accepted!.curriculum.nodes).toHaveLength(10);expect(Object.values(state.materials)).toHaveLength(10);
 expect(dynamicReady(program,'greetings')).toBe(true);expect(dynamicReady(program,'arithmetic')).toBe(false);expect(isRestorableProfile(started)).toBe(true);
 const answered=applyDynamic(started,{kind:'activity-answer',programId:preparedProgramId,nodeId:'greetings',activityId:'greetings-read',answers:[0]},at,'first-answer');
 expect(answered.dynamicLearning!.programs[preparedProgramId].progress.greetings.activities!.entries['greetings-read'].attempts[0].passed).toBe(true);
 expect(isRestorableProfile(answered)).toBe(true);
 for(const material of Object.values(state.materials))expect(material.content.activitySet!.items.map(item=>item.kind)).toEqual(['single-choice','multiple-choice','find-error','repair-code','write-code']);
 expect(applyDynamic(started,{kind:'prepared-start',courseId:preparedCourseId,locale:'en'},at,'again')).toBe(started);
});
it('rejects altered prepared source, forged checks, changed answers and a fabricated prepared program on import',()=>{
 const profile=applyDynamic(createProfile(),{kind:'prepared-start',courseId:preparedCourseId,locale:'ru'},at,'test');
 for(const field of ['reference','answer','validation','curriculum']){
  const altered=structuredClone(profile),state=altered.dynamicLearning!,material=Object.values(state.materials)[0];
  if(field==='reference'&&material.content.practice.kind==='model-review-v1')material.content.practice.verification!.checks[0].reference='print("fake")';
  if(field==='answer')material.content.activitySet!.items[0].answers=[2];
  if(field==='validation')material.validation={version:1,at,referencePassed:true,negativeRejected:true,activitySetVersion:1};
  if(field==='curriculum')state.programs[preparedProgramId].accepted!.curriculum.nodes[0].outcome='Unregistered course';
  expect(isRestorableProfile(altered),field).toBe(false);
 }
 expect(isRestorableProfile(profile)).toBe(true);
});
it('localizes prepared prose while keeping all executable sources, expected outputs and answer positions intact',()=>{
 const ru=createPreparedCourse(preparedCourseId,'ru',at),en=createPreparedCourse(preparedCourseId,'en',at);
 expect(en.programs[preparedProgramId].accepted!.curriculum.title).toBe('Python from your first programs');
 for(const [id,material]of Object.entries(en.materials)){
  const original=ru.materials[id];expect(material.content.sections.map(item=>item.example)).toEqual(original.content.sections.map(item=>item.example));
  expect(material.content.practice.kind).toBe('model-review-v1');
  if(material.content.practice.kind==='model-review-v1'&&original.content.practice.kind==='model-review-v1')expect(material.content.practice.verification).toEqual(original.content.practice.verification);
  expect(material.content.activitySet!.items.map(item=>item.answers)).toEqual(original.content.activitySet!.items.map(item=>item.answers));
  expect(canonicalPreparedMaterial(material,'en')).toBe(true);
 }
 en.materials[Object.keys(en.materials)[0]].content.title='Changed outside the registry';
 expect(createPreparedCourse(preparedCourseId,'en',at).materials[Object.keys(en.materials)[0]].content.title).toBe('Text and lines');
});

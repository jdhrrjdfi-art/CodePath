import {expect,it} from 'vitest';
import {mergePortableStates,portableState} from './portable-state.js';
import {createProfile} from '../storage/database';
import {completeOnboarding,updatePreferences} from '../learning/preferences';

const at='2026-12-18T12:00:00.000Z';
function draft(){
  const profile=createProfile();
  profile.onboardingDraft={version:1,step:'interests',interests:[],goal:{choice:'none',customMinutes:''}};
  return profile;
}

it('keeps onboarding complete when the other device edited an unrelated setting',()=>{
  const before=draft(),base=portableState(before);
  const done=portableState(completeOnboarding(before,[],null,at));
  const other=structuredClone(base);other.settings.fontSize=19;
  for(const [local,cloud] of [[done,other],[other,done]]){
    const merged=mergePortableStates(base,local,cloud);
    expect(merged.conflicts).toEqual([]);
    expect(merged.state).not.toHaveProperty('onboardingDraft');
    expect(merged.state.learningPreferences?.onboarding?.status).toBe('completed');
    expect(merged.state.settings.fontSize).toBe(19);
  }
});

it('keeps conflicting clear and change as two whole choices, never an empty goal',()=>{
  const before=updatePreferences(createProfile(),[],{kind:'custom',minutes:10},at);
  const base=portableState(before);
  const clear=portableState(updatePreferences(before,[],null,at));
  const edit=portableState(updatePreferences(before,[],{kind:'custom',minutes:45},at));
  for(const [local,cloud] of [[clear,edit],[edit,clear]]){
    const merged=mergePortableStates(base,local,cloud);
    expect(merged.state.learningPreferences?.dailyGoal).toEqual(local.learningPreferences!.dailyGoal);
    expect(merged.conflicts).toEqual([{
      path:'learningPreferences.dailyGoal',base:before.learningPreferences!.dailyGoal,
      local:local.learningPreferences!.dailyGoal,cloud:cloud.learningPreferences!.dailyGoal,
      basePresent:true,localPresent:true,cloudPresent:true,
    }]);
  }
});

it('keeps the other device\'s edited draft recoverable as one conflict when onboarding finishes',()=>{
  const before=draft(),base=portableState(before);
  const done=portableState(completeOnboarding(before,[],null,at));
  const editing=structuredClone(base);
  editing.onboardingDraft!.level='experienced';
  const merged=mergePortableStates(base,done,editing);
  expect(merged.state).not.toHaveProperty('onboardingDraft');
  expect(merged.conflicts).toEqual([{
    path:'onboardingDraft',base:base.onboardingDraft,local:undefined,cloud:editing.onboardingDraft,
    basePresent:true,localPresent:false,cloudPresent:true,
  }]);
});

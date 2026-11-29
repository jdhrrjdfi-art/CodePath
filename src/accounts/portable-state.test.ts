import {expect,it} from 'vitest';
import {portableState,preservePrivateCode} from './portable-state.js';
import {createProfile} from '../storage/database';
import {validRuntimeCheck} from '../content/runtime-practice.mjs';
it('keeps private stdout and compiler source out of progress uploads without changing check results',()=>{
 const profile=createProfile();
 const check={assessment:'execution',activityId:'write',passed:false,error:'private source in compiler diagnostic',rows:[{input:[0],expected:'2\n',actual:'private source printed by student',passed:false}]};
 const state={attempts:[{id:'attempt-one',at:new Date().toISOString(),code:'private student program',check}]};
 profile.dynamicLearning=state as unknown as typeof profile.dynamicLearning;
 const portable=portableState(profile),serialized=JSON.stringify(portable);
 expect(serialized).not.toContain('private source');expect(serialized).not.toContain('private student program');
 const uploaded=(portable.dynamicLearning as unknown as typeof state).attempts[0].check;
 expect(validRuntimeCheck(uploaded,{checks:[{activityId:'write',tests:[{stdout:'2\n'}]}]})).toBe(true);
 expect(preservePrivateCode(profile,portable).dynamicLearning).toEqual(state);
});

it('round-trips both snow states through the portable account payload',()=>{
 const profile=createProfile();
 for(const snow of [true,false]){profile.settings.appearance={...profile.settings.appearance,snow} as typeof profile.settings.appearance;expect(portableState(portableState(profile)).settings.appearance?.snow).toBe(snow);}
});

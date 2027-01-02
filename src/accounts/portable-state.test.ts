import {expect,it} from 'vitest';
import {mergePortableStates,portableState,preservePrivateCode,reconcileLegacyPortableState} from './portable-state.js';
import {createProfile} from '../storage/database';
import {appearanceSettings} from '../appearance/settings';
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
it('keeps an explicitly empty preference list in the portable snapshot',()=>{
 const profile=createProfile();
 profile.learningPreferences={version:1,interests:[],dailyGoal:null,onboarding:{status:'completed',at:'2026-01-01T00:00:00.000Z'}};
 expect(portableState(profile).learningPreferences?.interests).toEqual([]);
});

it('syncs feature discovery and recommendation dismissals in the portable settings snapshot',()=>{
 const profile=createProfile();
 profile.settings.exploredFeatures=['appearance-settings','custom-accent','custom-background'];
 profile.settings.dismissedSuggestions=['custom-accent','custom-background'];
 profile.settings.recommendationHistory=['lesson:hello-web','feature:custom-accent'];
 profile.settings.dismissedRecommendations=['interest:language:julia'];
 const portable=portableState(profile);
 expect(portable.settings.exploredFeatures).toEqual(profile.settings.exploredFeatures);
 expect(portable.settings.dismissedSuggestions).toEqual(profile.settings.dismissedSuggestions);
 expect(portable.settings.recommendationHistory).toEqual(profile.settings.recommendationHistory);
 expect(portable.settings.dismissedRecommendations).toEqual(profile.settings.dismissedRecommendations);
 expect(portableState(portable).settings.exploredFeatures).toEqual(profile.settings.exploredFeatures);
 expect(portableState(portable).settings.dismissedSuggestions).toEqual(profile.settings.dismissedSuggestions);
 expect(portableState(portable).settings.recommendationHistory).toEqual(profile.settings.recommendationHistory);
 expect(portableState(portable).settings.dismissedRecommendations).toEqual(profile.settings.dismissedRecommendations);
});

it('uses cloud preferences as authoritative when a stale local cache has the same revision',()=>{
 const local=createProfile();
 local.settings.cloudStateRevision=7;
 local.learningPreferences={version:1,interests:[{kind:'language',languageId:'python'},{kind:'language',languageId:'julia'}],dailyGoal:null,onboarding:{status:'completed',at:'2026-01-01T00:00:00.000Z'}};
 const cloud=portableState(local);
 cloud.learningPreferences={...cloud.learningPreferences!,interests:[{kind:'language',languageId:'python'}]};
 const hydrated=createProfile();
 hydrated.settings.cloudStateRevision=7;
 hydrated.learningPreferences=local.learningPreferences;
 Object.assign(hydrated,preservePrivateCode(hydrated,cloud));
 expect(hydrated.learningPreferences?.interests).toEqual([{kind:'language',languageId:'python'}]);
});

it('merges independent cloud changes while treating preference arrays as replacements and retaining conflicts',()=>{
 const profile=createProfile();
 profile.learningPreferences={version:1,interests:[{kind:'language',languageId:'python'},{kind:'language',languageId:'julia'}],dailyGoal:null,onboarding:{status:'completed',at:'2026-01-01T00:00:00.000Z'}};
 const base=portableState(profile);
 const local=structuredClone(base),cloud=structuredClone(base);
 local.learningPreferences={...local.learningPreferences!,interests:[{kind:'language',languageId:'python'}]};
 cloud.settings={...cloud.settings,fontSize:21};
 cloud.learningPreferences={...cloud.learningPreferences!,interests:[{kind:'language',languageId:'python'},{kind:'language',languageId:'julia'},{kind:'language',languageId:'javascript'}]};
 const merged=mergePortableStates(base,local,cloud);
 expect(merged.state.learningPreferences?.interests).toEqual([{kind:'language',languageId:'python'}]);
 expect(merged.state.settings.fontSize).toBe(21);
 expect(merged.conflicts).toContainEqual(expect.objectContaining({path:'learningPreferences.interests',localPresent:true,cloudPresent:true}));
 expect(merged.conflicts[0].local).toEqual([{kind:'language',languageId:'python'}]);
 expect(merged.conflicts[0].cloud).toEqual([{kind:'language',languageId:'python'},{kind:'language',languageId:'julia'},{kind:'language',languageId:'javascript'}]);
});

it('unions append-only recommendation history from concurrent devices',()=>{
 const base=portableState(createProfile()),local=structuredClone(base),cloud=structuredClone(base);
 local.settings.recommendationHistory=['lesson:python-one'];
 local.settings.dismissedRecommendations=['feature:custom-accent'];
 cloud.settings.recommendationHistory=['lesson:python-two'];
 cloud.settings.dismissedRecommendations=['interest:language:julia'];
 const result=mergePortableStates(base,local,cloud);
 expect(result.state.settings.recommendationHistory).toEqual(['lesson:python-one','lesson:python-two']);
 expect(result.state.settings.dismissedRecommendations).toEqual(['feature:custom-accent','interest:language:julia']);
 expect(result.conflicts).toHaveLength(0);
});

it('keeps distinct values from legacy local and cloud snapshots when no base snapshot exists',()=>{
 const local=portableState(createProfile()),cloud=structuredClone(local);
 local.learningPreferences={version:1,interests:[{kind:'language',languageId:'python'}],dailyGoal:null,onboarding:{status:'completed',at:'2026-01-01T00:00:00.000Z'}};
 cloud.learningPreferences={version:1,interests:[{kind:'language',languageId:'julia'}],dailyGoal:null,onboarding:{status:'completed',at:'2026-01-01T00:00:00.000Z'}};
 const result=mergePortableStates(undefined,local,cloud);
 expect(result.state.learningPreferences?.interests).toEqual(local.learningPreferences.interests);
 expect(result.conflicts).toContainEqual(expect.objectContaining({path:'learningPreferences.interests',localPresent:true,cloudPresent:true,basePresent:false}));
});

it('migrates an equal-revision legacy cache from cloud while preserving the removed preference as a conflict copy',()=>{
 const local=portableState(createProfile()),cloud=structuredClone(local);
 local.learningPreferences={version:1,interests:[{kind:'language',languageId:'python'},{kind:'language',languageId:'julia'}],dailyGoal:null,onboarding:{status:'completed',at:'2026-01-01T00:00:00.000Z'}};
 cloud.learningPreferences={...local.learningPreferences,interests:[{kind:'language',languageId:'python'}]};
 const result=reconcileLegacyPortableState(local,cloud,7,7);
 expect(result.state.learningPreferences?.interests).toEqual([{kind:'language',languageId:'python'}]);
 expect(result.pending).toBe(false);
 expect(result.conflicts).toContainEqual(expect.objectContaining({path:'learningPreferences.interests',local:[{kind:'language',languageId:'python'},{kind:'language',languageId:'julia'}],cloud:[{kind:'language',languageId:'python'}]}));
});
it('keeps a legacy local snapshot pending only when its recorded cloud revision is newer',()=>{
 const local=portableState(createProfile()),cloud=structuredClone(local);
 local.learningPreferences={version:1,interests:[{kind:'language',languageId:'julia'}],dailyGoal:null,onboarding:{status:'completed',at:'2026-01-01T00:00:00.000Z'}};
 cloud.learningPreferences={...local.learningPreferences,interests:[]};
 const result=reconcileLegacyPortableState(local,cloud,9,8);
 expect(result.state.learningPreferences?.interests).toEqual([{kind:'language',languageId:'julia'}]);
 expect(result.pending).toBe(true);
 expect(result.conflicts).toHaveLength(1);
});

it('round-trips an exact custom accent and system preference but never serializes arbitrary CSS',()=>{
  const profile=createProfile();
  profile.settings.appearance=appearanceSettings({accent:'indigo',customAccent:'#23aB49'});
  for(const theme of ['dark','light','system'] as const){
    profile.settings.theme=theme;
    const saved=portableState(portableState(profile));
    expect(saved.settings.theme).toBe(theme);
    expect(saved.settings.appearance?.customAccent).toBe('#23aB49');
  }
  for(const invalid of ['#123','#12345678','red','#aaaaaa;opacity:0']){
    profile.settings.appearance.customAccent=invalid;
    expect(portableState(profile).settings.appearance).not.toHaveProperty('customAccent');
  }
});

it('keeps a local colour edit and a concurrent theme change on another device',()=>{
  const profile=createProfile();
  profile.settings.appearance=appearanceSettings({accent:'indigo',customAccent:'#123abc'});
  const base=portableState(profile);
  profile.settings.appearance.customAccent='#010905';
  const local=portableState(profile),cloud=portableState(base);
  cloud.settings.theme='light';
  const merged=mergePortableStates(base,local,cloud);
  expect(merged.conflicts).toHaveLength(0);
  expect(merged.state.settings.theme).toBe('light');
  expect(merged.state.settings.appearance?.customAccent).toBe('#010905');
});

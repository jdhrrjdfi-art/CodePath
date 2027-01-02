import {createPreparedCourse,preparedCourseId} from '../content/prepared/catalog';
import {expect,it} from 'vitest';
import {forecastPeriods,forecastRequest,languageProgress,selectedGuidedPrograms} from './ai-forecast';
import {createProfile} from '../storage/database';
import {portableState} from '../accounts/portable-state.js';
import {alignSelectedLanguage,updatePreferences,completeOnboarding,createLearningPreferences} from './preferences';

it('automatically uses the chosen language and preserves its old work',()=>{
  const profile=createProfile();profile.selectedCourseId='web-practice';
  profile.settings.forecastLanguage='javascript';
  profile.completed['python-first-program']='2026-10-25T10:00:00Z';
  const next=updatePreferences(profile,[{kind:'language',languageId:'python'}],null,'2026-10-25T11:00:00Z');
  expect(next.selectedCourseId).toBe('python-basics');expect(next.settings.forecastLanguage).toBe('python');expect(next.completed).toBe(profile.completed);
  expect(alignSelectedLanguage(next)).toBe(next);
  expect(completeOnboarding(profile,[{kind:'language',languageId:'python'}],null,'2026-10-25T11:00:00Z').selectedCourseId).toBe('python-basics');
  expect(updatePreferences(next,[],null,'2026-10-25T11:00:00Z').selectedCourseId).toBeNull();
});

it('requires all three actual AI outcomes instead of substituting a formula',()=>{
  expect(forecastPeriods('{"day":"print","week":"loops","month":"project"}')).toEqual({day:'print',week:'loops',month:'project'});
  for(const text of ['not JSON','{}','{"day":"x","week":"y"}','{"day":42,"week":"x","month":"y"}'])expect(()=>forecastPeriods(text)).toThrow();
});
it('sends bounded learning facts without drafts or account credentials',()=>{
  const profile=createProfile();profile.settings.forecastGoals={python:{goal:'Build a small app',daysPerWeek:4}};
  profile.settings.demoUsername='private-name';profile.settings.forecastAi={python:{enabled:true}};
  profile.attempts=[{lessonId:'python-first-program',at:new Date().toISOString(),passed:false,failedTests:['output'],assistance:{hintLevel:1}}];
  Object.assign(profile.attempts[0],{code:'secret source'});
  const request=forecastRequest(profile,'python');
  expect(request.question.length).toBeLessThanOrEqual(1000);expect(request.goal.length).toBeLessThanOrEqual(600);
  expect(request.facts.length).toBeLessThanOrEqual(30);expect(JSON.stringify(request)).not.toContain('secret source');expect(JSON.stringify(request)).not.toContain('private-name');
  expect(JSON.parse(request.goal)).toMatchObject({checks28:1,failures28:1,assisted28:1});
  expect(portableState(profile).settings.forecastAi).toBeUndefined();
});
it('derives percentage only from completed real programme lessons',()=>{
  const profile=createProfile(),before=languageProgress(profile,'python');
  profile.completed['python-first-program']=new Date().toISOString();
  const after=languageProgress(profile,'python');
  expect(after.completed).toBe(before.completed+1);expect(after.percent).toBeGreaterThan(before.percent);expect(after.percent).toBeLessThanOrEqual(100);
});

it('counts the active accepted programme, excluding older revisions and unaccepted proposals',()=>{
 const profile=createProfile(),state=createPreparedCourse(preparedCourseId,'ru','2026-11-05T00:00:00Z'),base=Object.values(state.programs)[0];
 const older=structuredClone(base);older.id='older';older.providerKind='local';older.accepted!.at='2026-11-04T00:00:00Z';
 const active=structuredClone(base);active.id='active';active.providerKind='local';active.accepted!.at='2026-11-05T00:00:00Z';
 active.progress[active.accepted!.curriculum.nodes[0].id].activities!.completedAt='2026-11-05T00:01:00Z';
 const proposal=structuredClone(base);proposal.id='proposal';proposal.providerKind='local';delete proposal.accepted;
 profile.dynamicLearning={...state,programs:{older,active,proposal}};
 expect(languageProgress(profile,'python')).toEqual({total:10,completed:1,percent:10});
 expect(languageProgress(profile,'javascript')).toEqual({total:0,completed:0,percent:0});
});
it('prepared mode measures its ten lessons instead of old course lessons or archived AI routes',()=>{
 const profile=createProfile();profile.aiSetup={mode:'none',modelId:'qwen3-4b-q4km'};profile.completed['python-first-program']='2026-11-05T00:00:00Z';
 expect(languageProgress(profile,'python')).toEqual({total:10,completed:0,percent:0});
});

it('keeps saved guided-program progress but exposes it only while its language is selected',()=>{
 const profile=createProfile();
 const state=createPreparedCourse(preparedCourseId,'ru','2026-11-05T00:00:00Z');
 const program=structuredClone(Object.values(state.programs)[0]);
 program.id='julia-guided';program.providerKind='local';
 program.request.subject={kind:'language',key:'julia',title:'Julia'};
 program.guide={version:1,enabled:true,currentNodeId:program.accepted!.curriculum.nodes[0].id,requested:[],decisions:[]};
 profile.dynamicLearning={...state,programs:{[program.id]:program}};
 profile.learningPreferences={...createLearningPreferences(),interests:[{kind:'language',languageId:'python'}]};
 expect(selectedGuidedPrograms(profile)).toEqual([]);
 profile.learningPreferences!.interests.push({kind:'language',languageId:'julia'});
 expect(selectedGuidedPrograms(profile).map(item=>item.id)).toEqual(['julia-guided']);
 expect(profile.dynamicLearning.programs['julia-guided'].progress).toEqual(program.progress);
});

it('an explicitly selected AI does not show an unrelated legacy course as its current programme',()=>{
 const profile=createProfile();profile.aiSetup={mode:'local',modelId:'qwen3-4b-q4km'};
 profile.completed['python-first-program']='2026-11-05T00:00:00Z';
 expect(languageProgress(profile,'python')).toEqual({total:0,completed:0,percent:0});
});

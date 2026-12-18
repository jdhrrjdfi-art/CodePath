import {expect,it} from 'vitest';
import {activityMaterial,curriculum,learningRequest} from '../../tests/dynamic-fixtures.mjs';
import {formulaCases} from '../content/dynamic-contract.mjs';
import {createProfile} from '../storage/database';
import {isRestorableDynamic} from '../storage/dynamic-format';
import {applyDynamic,mergeDynamicLearning} from './dynamic';
import {guidedWork} from './guided-learning';
import type {DynamicAction,DynamicMaterial,LearningRequest,GuidanceDecision} from '../domain/dynamic';

const at='2026-12-18T12:00:00.000Z',programId='guided',nodeId='rectangle-area';
function snapshots(decision:GuidanceDecision){
  let p=createProfile();
  function dispatch(action:DynamicAction){p=applyDynamic(p,action,at,crypto.randomUUID());}
  dispatch({kind:'propose',program:{id:programId,createdAt:at,providerKind:'local',request:learningRequest as LearningRequest,
    proposal:curriculum,materials:{},progress:{},guide:{version:1,enabled:true,currentNodeId:nodeId,requested:[],decisions:[]}}});
  const content=activityMaterial() as DynamicMaterial;
  dispatch({kind:'material',programId,nodeId,material:{id:'material',content,createdAt:at,providerKind:'local',validation:{version:1,at,referencePassed:true,negativeRejected:true,activitySetVersion:1}}});
  for(const item of content.activitySet!.items){
    if(['write-code','repair-code','remove-line'].includes(item.kind)&&content.practice.kind==='python-formula-v1'){
      dispatch({kind:'activity-attempt',programId,nodeId,activityId:item.id,code:content.practice.reference,
        check:{passed:true,error:null,rows:formulaCases(content.practice).map(row=>({...row,actual:row.expected,passed:true}))}});
    }else dispatch({kind:'activity-answer',programId,nodeId,activityId:item.id,answers:item.answers});
  }
  dispatch({kind:'guided-reserve',programId,key:'next:'+nodeId});
  const stale=p.dynamicLearning!;
  dispatch({kind:'guided-decision',programId,nodeId,id:crypto.randomUUID(),decision});
  return {stale,advanced:p.dynamicLearning!};
}
const next:GuidanceDecision={kind:'continue',nextNodeId:'compound-area',reinforcement:null,reason:'The activities are complete.'};
it('does not strand a returning learner on the previous reserved step or lose a newer decision',()=>{
  const {stale,advanced}=snapshots(next);
  for(const [local,remote] of [[stale,advanced],[advanced,stale]]){
    const merged=mergeDynamicLearning(local,remote)!;
    expect(isRestorableDynamic(merged)).toBe(true);
    expect(merged.programs.guided.guide).toEqual(advanced.programs.guided.guide);
    expect(guidedWork(merged.programs.guided,merged)?.key).toBe('material:compound-area');
  }
});
it('brings the syllabus for a newer reinforcement and does not unpause the local learner',()=>{
  const {stale,advanced}=snapshots({kind:'reinforce',nextNodeId:nodeId,reason:'Review the previous step.',reinforcement:{title:'Another area calculation',outcome:'Explain the returned area without hints.'}});
  const paused=structuredClone(stale);paused.programs.guided.guide!.enabled=false;
  const merged=mergeDynamicLearning(paused,advanced)!;
  expect(merged.programs.guided.accepted).toEqual(advanced.programs.guided.accepted);
  expect(merged.programs.guided.guide).toEqual({...advanced.programs.guided.guide,enabled:false});
  expect(isRestorableDynamic(merged)).toBe(true);
  expect(guidedWork(merged.programs.guided,merged)).toBeNull();
});

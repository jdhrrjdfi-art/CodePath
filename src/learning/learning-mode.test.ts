import { describe, expect, it } from 'vitest';
import { createProfile } from '../storage/database';
import { alignAiLearning } from './learning-mode';
import type { DynamicProgram } from '../domain/dynamic';

function fixture() {
 const p=createProfile();p.aiSetup={mode:'local',modelId:'qwen3-4b-q4km'};
 const program={id:'p',createdAt:'2026-11-05',providerKind:'local',accepted:{curriculum:{nodes:[{id:'first',prerequisites:[]}]}},progress:{},materials:{},guide:{version:1,enabled:false,currentNodeId:'first',requested:['material:first'],decisions:[]},personalization:{enabled:false,at:'old'}} as unknown as DynamicProgram;
 p.dynamicLearning={version:1,programs:{p:program},materials:{}} as NonNullable<typeof p.dynamicLearning>;
 return p;
}
describe('one chosen learning mode',()=>{
 it('resumes accepted AI learning without discarding failures, lessons or attempts',()=>{
  const p=fixture(),next=alignAiLearning(p),program=next.dynamicLearning!.programs.p;
  expect(program.guide?.enabled).toBe(true);expect(program.personalization?.enabled).toBe(true);
  expect(program.guide?.requested).toEqual(['material:first']);expect(program.materials).toBe(p.dynamicLearning!.programs.p.materials);
  expect(alignAiLearning(next)).toBe(next);
 });
 it('adds guidance to older accepted manual programs',()=>{const p=fixture();delete p.dynamicLearning!.programs.p.guide;expect(alignAiLearning(p).dynamicLearning!.programs.p.guide?.currentNodeId).toBe('first');});
 it('preserves prepared courses and never accepts archived proposals',()=>{const p=fixture();p.dynamicLearning!.programs.p.providerKind='prepared';expect(alignAiLearning(p)).toBe(p);p.dynamicLearning!.programs.p.providerKind='local';delete p.dynamicLearning!.programs.p.accepted;expect(alignAiLearning(p)).toBe(p);});
 it('none mode leaves saved AI history intact',()=>{const p=fixture();p.aiSetup!.mode='none';expect(alignAiLearning(p)).toBe(p);});
});

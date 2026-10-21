import { describe, expect, it } from 'vitest';
import { createProfile } from '../storage/database';
import { validateGraph } from './skill-graph.mjs';
import { skills, readySkills, saveLanguageLearning, skillReport, localRecommendations, goalCount } from './skills';
import { pythonBranchLessons, pythonBranchFlows } from '../content/python-branches';
import { assessExercise } from './exercise-feedback';
import type { ExerciseContext } from '../domain/practice';
import { lessonCatalog } from '../content/catalog';

function chosen() { const profile=createProfile(); profile.learningPreferences!.interests=[{kind:'language',languageId:'python'},{kind:'language',languageId:'javascript'}]; return profile; }
describe('language-scoped skills and factual evidence', () => {
  it('validates actual lesson references, rejects cycles, unknown and cross-language prerequisites', () => {
    expect(validateGraph(skills,lessonCatalog.map(lesson=>lesson.id),['python'])).toBe(true);
    const cycle=structuredClone(skills); cycle[0].prerequisites=[{skillId:'python.variables'}];
    expect(()=>validateGraph(cycle)).toThrow(/Cyclic/);
    expect(()=>validateGraph([{...skills[0],prerequisites:[{skillId:'unknown'}]}])).toThrow(/reference/);
    expect(()=>validateGraph([skills[0],{...skills[1],languageId:'javascript'}])).toThrow(/reference/);
    expect(()=>validateGraph(skills,['missing'],['python'])).toThrow(/Unknown/);
  });
  it('unlocks two verified branches from one shared historical introduction, never a preparing skill', () => {
    const profile=chosen();
    expect(readySkills(profile,'python').map(skill=>skill.id)).toEqual(['python.print']);
    profile.completed['python-first-program']='2026-10-19T10:00:00Z';
    expect(localRecommendations(profile,'python').map(item=>item.skillId)).toEqual(['python.variables','python.arithmetic']);
    expect(readySkills(profile,'javascript')).toEqual([]);
    expect(localRecommendations(profile,'python').every(item=>item.evidenceIds.includes('completed:python-first-program'))).toBe(true);
  });
  it('preserves independent goals/routes, does not grant evidence or add a language on choice', () => {
    let profile=chosen(); profile.completed['python-first-program']='2026-10-19T10:00:00Z';
    profile=saveLanguageLearning(profile,'javascript',{goal:{kind:'work',description:'Моя работа'}});
    profile=saveLanguageLearning(profile,'python',{path:{skillIds:['python.variables'],currentSkillId:'python.variables'},goal:{kind:'projects',description:'Мои файлы'}});
    profile=saveLanguageLearning(profile,'python',{path:{skillIds:['python.variables','python.arithmetic'],currentSkillId:'python.arithmetic'}});
    expect(profile.languageLearning!.javascript.goal!.description).toBe('Моя работа');
    expect(profile.languageLearning!.python.path.skillIds).toHaveLength(2);
    expect(skillReport(profile,skills[1]).evidence).toEqual([]);
    expect(saveLanguageLearning(profile,'cpp',{path:{skillIds:[]}})).toBe(profile);
    expect(saveLanguageLearning(profile,'python',{path:{skillIds:['javascript.other']}})).toBe(profile);
    expect(saveLanguageLearning(profile,'python',{path:{skillIds:['python.files'],currentSkillId:'python.files'}})).toBe(profile);
    expect(profile.learningPreferences!.interests).toHaveLength(2);
  });
  it('separates theory, historical completion, hints, independent checks, transfer and review', () => {
    const profile=chosen(); const lesson=pythonBranchLessons[0];
    profile.completed[lesson.id]='2026-10-19T10:00:00Z';
    profile.attempts=[
      {lessonId:lesson.id,exerciseId:'variable-change',practiceVersion:1,at:'2026-10-19T10:00:00Z',passed:true,failedTests:[],assistance:{hintLevel:1}},
      {lessonId:lesson.id,exerciseId:'variable-own',practiceVersion:1,at:'2026-10-19T10:01:00Z',passed:true,failedTests:[],assistance:{hintLevel:0}},
      {lessonId:lesson.id,exerciseId:'variable-own',practiceVersion:1,at:'2026-10-19T10:02:00Z',passed:true,failedTests:[],assistance:{hintLevel:0}},
      {lessonId:lesson.id,exerciseId:'variable-number',practiceVersion:1,at:'2026-10-19T10:03:00Z',passed:false,failedTests:['variable-number:output']},
      {lessonId:lesson.id,exerciseId:'invented',practiceVersion:1,at:'2026-10-19T10:04:00Z',passed:true,failedTests:[]},
    ];
    const report=skillReport(profile,skills[1]);
    expect(report.independent).toBe(1);expect(report.assisted).toBe(1);expect(report.passed).toBe(2);expect(report.review).toBe(true);
    expect(report.theory).toBe(false); expect(goalCount(profile,'python','day',new Date('2026-10-19T15:00:00Z'))).toBe(2);
    expect(goalCount(profile,'javascript','day')).toBe(0);
  });
  it('every new lesson has full authored theory, three exercises, hints and separate checked reinforcement', () => {
    for(const lesson of pythonBranchLessons) {
      expect(lesson.exercises).toHaveLength(3); expect(pythonBranchFlows.find(flow=>flow.lessonId===lesson.id)!.steps.length).toBeGreaterThanOrEqual(3);
      for(const exercise of lesson.exercises) { expect(exercise.hints).toHaveLength(3);expect(lesson.reinforcements![exercise.id].starter).toBe('');expect(exercise.solutionExplanation).toBeTruthy(); }
    }
  });
  it('accepts numeric alternatives and requires real observed constructs, not a ready string', () => {
    const exercise=pythonBranchLessons[1].exercises[0];
    const context:ExerciseContext={lessonId:'python-arithmetic',exerciseId:exercise.id,practiceVersion:1,code:'print(7 + 5)',goal:exercise.prompt,expected:{kind:'calculation',printCalls:1},execution:{status:'success',stdout:'12.0\n',stderr:'',durationMs:1},printCalls:1,help:{hintLevel:0},features:{variableOutput:false,calculationOutput:true,arithmeticTrace:{version:1,supported:true,printed:[{kind:'operation',operator:'+',operands:[{kind:'number',value:7},{kind:'number',value:5}]}]}}};
    expect(assessExercise(exercise,context).results.every(item=>item.passed)).toBe(true);
    expect(assessExercise(exercise,{...context,features:undefined}).results.every(item=>item.passed)).toBe(false);
    expect(assessExercise(exercise,{...context,execution:{...context.execution,stdout:'13\n'}}).diagnosis!.expected).toBeUndefined();
    const free=pythonBranchLessons[0].exercises[1];
    const legacy = { ...context, exerciseId: free.id, execution: { ...context.execution, stdout: '007\n' }, features: { variableOutput: true, calculationOutput: false } };
    expect(assessExercise(free, legacy).results.every(item => item.passed)).toBe(false);
    expect(assessExercise(free, { ...legacy, code: 'spot = "007"\nprint(spot)', features: { ...legacy.features, variableTrace: { version: 1, supported: true, printed: [{ value: '007', reference: true, bindings: [{ name: 'spot', values: ['007'] }], line: 2 }] } } }).results.every(item => item.passed)).toBe(true);
  });
});

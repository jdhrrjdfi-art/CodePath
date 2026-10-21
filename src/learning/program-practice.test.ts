import { describe, expect, it } from 'vitest';
import { createProfile } from '../storage/database';
import { completeOnboarding } from './preferences';
import { addProgramProposal, decideProgram, programFacts, programSnapshot } from './programs';
import { createVariant, chooseVariant, lessonVariants, variantDraftId, variantHelp } from './variants';
import { nextProgramSpec, programPreparedLessonIds, programStepContext, programStepProgress, programStepReady, selectProgramVariant } from './program-practice';
import { programPreparedPool, programTemplateIds, preparedProgramSpec } from '../content/program-tasks.mjs';
import { validateProgramProposal } from '../content/program-contract.mjs';
import { variantFingerprint, validateVariantSpec } from '../content/exercise-templates.mjs';
import { variantPreflightCases, variantContentFingerprint } from '../content/variant-cases.mjs';
import { getPythonLesson } from '../content/catalog';
import { languageSkills, readySkills } from './skills';
import type { ProgramProposal, ProgramReference, ProgramStep } from '../domain/program';
import type { PreflightReceipt, VariantSpec } from '../domain/variants';
import type { Profile } from '../domain/types';

const at = '2026-10-20T08:00:00Z';
const step = (skillId: string, changes: Partial<ProgramStep> = {}): ProgramStep => ({ skillId, action: 'practice', difficulty: 'intro', practiceCount: 2, reason: 'Контролируемый план для unit-теста', evidenceIds: [], ...changes });
const reference: ProgramReference = { languageId: 'python', revisionId: 'proposal-0001', stepIndex: 0 };
function profileWithProgram(steps = [step('python.print'), step('python.variables')]) {
  let profile = completeOnboarding(createProfile(), [{kind:'language',languageId:'python'},{kind:'language',languageId:'javascript'}], null, at);
  const proposal: ProgramProposal = { summary: 'Unit proposal, not live AI', explanationStyle: 'examples', targetSkillId: null, steps };
  profile = addProgramProposal(profile, 'python', proposal, 'local', programSnapshot(profile, 'python'), reference.revisionId, at);
  return decideProgram(profile, 'python', reference.revisionId, true, at);
}
function controlledReceipt(spec: VariantSpec): PreflightReceipt {
  return { version:1, graderVersion:2, runtime:'pyodide', checkedAt:at, specFingerprint:variantFingerprint(spec), contentFingerprint:variantContentFingerprint(spec),
    cases:variantPreflightCases(spec).map(test=>({...test,actualPassed:test.expected,protocolValid:true,executionStatus:'success',checks:[{id:'preflight:output',passed:test.expected},{id:'preflight:print',passed:test.expected}]})) as PreflightReceipt['cases'] };
}
function publish(profile: Profile, ref = reference, id = 'variant-0001') {
  const { lesson } = programStepContext(profile, ref), spec = nextProgramSpec(profile, ref);
  return createVariant(profile, lesson, lesson.exercises[0].id, spec, 'prepared', 'alternate', id, at, {program:ref,preflight:controlledReceipt(spec)});
}
function controlledSuccess(profile: Profile, id: string, helped = false): Profile {
  const variant = profile.exerciseVariants!.items[id], help = {hintLevel:helped ? 1 : 0};
  return {...profile,exerciseVariants:{...profile.exerciseVariants!,items:{...profile.exerciseVariants!.items,[id]:{...variant,attempts:[...variant.attempts,{at,code:'synthetic checked attempt',passed:true,contractVersion:1,help,failedTests:[]}]}}},
    attempts:[...profile.attempts,{at,lessonId:variant.lessonId,exerciseId:variant.exercise.id,practiceVersion:getPythonLesson(variant.lessonId)!.practiceVersion,variantId:id,passed:true,contractVersion:1,assistance:help,failedTests:[]}]};
}
describe('accepted programs control real task series, not static lesson percentages', () => {
  it('has at least six distinct bounded prepared tasks for every registered difficulty, with honest form restrictions', () => {
    for (const skillId of ['python.print','python.variables','python.arithmetic']) for (const difficulty of ['intro','basic','transfer'] as const) {
      const current = step(skillId,{difficulty}), used: string[] = [];
      for (let index=0;index<6;index++) {
        const spec = preparedProgramSpec(skillId,current,used) as VariantSpec;
        expect(validateVariantSpec(spec,skillId)).toEqual(spec); expect(programTemplateIds(skillId,current)).toContain(spec.templateId);
        used.push(variantFingerprint(spec));
      }
      expect(new Set(used).size).toBe(6);
    }
    expect(programTemplateIds('python.variables',step('python.variables'))).not.toContain('variable.timeline');
    expect(programPreparedPool('python.print',step('python.print',{difficulty:'basic'})).some(spec=>spec.templateId==='print.postcard')).toBe(true);
  });
  it('requires accepted same-language references, real preflight artifacts and preparation before publishing', () => {
    const original = profileWithProgram(), frozen = structuredClone(original), context = programStepContext(original,reference), spec = nextProgramSpec(original,reference);
    expect(()=>createVariant(original,context.lesson,context.lesson.exercises[0].id,spec,'prepared','alternate','variant-0001',at,{program:reference})).toThrow();
    for (const invalid of [{...reference,languageId:'javascript'},{...reference,revisionId:'proposal-unknown'},{...reference,stepIndex:99},{...reference,stepIndex:1}]) expect(()=>publish(original,invalid)).toThrow();
    const unselected = {...original,learningPreferences:{...original.learningPreferences!,interests:[]}};
    expect(()=>programStepContext(unselected,reference)).toThrow(); expect(original).toEqual(frozen);
  });
  it('counts only distinct student passes, not task creation, theory or preflight; preparation is not mastery or an authored completion', () => {
    let profile=publish(profileWithProgram());
    expect(programStepProgress(profile,reference).completed).toBe(0); expect(programPreparedLessonIds(profile,'python')).toEqual([]);
    profile=controlledSuccess(profile,'variant-0001');
    expect(programStepReady(profile,{...reference,stepIndex:1})).toBe(false);
    profile=publish(profile,reference,'variant-0002'); profile=controlledSuccess(profile,'variant-0002',true);
    expect(programStepProgress(profile,reference)).toMatchObject({completed:2,total:2,independent:1,done:true});
    expect(programPreparedLessonIds(profile,'python')).toEqual(['python-first-program']);
    expect(programStepReady(profile,{...reference,stepIndex:1})).toBe(true);
    expect(readySkills(profile,'python').map(skill=>skill.id)).toContain('python.variables');
    expect(profile.completed).toEqual({}); expect(profile.languageLearning?.javascript).toBeUndefined();
    expect(programFacts(profile,'python')[0]).toMatchObject({independent:1,assisted:1,transfer:0,historical:false});
  });
  it('keeps standard selection and every accepted revision independent, including returning after a newer program', () => {
    let profile=profileWithProgram();
    profile={...profile,exerciseVariants:{version:1,items:{},activeByLesson:{'python-first-program':'existing-standard-selection'}}};
    profile=publish(profile); const first=profile.exerciseVariants!.items['variant-0001'];
    profile=publish(profile,reference,'variant-0002');
    profile=selectProgramVariant(profile,reference,first.id);
    expect(programStepProgress(profile,reference).active?.id).toBe(first.id);
    expect(profile.exerciseVariants!.activeByLesson['python-first-program']).toBe('existing-standard-selection');
    expect(lessonVariants(profile,first.lessonId)).toEqual([]); expect(chooseVariant(profile,first.lessonId,first.id)).toEqual(profile);
    const proposal=profile.languageLearning!.python.program!.revisions[0].proposal;
    profile=addProgramProposal(profile,'python',proposal,'local',programSnapshot(profile,'python'),'proposal-0002',at);
    profile=decideProgram(profile,'python','proposal-0002',true,at);
    profile=publish(profile,{...reference,revisionId:'proposal-0002'},'variant-0003');
    expect(programStepProgress(profile,reference).active?.id).toBe(first.id);
    expect(new Set(Object.values(profile.exerciseVariants!.items).map(variantDraftId)).size).toBe(3);
    expect(()=>selectProgramVariant(profile,reference,'variant-0003')).toThrow();
    expect(selectProgramVariant(profile,reference,first.id).languageLearning!.python.program!.activeId).toBe('proposal-0002');
  });
  it('does not publish duplicates or forms beyond the accepted difficulty and preserves explicit solution assistance', () => {
    let profile=publish(profileWithProgram()); const first=profile.exerciseVariants!.items['variant-0001'];
    const {lesson}=programStepContext(profile,reference);
    expect(()=>createVariant(profile,lesson,lesson.exercises[0].id,first.spec,'prepared','alternate','variant-0002',at,{program:reference,preflight:controlledReceipt(first.spec)})).toThrow(/уже есть/);
    profile=variantHelp(profile,first.id,'solution',at);
    const spec=nextProgramSpec(profile,reference);
    profile=createVariant(profile,lesson,lesson.exercises[0].id,spec,'prepared','reinforce','variant-0002',at,{program:reference,relatedVariantId:first.id,preflight:controlledReceipt(spec)});
    expect(profile.exerciseVariants!.items['variant-0002'].help.relatedSolutionViewedAt).toBe(at);
  });
  it('learn requires the actual understanding gate, practice/review allow recall without marking theory as passed', () => {
    expect(()=>publish(profileWithProgram([step('python.print',{action:'learn'})]))).toThrow(/подготовку/);
    for (const action of ['practice','review'] as const) expect(publish(profileWithProgram([step('python.print',{action})])).lessonLearning).toBeUndefined();
  });
  it('preparation references cover dependencies but never justify transfer difficulty or fabricated evidence', () => {
    const language=languageSkills('python'), proposal:ProgramProposal={summary:'Contract test',explanationStyle:'concise',targetSkillId:null,steps:[step('python.variables')]};
    expect(()=>validateProgramProposal(proposal,language,[],[],'evidence')).toThrow();
    expect(validateProgramProposal(proposal,language,[],[],'evidence',['python-first-program'])).toEqual(proposal);
    expect(()=>validateProgramProposal({...proposal,steps:[step('python.variables',{difficulty:'transfer'})]},language,[],[],'evidence',['python-first-program'])).toThrow(/Transfer/);
    expect(()=>validateProgramProposal(proposal,language,[],[],'evidence',['hello-web'])).toThrow();
  });
});

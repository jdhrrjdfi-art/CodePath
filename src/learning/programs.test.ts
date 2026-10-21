import { describe, expect, it } from 'vitest';
import { createProfile } from '../storage/database';
import { skills, saveLanguageLearning } from './skills';
import { activeProgram, addProgramProposal, decideProgram, programFacts, programReviewReason, programSnapshot } from './programs';
import { validateProgramProposal } from '../content/program-contract.mjs';
import type { ProgramProposal, ProgramStep } from '../domain/program';

const step = (skillId: string, changes: Partial<ProgramStep> = {}): ProgramStep => ({ skillId, action: 'learn', practiceCount: 2, difficulty: 'basic', reason: 'Начальная последовательность, пока без подтверждения знаний.', evidenceIds: [], ...changes });
const proposal = (steps = [step('python.print'), step('python.variables'), step('python.arithmetic')]): ProgramProposal => ({ summary: 'Предложение программы, не результат проверки.', explanationStyle: 'step-by-step', targetSkillId: null, steps });
const at = '2026-10-20T12:00:00Z';
function chosen() {
  let profile = createProfile();
  profile.learningPreferences!.interests = [{ kind: 'language', languageId: 'python' }, { kind: 'language', languageId: 'javascript' }];
  profile.completed['hello-web'] = at;
  return saveLanguageLearning(profile, 'python', { goal: { kind: 'projects', description: 'Хочу свой проект' }, path: { skillIds: [] } });
}
describe('versioned per-language AI program, not static variants or proof of mastery', () => {
  it('preserves a proposal until explicit acceptance, without changing path, goals, interests or completed lessons', () => {
    const original = chosen(), snapshot = programSnapshot(original, 'python');
    const proposed = addProgramProposal(original, 'python', proposal(), 'local', snapshot, 'proposal-0001', at);
    expect(activeProgram(proposed, 'python')).toBeUndefined();
    expect(proposed.completed).toEqual(original.completed);
    expect(proposed.languageLearning!.python.path).toEqual(original.languageLearning!.python.path);
    const accepted = decideProgram(proposed, 'python', 'proposal-0001', true, at);
    expect(activeProgram(accepted, 'python')!.version).toBe(1);
    expect(accepted.languageLearning!.python.path).toEqual(original.languageLearning!.python.path);
    expect(accepted.learningPreferences).toEqual(original.learningPreferences);
    expect(accepted.attempts).toEqual([]);
    expect(decideProgram(accepted, 'python', 'proposal-0001', true, at)).toBe(accepted);
  });
  it('keeps immutable revisions and explicit decisions when a goal changes or another proposal is declined', () => {
    let profile = chosen();
    profile = addProgramProposal(profile, 'python', proposal(), 'cloud', programSnapshot(profile, 'python'), 'proposal-0001', at);
    profile = decideProgram(profile, 'python', 'proposal-0001', true, at);
    const first = structuredClone(activeProgram(profile, 'python'));
    profile = saveLanguageLearning(profile, 'python', { goal: { kind: 'custom', description: 'Хочу обрабатывать файлы' } });
    expect(programReviewReason(profile, 'python')).toContain('Цель изменилась');
    profile = addProgramProposal(profile, 'python', { ...proposal(), targetSkillId: 'python.files' }, 'local', programSnapshot(profile, 'python'), 'proposal-0002', at);
    profile = decideProgram(profile, 'python', 'proposal-0002', false, at);
    expect(activeProgram(profile, 'python')).toEqual(first);
    expect(profile.languageLearning!.python.program!.revisions).toHaveLength(2);
    expect(profile.languageLearning!.python.goal!.description).toContain('файлы');
  });
  it('rejects stale responses and stale acceptance after a goal, preference or factual result changes', () => {
    const profile = chosen(), snapshot = programSnapshot(profile, 'python');
    const changed = saveLanguageLearning(profile, 'python', { goal: { kind: 'improve', description: '' } });
    expect(() => addProgramProposal(changed, 'python', proposal(), 'local', snapshot, 'proposal-0001', at)).toThrow(/изменились/);
    const proposed = addProgramProposal(profile, 'python', proposal(), 'local', snapshot, 'proposal-0001', at);
    const startChanged = saveLanguageLearning(proposed, 'python', { program: { ...proposed.languageLearning!.python.program!, startingPoint: 'zero' } });
    expect(() => decideProgram(startChanged, 'python', 'proposal-0001', true, at)).toThrow(/устарело/);
  });
  it('validates dependencies, availability, same-language IDs, evidence references, counts and exact model shape', () => {
    for (const invalid of [
      proposal([step('python.variables')]), proposal([step('python.files')]), proposal([step('javascript.variables')]),
      proposal([step('python.print', { evidenceIds: ['attempt:invented'] })]),
      proposal([step('python.print', { practiceCount: 99 })]),
      proposal([step('python.print', { difficulty: 'transfer' })]),
      proposal([step('python.print', { action: 'diagnose' })]),
      { ...proposal(), passed: true }, { ...proposal(), targetSkillId: 'unknown' },
    ]) expect(() => validateProgramProposal(invalid, skills)).toThrow();
    expect(validateProgramProposal(proposal(), skills)).toEqual(proposal());
    expect(validateProgramProposal({ ...proposal(), targetSkillId: 'python.files' }, skills).targetSkillId).toBe('python.files');
    expect(() => validateProgramProposal(proposal([step('python.arithmetic')]), skills, ['python-first-program'], [], 'zero')).toThrow(/zero/);
  });
  it('never turns theory, historical completion, a chosen goal or one old success into confirmed independent knowledge', () => {
    const profile = chosen();
    profile.completed['python-first-program'] = at;
    profile.attempts = [
      { lessonId: 'python-arithmetic', exerciseId: 'addition', practiceVersion: 1, passed: true, at, failedTests: [] },
    ];
    const facts = programFacts(profile, 'python');
    expect(facts.find(fact => fact.skillId === 'python.print')!.historical).toBe(true);
    expect(facts.every(fact => fact.independent === 0 && fact.transfer === 0)).toBe(true);
    expect(() => validateProgramProposal(proposal([step('python.arithmetic', { difficulty: 'transfer' })]), skills, ['python-first-program'], facts)).toThrow();
  });
  it('offers review after meaningful data, never performs regeneration or changes any route by itself', () => {
    let profile = chosen();
    profile = addProgramProposal(profile, 'python', proposal(), 'local', programSnapshot(profile, 'python'), 'proposal-0001', at);
    profile = decideProgram(profile, 'python', 'proposal-0001', true, at);
    profile.attempts = [{ lessonId: 'python-first-program', exerciseId: 'change-greeting', practiceVersion: 2, passed: false, at, failedTests: ['output'] }];
    expect(programReviewReason(profile, 'python')).toBe('');
    profile.attempts = [...profile.attempts, ...profile.attempts, ...profile.attempts];
    expect(programReviewReason(profile, 'python')).toContain('три новых');
    expect(profile.languageLearning!.python.program!.revisions).toHaveLength(1);
    expect(profile.languageLearning!.python.path.skillIds).toEqual([]);
  });
  it('roundtrips through old profile format without migrating IndexedDB or adding another language', () => {
    let profile = chosen();
    profile = addProgramProposal(profile, 'python', proposal(), 'local', programSnapshot(profile, 'python'), 'proposal-0001', at);
    profile = decideProgram(profile, 'python', 'proposal-0001', true, at);
    const restored = JSON.parse(JSON.stringify(profile));
    expect(restored.version).toBe(1);
    expect(activeProgram(restored, 'python')!.proposal).toEqual(proposal());
    expect(activeProgram(restored, 'javascript')).toBeUndefined();
    expect(() => addProgramProposal(profile, 'cpp', proposal(), 'local', programSnapshot(profile, 'cpp'), 'proposal-0002', at)).toThrow();
    for (const kind of ['language','work','projects','skill','improve','custom','unsure'] as const) expect(saveLanguageLearning(profile, 'python', { goal: { kind, description: '' } }).languageLearning!.python.goal!.kind).toBe(kind);
  });
});

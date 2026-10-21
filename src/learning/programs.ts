import { validateProgramProposal } from '../content/program-contract.mjs';
import type { Profile } from '../domain/types';
import type { ProgramFact, ProgramProposal, ProgramRevision, ProgramSnapshot } from '../domain/program';
import type { ModelLocation } from '../ai/contracts';
import { chosenLanguageIds, languageSkills, skillEvidence, evidenceTaskIdentity } from './skills';
import { programPreparedLessonIds } from './program-practice';

export function programFacts(profile: Profile, languageId: string): ProgramFact[] {
  return languageSkills(languageId).map(skill => {
    const events = skillEvidence(profile, skill);
    const proven = events.filter(event => event.source.startsWith('attempt:') && profile.attempts[Number(event.source.slice(8))]?.contractVersion === 1);
    const independent = new Set<string>(), transfer = new Set<string>(), families = new Set<string>();
    for (const event of proven.filter(event => event.kind !== 'difficulty' && !event.helped)) {
      const identity = evidenceTaskIdentity(profile, event);
      if (independent.has(identity)) continue;
      const attempt = profile.attempts[Number(event.source.slice(8))];
      const variant = attempt?.variantId ? profile.exerciseVariants?.items[attempt.variantId] : undefined;
      const family = variant?.spec.templateId ?? event.exerciseId ?? '';
      if (event.kind === 'transfer' && independent.size >= 2 && [...families].some(previous => previous !== family)) transfer.add(identity);
      independent.add(identity); families.add(family);
    }
    const assisted = new Set(events.filter(event => event.helped && event.kind !== 'difficulty').map(event => evidenceTaskIdentity(profile, event))).size;
    return { skillId: skill.id, independent: independent.size, assisted, transfer: transfer.size,
      difficulties: events.filter(event => event.kind === 'difficulty').length,
      theory: events.some(event => event.kind === 'theory'), historical: events.some(event => event.kind === 'historical-completion'),
      evidenceIds: events.filter(event => !event.source.startsWith('lessonLearning:')).slice(-30).map(event => event.source) };
  });
}

export function programSnapshot(profile: Profile, languageId: string): ProgramSnapshot {
  const facts = programFacts(profile, languageId);
  const goal = profile.languageLearning?.[languageId]?.goal;
  const attempts = profile.attempts.filter(attempt => languageSkills(languageId).some(skill => skill.lessonId === attempt.lessonId)).length;
  const lessonHelp = Object.entries(profile.lessonPractice ?? {}).filter(([id]) => languageSkills(languageId).some(skill => skill.lessonId === id))
    .flatMap(([,lesson]) => Object.values(lesson.versions)).flatMap(version => Object.values(version.exercises))
    .reduce((total, exercise) => total + exercise.help.hintLevel + Number(Boolean(exercise.help.solutionViewedAt)), 0);
  const variantHelp = Object.values(profile.exerciseVariants?.items ?? {}).filter(variant => languageSkills(languageId).some(skill => skill.lessonId === variant.lessonId)).reduce((total, variant) => total + variant.help.hintLevel + Number(Boolean(variant.help.solutionViewedAt)), 0);
  const helpEvents = lessonHelp + variantHelp;
  const startingPoint = profile.languageLearning?.[languageId]?.program?.startingPoint ?? 'evidence';
  return { startingPoint, signature: JSON.stringify({ goal, facts, attempts, helpEvents, startingPoint }), goal: goal ? { ...goal } : undefined, facts, attempts, helpEvents };
}

export function activeProgram(profile: Profile, languageId: string) {
  const state = profile.languageLearning?.[languageId]?.program;
  return state?.revisions.find(revision => revision.id === state.activeId);
}

export function programReviewReason(profile: Profile, languageId: string) {
  const active = activeProgram(profile, languageId);
  if (!active) return '';
  const current = programSnapshot(profile, languageId);
  if (JSON.stringify(current.goal) !== JSON.stringify(active.snapshot.goal)) return 'Цель изменилась. Можно предложить новые будущие шаги, не стирая прошлую работу.';
  if (current.attempts - active.snapshot.attempts >= 3) return 'Появились как минимум три новых результата проверок. Можно пересмотреть нагрузку и следующие навыки.';
  if (current.helpEvents - active.snapshot.helpEvents >= 2) return 'Ты обращался за дополнительной помощью. Можно попросить другое объяснение и больше практики.';
  return '';
}

export function addProgramProposal(profile: Profile, languageId: string, proposal: ProgramProposal, kind: ModelLocation, snapshot: ProgramSnapshot, id: string, at: string): Profile {
  if (!chosenLanguageIds(profile).includes(languageId)) throw new Error('Сначала выбери этот язык в предпочтениях');
  if (programSnapshot(profile, languageId).signature !== snapshot.signature) throw new Error('Результаты или цель изменились во время запроса. Предложение не сохранено; можно запросить актуальное.');
  const language = profile.languageLearning?.[languageId] ?? { version: 1 as const, path: { skillIds: [] } };
  const state = language.program ?? { schemaVersion: 1 as const, revisions: [], decisions: [] };
  if (state.revisions.length >= 50) throw new Error('Сохранено 50 версий программы. Старые версии не удалены.');
  if (!/^[a-z0-9-]{8,80}$/.test(id) || state.revisions.some(revision => revision.id === id) || !['local','cloud'].includes(kind)) throw new Error('Недопустимая версия программы');
  const completed = languageSkills(languageId).flatMap(skill => skill.lessonId && profile.completed[skill.lessonId] ? [skill.lessonId] : []);
  const checked = validateProgramProposal(proposal, languageSkills(languageId), completed, snapshot.facts, state.startingPoint, programPreparedLessonIds(profile, languageId)) as ProgramProposal;
  const revision: ProgramRevision = { id, version: state.revisions.length + 1, languageId, createdAt: at, providerKind: kind, proposal: checked, snapshot: structuredClone(snapshot) };
  return { ...profile, languageLearning: { ...profile.languageLearning, [languageId]: { ...language, program: { ...state, revisions: [...state.revisions, revision] } } } };
}

export function decideProgram(profile: Profile, languageId: string, revisionId: string, accept: boolean, at: string): Profile {
  const language = profile.languageLearning?.[languageId], state = language?.program;
  const revision = state?.revisions.find(item => item.id === revisionId);
  if (!chosenLanguageIds(profile).includes(languageId) || !language || !state || !revision || state.decisions.some(item => item.revisionId === revisionId)) return profile;
  if (accept && programSnapshot(profile, languageId).signature !== revision.snapshot.signature) throw new Error('Это предложение устарело: цель или результаты изменились. Пересмотри программу ещё раз.');
  return { ...profile, languageLearning: { ...profile.languageLearning, [languageId]: { ...language, program: {
    ...state, activeId: accept ? revisionId : state.activeId, decisions: [...state.decisions, { revisionId, action: accept ? 'accepted' as const : 'declined' as const, at }],
  } } } };
}

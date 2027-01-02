import { validateCurriculum, validateLearningRequest, validateMaterial } from '../content/dynamic-contract.mjs';
import { isPracticeCheck, isCodePractice } from '../content/practice-check.mjs';
import { activityAnswer, codeActivity } from '../content/dynamic-activities.mjs';
import type { ActivityProgress, DynamicAction, DynamicLearning, DynamicProgram, FormulaCheck, PythonPractice, MaterialProgress } from '../domain/dynamic';
import type { Profile } from '../domain/types';
import { checkedDecision, guidedWork } from './guided-learning';
import {createPreparedCourse, preparedProgramId} from '../content/prepared/catalog';
import { assertDynamicAttemptCapacity, assertDynamicCapacity, DYNAMIC_ATTEMPT_LIMIT, DYNAMIC_MATERIAL_LIMIT, DYNAMIC_PROGRAM_LIMIT } from '../storage/dynamic-capacity';

export const emptyDynamic = (): DynamicLearning => ({ version: 1, programs: {}, materials: {} });
const emptyProgress = (): MaterialProgress => ({ hintLevel: 0, attempts: [] });
export function topicFacts(progress: MaterialProgress) {
  const activities = Object.values(progress.activities?.entries ?? {}).flatMap(entry => entry.attempts);
  const practice = [...progress.attempts.map(attempt => ({ passed: attempt.check.passed, assisted: attempt.assisted })), ...activities.filter(attempt => attempt.check).map(attempt => ({ passed: attempt.check!.passed, assisted: attempt.assisted }))];
  return { practice, understood: Boolean(progress.quizPassedAt || activities.some(attempt => !attempt.check && attempt.passed)),
    answered: activities.length, completed: Boolean(progress.activities?.completedAt) };
}
export function dynamicMaterial(state: DynamicLearning, program: DynamicProgram, nodeId: string) {
  const id = program.materials[nodeId];
  return id && Object.hasOwn(state.materials, id) ? state.materials[id] : undefined;
}
export function dynamicProgress(program: DynamicProgram, nodeId: string): MaterialProgress {
  return Object.hasOwn(program.progress, nodeId) ? program.progress[nodeId] : emptyProgress();
}
export function dynamicReady(program: DynamicProgram, nodeId: string) {
  const node = program.accepted?.curriculum.nodes.find(item => item.id === nodeId);
  return Boolean(node && node.prerequisites.every(id => Boolean(program.progress[id]?.activities ? program.progress[id]?.activities?.completedAt : program.progress[id]?.quizPassedAt)));
}
export const activityProgress = (program: DynamicProgram, nodeId: string, activityId: string): ActivityProgress => dynamicProgress(program, nodeId).activities?.entries[activityId] ?? { hintLevel: 0, attempts: [] };
// A stale cloud revision must never replace attempts made on this device.
export function mergeDynamicLearning(local?: DynamicLearning, remote?: DynamicLearning): DynamicLearning | undefined {
  if (!local) return remote;
  if (!remote) return local;
  const attempts = <T extends { id: string; at: string }>(a: T[], b: T[]) => {
    const merged = [...new Map([...b, ...a].map(item => [item.id, item])).values()];
    assertDynamicAttemptCapacity(merged.length);
    return merged.sort((left, right) => Date.parse(left.at) - Date.parse(right.at));
  };
  const programs = {...remote.programs,...local.programs};
  for (const [id, other] of Object.entries(remote.programs)) {
    const own: DynamicProgram | undefined = local.programs[id];
    if (!own) continue;
    const progress={...other.progress,...own.progress};
    for (const [nodeId, older] of Object.entries(other.progress)) {
      const newer=own.progress[nodeId];
      if (!newer) continue;
      const entries: Record<string, ActivityProgress> = {...older.activities?.entries,...newer.activities?.entries};
      for (const [activityId, oldEntry] of Object.entries(older.activities?.entries??{})) {
        const ownEntry=newer.activities?.entries[activityId];
        if (ownEntry) entries[activityId]={...oldEntry,...ownEntry,hintLevel:Math.max(oldEntry.hintLevel,ownEntry.hintLevel),solutionViewedAt:ownEntry.solutionViewedAt??oldEntry.solutionViewedAt,attempts:attempts(ownEntry.attempts,oldEntry.attempts)};
      }
      let completedAt = newer.activities?.completedAt ?? older.activities?.completedAt;
      // Neither device needed to see the whole set pass before sync. Recover
      // completion from first successful attempts on the exact shared lesson.
      const materialId = own.materials[nodeId];
      if (!completedAt && newer.activities && older.activities && materialId && materialId === other.materials[nodeId]
        && own.request.locale === other.request.locale) {
        const items = local.materials[materialId]?.content.activitySet?.items;
        if (items?.length && remote.materials[materialId]) {
          const firstPass = items.map(item => (entries[item.id]?.attempts ?? [])
            .reduce((earliest, attempt) => attempt.passed ? Math.min(earliest, Date.parse(attempt.at)) : earliest, Infinity));
          const lastRequiredPass = Math.max(...firstPass);
          if (Number.isFinite(lastRequiredPass)) completedAt = new Date(lastRequiredPass).toISOString();
        }
      }
      progress[nodeId]={...older,...newer,quizPassedAt:newer.quizPassedAt??older.quizPassedAt,solutionViewedAt:newer.solutionViewedAt??older.solutionViewedAt,hintLevel:Math.max(older.hintLevel,newer.hintLevel),attempts:attempts(newer.attempts,older.attempts),activities:older.activities||newer.activities?{version:1,currentId:newer.activities?.currentId??older.activities!.currentId,entries,completedAt}:undefined};
    }
    const here=own.guide, there=other.guide;
    // Guidance decisions are appended. Adopt an actual continuation, not a
    // different branch or merely a newer clock. Reinforcements also extend the syllabus.
    const follows=here && there && !here.finishedAt && own.accepted && other.accepted
      && own.accepted.at===other.accepted.at && Array.isArray(here.decisions) && Array.isArray(there.decisions)
      && there.decisions[here.decisions.length]?.sourceNodeId===here.currentNodeId
      && here.decisions.every((step,i)=>step?.id && step.id===there.decisions[i]?.id);
    programs[id]={...other,...own,...(follows?{accepted:other.accepted,guide:{...there,enabled:here.enabled&&there.enabled}}:{}),
      materials:{...other.materials,...own.materials},progress};
  }
  const merged: DynamicLearning = { version: 1, materials: { ...remote.materials, ...local.materials }, programs };
  assertDynamicCapacity(merged);
  return merged;
}
function validateCheck(code: string, check: FormulaCheck, spec: PythonPractice | {kind:'model-review-v1';language:string}) {
  if (typeof code !== 'string' || code.length > 12000 || !isPracticeCheck(check, spec)) throw new Error('Недопустимый результат проверки.');
}
export function applyDynamic(profile: Profile, action: DynamicAction, at: string, eventId: string): Profile {
  const state = profile.dynamicLearning ?? emptyDynamic();
  if (state.version !== 1) throw new Error('Неизвестная версия динамического обучения. Данные не изменены.');
  let next: DynamicLearning;
  if (action.kind === 'prepared-start') {
    if(state.programs[preparedProgramId]) return profile;
    const prepared=createPreparedCourse(action.courseId,action.locale,at);
    if(Object.keys(state.programs).length>=DYNAMIC_PROGRAM_LIMIT||Object.keys(state.materials).length+Object.keys(prepared.materials).length>DYNAMIC_MATERIAL_LIMIT)throw new Error('Лимит сохранённых программ достигнут');
    next={version:1,programs:{...state.programs,...prepared.programs},materials:{...state.materials,...prepared.materials}};
  } else if (action.kind === 'propose') {
    const program = action.program;
    validateLearningRequest(program.request);
    validateCurriculum(program.proposal);
    if (Object.hasOwn(state.programs, program.id) || !/^[a-zA-Z0-9-]{1,100}$/.test(program.id) || Object.keys(state.programs).length >= DYNAMIC_PROGRAM_LIMIT ||
      !['local', 'cloud'].includes(program.providerKind) || program.accepted || Object.keys(program.materials).length || Object.keys(program.progress).length ||
      (program.parentId && !Object.hasOwn(state.programs, program.parentId))) throw new Error('Предложение не сохранено: проверь версию и лимит программ.');
    const previous = program.parentId ? state.programs[program.parentId] : undefined;
    if (previous && JSON.stringify(previous.request.subject) !== JSON.stringify(program.request.subject)) throw new Error('Новая версия должна оставаться внутри той же темы.');
    const saved = structuredClone(program);
    if (saved.guide) {
      const first = saved.proposal.nodes.find(node => node.prerequisites.length === 0);
      if (!first || saved.guide.version !== 1 || saved.guide.enabled !== true || saved.guide.currentNodeId !== first.id || saved.guide.requested.length || saved.guide.decisions.length || saved.guide.finishedAt) throw new Error('Недопустимый автоматический путь.');
      saved.accepted = { at, curriculum: structuredClone(saved.proposal) };
      saved.personalization = { enabled: true, at };
    }
    next = { ...state, programs: { ...state.programs, [program.id]: saved } };
  } else {
    if (!Object.hasOwn(state.programs, action.programId)) throw new Error('Программа не найдена');
    const current = state.programs[action.programId];
    let program = { ...current };
    if (action.kind === 'guided-enable') {
      if (!current.guide || typeof action.enabled !== 'boolean') throw new Error('Автоматический путь этой версии недоступен.');
      program.guide = { ...current.guide, enabled: action.enabled };
      if (action.enabled) program.personalization = { enabled: true, at };
    } else if (action.kind === 'guided-reserve') {
      const work = guidedWork(current, state);
      if (!current.guide || work?.key !== action.key || current.guide.requested.length >= 60) throw new Error('Этот автоматический запрос уже был начат или недоступен.');
      program.guide = { ...current.guide, requested: [...current.guide.requested, action.key] };
    } else if (action.kind === 'guided-decision') {
      if (!current.guide?.enabled || current.guide.currentNodeId !== action.nodeId || !/^[a-f0-9-]{36}$/.test(action.id) || current.guide.decisions.some(item => item.id === action.id)) throw new Error('Следующий шаг устарел или остановлен.');
      const decision = checkedDecision(current, action.nodeId, action.decision);
      let nextId = decision.nextNodeId ?? action.nodeId;
      if (decision.kind === 'reinforce') {
        const source = current.accepted!.curriculum.nodes.find(node => node.id === action.nodeId)!;
        nextId = 'review-' + action.id;
        const nodes = [...current.accepted!.curriculum.nodes];
        nodes.splice(nodes.findIndex(node => node.id === source.id) + 1, 0, { id: nextId, moduleId: source.moduleId, title: decision.reinforcement!.title, outcome: decision.reinforcement!.outcome, prerequisites: [source.id] });
        program.accepted = { ...current.accepted!, curriculum: validateCurriculum({ ...current.accepted!.curriculum, nodes }) };
      }
      program.guide = { ...current.guide, currentNodeId: nextId, decisions: [...current.guide.decisions, { id: action.id, sourceNodeId: action.nodeId, decision, at }], ...(decision.kind === 'finish' ? { finishedAt: at } : {}) };
    } else if (action.kind === 'personalization') {
      if (typeof action.enabled !== 'boolean') throw new Error('Недопустимое разрешение.');
      program.personalization = { enabled: action.enabled, at };
      if (!action.enabled && current.guide) program.guide = { ...current.guide, enabled: false };
    } else if (action.kind === 'accept') {
      if (current.accepted) throw new Error('Принятая версия неизменяема. Создай новое предложение.');
      program.accepted = { at, curriculum: validateCurriculum(action.curriculum) };
    } else {
      if (!current.accepted?.curriculum.nodes.some(node => node.id === action.nodeId)) throw new Error('Нельзя менять непринятую или чужую тему.');
      if (action.kind === 'material') {
        if (Object.hasOwn(current.materials, action.nodeId)) throw new Error('Материал уже сохранён. Для изменения создай новую версию программы.');
        const material = action.material;
        const content = validateMaterial(material.content, current.request);
        if (!['local', 'cloud'].includes(material.providerKind)) throw new Error('Неизвестный источник материала');
        if ((isCodePractice(content.practice) || content.practice.kind === "model-review-v1" && content.practice.verification) && (!material.validation || material.validation.version !== 1 ||
          material.validation.referencePassed !== true || material.validation.negativeRejected !== true)) throw new Error('Нужен реальный preflight практики.');
        if ((content.practice.kind !== 'model-review-v1' || content.practice.verification) && content.activitySet?.items.some(codeActivity) && material.validation?.activitySetVersion !== 1) throw new Error('Набор кодовых заданий ещё не проверен исполнителем.');
        const duplicate = Object.values(state.materials).find(item => JSON.stringify(item.content) === JSON.stringify(content));
        const id = duplicate?.id ?? material.id;
        if (!duplicate && (Object.keys(state.materials).length >= DYNAMIC_MATERIAL_LIMIT || Object.hasOwn(state.materials, id))) throw new Error('Лимит материалов или повторный ID. Существующие данные сохранены.');
        program.materials = { ...current.materials, [action.nodeId]: id };
        if (content.activitySet) program.progress = { ...current.progress, [action.nodeId]: { ...dynamicProgress(current, action.nodeId), activities: { version: 1, currentId: content.activitySet.items[0].id, entries: {} } } };
        next = { ...state, materials: { ...state.materials, [id]: duplicate ?? structuredClone(material) }, programs: { ...state.programs, [program.id]: program } };
        return persist(profile, next);
      }
      const material = dynamicMaterial(state, current, action.nodeId);
      if (!material) throw new Error('Сначала сохрани материал темы.');
      const progress = { ...dynamicProgress(current, action.nodeId) };
      if ('activityId' in action) {
        const items = material.content.activitySet?.items;
        const activity = items?.find(item => item.id === action.activityId);
        if (!activity || !items || !progress.activities) throw new Error('Задание этой версии не найдено.');
        const entry = structuredClone(activityProgress(current, action.nodeId, action.activityId));
        if (action.kind === 'activity-answer') {
          if (entry.attempts.length >= DYNAMIC_ATTEMPT_LIMIT) throw new Error('Лимит попыток. Прежние результаты сохранены.');
          entry.attempts.push({ id: eventId, at, passed: activityAnswer(activity, action.answers), answers: [...action.answers], assisted: entry.hintLevel > 0 || Boolean(entry.solutionViewedAt) });
        } else if (action.kind === 'activity-attempt') {
          if (!codeActivity(activity) || (material.content.practice.kind !== 'model-review-v1' && !material.validation) || material.content.practice.kind === 'unavailable' || entry.attempts.length >= DYNAMIC_ATTEMPT_LIMIT) throw new Error('Кодовое задание недоступно.');
          if (action.check.assessment === "execution" && action.check.activityId !== activity.id) throw new Error("Проверка относится к другому заданию");
          validateCheck(action.code, action.check, material.content.practice);
          const relatedSolution = items.some(item => codeActivity(item) && progress.activities?.entries[item.id]?.solutionViewedAt);
          entry.attempts.push({ id: eventId, at, passed: action.check.passed, code: action.code, check: structuredClone(action.check), assisted: entry.hintLevel > 0 || Boolean(entry.solutionViewedAt) || relatedSolution });
        } else if (action.kind === 'activity-hint') entry.hintLevel = Math.min(3, entry.hintLevel + 1);
        else if (action.kind === 'activity-solution') entry.solutionViewedAt = at;
        const entries = { ...progress.activities.entries, [activity.id]: entry };
        const completed = items.every(item => entries[item.id]?.attempts.some(attempt => attempt.passed));
        progress.activities = { ...progress.activities, currentId: activity.id, entries, ...(completed ? { completedAt: progress.activities.completedAt ?? at } : {}) };
      } else if (action.kind === 'quiz') {
        if (action.answer === material.content.question.answer) progress.quizPassedAt = at;
      } else if (action.kind === 'hint') progress.hintLevel = Math.min(3, progress.hintLevel + 1);
      else if (action.kind === 'solution') progress.solutionViewedAt = at;
      else if (action.kind === 'attempt') {
        if (material.content.practice.kind !== 'python-formula-v1' || !material.validation || !progress.quizPassedAt) throw new Error('Практика ещё не открыта.');
        const check = action.check;
        if (progress.attempts.length >= DYNAMIC_ATTEMPT_LIMIT) throw new Error('Лимит попыток.');
        validateCheck(action.code, check, material.content.practice);
        progress.attempts = [...progress.attempts, { id: eventId, at, code: action.code, check: structuredClone(check), assisted: progress.hintLevel > 0 || Boolean(progress.solutionViewedAt) }];
      }
      program.progress = { ...current.progress, [action.nodeId]: progress };
    }
    next = { ...state, programs: { ...state.programs, [program.id]: program } };
  }
  return persist(profile, next);
}
function persist(profile: Profile, state: DynamicLearning): Profile {
  assertDynamicCapacity(state);
  return { ...profile, dynamicLearning: state };
}

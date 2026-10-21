import { validateCurriculum, validateLearningRequest, validateMaterial, formulaCases } from '../content/dynamic-contract.mjs';
import type { DynamicAction, DynamicLearning, DynamicProgram, MaterialProgress } from '../domain/dynamic';
import type { Profile } from '../domain/types';

export const emptyDynamic = (): DynamicLearning => ({ version: 1, programs: {}, materials: {} });
const emptyProgress = (): MaterialProgress => ({ hintLevel: 0, attempts: [] });
export function dynamicMaterial(state: DynamicLearning, program: DynamicProgram, nodeId: string) {
  const id = program.materials[nodeId];
  return id && Object.hasOwn(state.materials, id) ? state.materials[id] : undefined;
}
export function dynamicProgress(program: DynamicProgram, nodeId: string): MaterialProgress {
  return Object.hasOwn(program.progress, nodeId) ? program.progress[nodeId] : emptyProgress();
}
export function dynamicReady(program: DynamicProgram, nodeId: string) {
  const node = program.accepted?.curriculum.nodes.find(item => item.id === nodeId);
  return Boolean(node && node.prerequisites.every(id => Boolean(program.progress[id]?.quizPassedAt)));
}
export function applyDynamic(profile: Profile, action: DynamicAction, at: string, eventId: string): Profile {
  const state = profile.dynamicLearning ?? emptyDynamic();
  if (state.version !== 1) throw new Error('Неизвестная версия динамического обучения. Данные не изменены.');
  let next: DynamicLearning;
  if (action.kind === 'propose') {
    const program = action.program;
    validateLearningRequest(program.request);
    validateCurriculum(program.proposal);
    if (Object.hasOwn(state.programs, program.id) || !/^[a-zA-Z0-9-]{1,100}$/.test(program.id) || Object.keys(state.programs).length >= 30 ||
      !['local', 'cloud'].includes(program.providerKind) || program.accepted || Object.keys(program.materials).length || Object.keys(program.progress).length ||
      (program.parentId && !Object.hasOwn(state.programs, program.parentId))) throw new Error('Предложение не сохранено: проверь версию и лимит программ.');
    const previous = program.parentId ? state.programs[program.parentId] : undefined;
    if (previous && JSON.stringify(previous.request.subject) !== JSON.stringify(program.request.subject)) throw new Error('Новая версия должна оставаться внутри той же темы.');
    next = { ...state, programs: { ...state.programs, [program.id]: structuredClone(program) } };
  } else {
    if (!Object.hasOwn(state.programs, action.programId)) throw new Error('Программа не найдена');
    const current = state.programs[action.programId];
    let program = { ...current };
    if (action.kind === 'accept') {
      if (current.accepted) throw new Error('Принятая версия неизменяема. Создай новое предложение.');
      program.accepted = { at, curriculum: validateCurriculum(action.curriculum) };
    } else {
      if (!current.accepted?.curriculum.nodes.some(node => node.id === action.nodeId)) throw new Error('Нельзя менять непринятую или чужую тему.');
      if (action.kind === 'material') {
        if (Object.hasOwn(current.materials, action.nodeId)) throw new Error('Материал уже сохранён. Для изменения создай новую версию программы.');
        const material = action.material;
        const content = validateMaterial(material.content, current.request);
        if (!['local', 'cloud'].includes(material.providerKind)) throw new Error('Неизвестный источник материала');
        if (content.practice.kind === 'python-formula-v1' && (!material.validation || material.validation.version !== 1 ||
          material.validation.referencePassed !== true || material.validation.negativeRejected !== true)) throw new Error('Нужен реальный preflight практики.');
        const duplicate = Object.values(state.materials).find(item => JSON.stringify(item.content) === JSON.stringify(content));
        const id = duplicate?.id ?? material.id;
        if (!duplicate && (Object.keys(state.materials).length >= 100 || Object.hasOwn(state.materials, id))) throw new Error('Лимит материалов или повторный ID. Существующие данные сохранены.');
        program.materials = { ...current.materials, [action.nodeId]: id };
        next = { ...state, materials: { ...state.materials, [id]: duplicate ?? structuredClone(material) }, programs: { ...state.programs, [program.id]: program } };
        return persist(profile, next);
      }
      const material = dynamicMaterial(state, current, action.nodeId);
      if (!material) throw new Error('Сначала сохрани материал темы.');
      const progress = { ...dynamicProgress(current, action.nodeId) };
      if (action.kind === 'quiz') {
        if (action.answer === material.content.question.answer) progress.quizPassedAt = at;
      } else if (action.kind === 'hint') progress.hintLevel = Math.min(3, progress.hintLevel + 1);
      else if (action.kind === 'solution') progress.solutionViewedAt = at;
      else if (action.kind === 'attempt') {
        if (material.content.practice.kind !== 'python-formula-v1' || !material.validation || !progress.quizPassedAt) throw new Error('Практика ещё не открыта.');
        const cases = formulaCases(material.content.practice);
        const check = action.check;
        if (action.code.length > 12000 || progress.attempts.length >= 200 || typeof check.error !== 'string' && check.error !== null ||
          check.rows.length > cases.length || (check.passed && (check.error !== null || check.rows.length !== cases.length)) ||
          check.rows.some((row, index) => JSON.stringify(row.input) !== JSON.stringify(cases[index].input) || row.expected !== cases[index].expected ||
            (row.actual !== null && !Number.isSafeInteger(row.actual)) || row.passed !== (row.actual === row.expected)) ||
          check.passed !== (check.error === null && check.rows.length === cases.length && check.rows.every(row => row.passed))) throw new Error('Недопустимый результат проверки.');
        progress.attempts = [...progress.attempts, { id: eventId, at, code: action.code, check: structuredClone(check), assisted: progress.hintLevel > 0 || Boolean(progress.solutionViewedAt) }];
      }
      program.progress = { ...current.progress, [action.nodeId]: progress };
    }
    next = { ...state, programs: { ...state.programs, [program.id]: program } };
  }
  return persist(profile, next);
}
function persist(profile: Profile, state: DynamicLearning): Profile {
  if (JSON.stringify(state).length > 600000) throw new Error('Локальный лимит материалов достигнут. Ничего не удалено.');
  return { ...profile, dynamicLearning: state };
}

import { fetchTutor } from '../ai/tutor-fetch';
import { dynamicContext } from '../content/dynamic-contract.mjs';
import type { Curriculum, LearningRequest, StudyFacts } from '../domain/dynamic';
import { loadSourceDraft, saveSourceDraft } from '../storage/database';

export interface GenerationInput {
  intent: 'curriculum-plan' | 'curriculum-material' | 'curriculum-next';
  request: LearningRequest;
  curriculum: Curriculum | null;
  nodeId: string | null;
  revisionNote: string;
  planFormat?: 'ten-lessons-v1';
  lessonFormat?: 'activities-v1' | 'activities-v2';
  studyFacts?: StudyFacts;
  guidance?: { completedNodeIds: string[]; reinforcedNodeIds: string[] };
  recentMaterials?: { title: string; examples: string[]; prompts: string[]; explanations?: string[]; outputLines?: string[]; activityKeys?: string[] }[];
}
export type GenerationTarget = { kind: 'plan'; parentId?: string; requestKey?: string; guided?: boolean } | { kind: 'material' | 'guidance'; programId: string; nodeId: string; automatic?: boolean };
export type GenerationPhase = 'waiting-model' | 'generating' | 'validating' | 'saving' | 'done' | 'failed' | 'disconnected' | 'cancelling' | 'cancelled';
export interface GenerationJob {
  id: string;
  serverId: string;
  session: string;
  input: GenerationInput;
  target: GenerationTarget;
  phase: GenerationPhase;
  createdAt: number;
  error?: string;
}
export interface GenerationRegistry { version: 1; owner: string; jobs: GenerationJob[] }
const registryUpdates = typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined'
  ? new BroadcastChannel('codepath-generation-registry-v1') : null;
const registryListeners = new Set<() => void>();
const notifyRegistryListeners = () => registryListeners.forEach(listener => listener());
if (registryUpdates) registryUpdates.onmessage = event => { if (event.data === 'changed') notifyRegistryListeners(); };
export function subscribeGenerationRegistry(listener: () => void) {
  registryListeners.add(listener);
  return () => { registryListeners.delete(listener); };
}
const identifier = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const programIdentifier = /^[a-zA-Z0-9-]{1,100}$/;
export const generationPending = (job: GenerationJob) => ['waiting-model', 'generating', 'validating', 'saving', 'disconnected', 'cancelling'].includes(job.phase);
export const generationTargetKey = (target: GenerationTarget) => target.kind === 'plan' ? 'plan:' + (target.parentId ?? target.requestKey ?? 'new') : target.kind + ':' + target.programId + ':' + target.nodeId;
export function generationTargetsMatch(job: GenerationJob, target: GenerationTarget) {
  if (job.target.kind === 'plan' && target.kind === 'plan' && !job.target.parentId && !target.parentId) {
    if (!target.requestKey) return generationTargetKey(job.target) === generationTargetKey(target);
    const jobKey = job.target.requestKey ?? job.input.request.subject.kind + ':' + job.input.request.subject.key;
    const canonical = (key:string) => key.replace(/^language:language:/,'language:').replace(/^language:custom-([0-9a-f-]{36})$/i,'language:custom:$1');
    return canonical(jobKey) === canonical(target.requestKey);
  }
  return generationTargetKey(job.target) === generationTargetKey(target);
}
export function generationEnvelope(input: GenerationInput) {
  return { intent: input.intent, consent: true, question: input.request.locale === 'en' ? 'Create personalized learning material for the approved request.' : 'Создай персональный учебный материал по подтверждённому запросу.', languageId: 'dynamic', completedLessonIds: [], learningRequest: input.request, curriculum: input.curriculum, nodeId: input.nodeId, revisionNote: input.revisionNote, ...(input.planFormat ? {planFormat:input.planFormat} : {}), ...(input.lessonFormat ? { lessonFormat: input.lessonFormat } : {}), ...(input.studyFacts ? { studyFacts: input.studyFacts } : {}), ...(input.guidance ? { guidance: input.guidance } : {}), ...(input.recentMaterials ? { recentMaterials: input.recentMaterials } : {}) };
}
export async function readGenerationRegistry(): Promise<GenerationRegistry> {
  const stored = await loadSourceDraft('generation', 'jobs-v1');
  if (!stored) return { version: 1, owner: crypto.randomUUID(), jobs: [] };
  if (stored.version !== 1 || stored.languageId !== 'generation' || stored.source.length > 180000) throw new Error('Формат задач не поддерживается. Ничего не перезаписано.');
  const value = JSON.parse(stored.source) as GenerationRegistry;
  if (value.version !== 1 || !identifier.test(value.owner) || !Array.isArray(value.jobs) || value.jobs.length > 8) throw new Error('Повреждена запись задач. Старые материалы не изменены.');
  for (const job of value.jobs) {
    if (!identifier.test(job.id) || !identifier.test(job.serverId) || typeof job.session !== 'string' || job.session.length > 200 ||
      !Number.isFinite(job.createdAt) || !['waiting-model', 'generating', 'validating', 'saving', 'done', 'failed', 'disconnected', 'cancelling', 'cancelled'].includes(job.phase) ||
      !job.target || !['plan', 'material', 'guidance'].includes(job.target.kind) ||
      (job.target.kind === 'plan' ? job.target.guided !== undefined && typeof job.target.guided !== 'boolean' || job.target.requestKey !== undefined && (typeof job.target.requestKey !== 'string' || !/^[a-zA-Z0-9:%._-]{1,160}$/.test(job.target.requestKey)) : job.target.automatic !== undefined && typeof job.target.automatic !== 'boolean')) throw new Error('Неизвестная задача. Запись оставлена без изменений.');
    if (job.target.kind === 'plan' ? job.target.parentId !== undefined && !programIdentifier.test(job.target.parentId) : !programIdentifier.test(job.target.programId) || !/^[a-z][a-z0-9-]{0,59}$/.test(job.target.nodeId)) throw new Error('Недопустимая цель задачи.');
    dynamicContext(generationEnvelope(job.input));
    if (job.target.kind === 'plan' ? job.input.intent !== 'curriculum-plan' : job.input.intent !== (job.target.kind === 'guidance' ? 'curriculum-next' : 'curriculum-material') || job.input.nodeId !== job.target.nodeId) throw new Error('Цель задачи не соответствует запросу. Данные не изменены.');
  }
  return value;
}
export async function writeGenerationRegistry(value: GenerationRegistry) {
  const source = JSON.stringify(value);
  if (source.length > 180000) throw new Error('Лимит локального списка задач. Прежние данные сохранены.');
  await saveSourceDraft('generation', 'jobs-v1', source);
  notifyRegistryListeners();
  try { registryUpdates?.postMessage('changed'); } catch {}
}
export async function generationRequest(method: 'POST' | 'GET' | 'DELETE', job: GenerationJob, owner: string, signal?: AbortSignal) {
  if(job.session==='browser-local')throw new Error('Локальная модель пока поддерживает только вопросы наставнику');
  const response = await fetchTutor('/api/tutor/jobs/' + job.serverId, { method, cache: 'no-store', signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10000)]) : AbortSignal.timeout(10000),
    headers: { 'Content-Type': 'application/json', 'X-CodePath-Session': job.session, 'X-CodePath-Job-Owner': owner },
    ...(method === 'POST' ? { body: JSON.stringify(generationEnvelope(job.input)) } : {}),
  });
  const body = await response.json();
  if (!response.ok) throw Object.assign(new Error(typeof body.error === 'string' ? body.error : 'Сервер задач недоступен. Повторный AI-запрос не запущен.'), { status: response.status });
  if (!identifier.test(body.id) || !['waiting-model', 'generating', 'validating', 'generated', 'failed', 'cancelled'].includes(body.state)) throw new Error('Неизвестный ответ сервера задач.');
  return body;
}
export async function withGenerationLock<Value>(name: string, action: () => Promise<Value>) {
  if (!navigator.locks) throw new Error('Браузер не поддерживает защиту фоновых задач от дублирования. Открой приложение в актуальном Chrome.');
  return navigator.locks.request('codepath-generation-' + name, action);
}

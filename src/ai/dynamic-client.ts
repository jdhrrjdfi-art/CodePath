import { fetchTutor } from '../ai/tutor-fetch';
import { validateCurriculum, validateMaterial } from '../content/dynamic-contract.mjs';
import type { Curriculum, DynamicMaterial, LearningRequest } from '../domain/dynamic';
import type { ModelLocation } from './contracts';

export async function generateLearning(options: { intent: 'curriculum-plan' | 'curriculum-material'; request: LearningRequest; curriculum: Curriculum | null; nodeId: string | null; revisionNote: string; session: string; signal: AbortSignal }) {
  if(options.session==='browser-local')throw new Error('Локальная модель пока поддерживает только вопросы наставнику');
  const response = await fetchTutor('/api/tutor', {
    method: 'POST', signal: options.signal, headers: { 'Content-Type': 'application/json', 'X-CodePath-Session': options.session },
    body: JSON.stringify({ intent: options.intent, consent: true, question: 'Создай персональный учебный материал по подтверждённому запросу.', languageId: 'dynamic', completedLessonIds: [],
      learningRequest: options.request, curriculum: options.curriculum, nodeId: options.nodeId, revisionNote: options.revisionNote }),
  });
  const body = await response.json();
  if (!response.ok) throw new Error(typeof body.error === 'string' ? body.error : 'ИИ не ответил. Существующие материалы сохранены.');
  if (body.source !== 'external-model' || !['local', 'cloud'].includes(body.providerKind)) throw new Error('Источник материала не подтверждён сервером.');
  const content = options.intent === 'curriculum-plan' ? validateCurriculum(body.content) : validateMaterial(body.content, options.request);
  return { content: content as Curriculum | DynamicMaterial, providerKind: body.providerKind as ModelLocation };
}

import { fetchTutor } from '../ai/tutor-fetch';
import { currentInterfaceLanguage } from '../i18n/locale';
import type { ModelLocation } from './contracts';
import type { ScreenFacts, ScreenSpec } from '../domain/ui-screen';
import { restorePrivateSources, screenModelContext, validateScreenRequest, validateScreenResponse } from '../content/ui-screen-contract.mjs';

export interface ScreenRequest { mode: 'create' | 'edit' | 'adapt' | 'miniapp'; prompt: string; previous: ScreenSpec | null; includeCode: boolean; facts: ScreenFacts | null }
export async function generateScreen(input: ScreenRequest, session: string, signal: AbortSignal): Promise<{ spec: ScreenSpec; providerKind: ModelLocation }> {
  if(session==='browser-local')throw new Error('Локальная модель пока поддерживает только вопросы наставнику');
  const screenRequest = validateScreenRequest({ ...input, previous: input.previous ? screenModelContext(input.previous, input.includeCode) : null });
  const response = await fetchTutor('/api/tutor', { method: 'POST', signal, headers: { 'Content-Type': 'application/json', 'X-CodePath-Session': session }, body: JSON.stringify({ consent: true, intent: 'ui-screen', languageId: 'dynamic', completedLessonIds: [], facts: [], question: input.prompt, interfaceLanguage: currentInterfaceLanguage(), screenRequest }) });
  const body = await response.json();
  if (!response.ok) throw new Error(typeof body.error === 'string' ? body.error : 'Не удалось создать экран');
  if (body.source !== 'external-model' || !['local','cloud'].includes(body.providerKind)) throw new Error('Источник экрана не подтверждён сервером');
  validateScreenResponse(body.spec, screenRequest);
  return { spec: restorePrivateSources(body.spec, input.previous, input.includeCode) as ScreenSpec, providerKind: body.providerKind };
}

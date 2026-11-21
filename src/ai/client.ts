import { currentInterfaceLanguage } from '../i18n/locale';
import { validateProgramProposal } from '../content/program-contract.mjs';
import type { ProgramFact, ProgramProposal } from '../domain/program';
import type { Skill } from '../domain/skills';
import type { ModelLocation } from './contracts';
import { validateVariantSpec } from '../content/exercise-templates.mjs';
import type { VariantSpec } from '../domain/variants';
import type { TutorProvider, TutorResponse, TutorStatus } from './contracts';
export const tutorApi: TutorProvider & { generateProgram(request: Record<string, unknown>, languageSkills: Skill[], session: string, signal: AbortSignal): Promise<{ proposal: ProgramProposal; providerKind: ModelLocation }>; generateVariant(request: Record<string, unknown>, session: string, signal: AbortSignal): Promise<{ spec: VariantSpec; providerKind: ModelLocation }> } = {
  async status(signal) {
    const response = await fetch('/api/tutor/status', { signal, cache: 'no-store' });
    if (!response.ok) throw new Error('Наставник недоступен');
    const body = await response.json();
    if (typeof body.available !== 'boolean' || (body.available && (!['local','cloud'].includes(body.providerKind) || typeof body.session !== 'string' || !/^[a-zA-Z0-9-]{1,200}$/.test(body.session))) || (body.session !== null && typeof body.session !== 'string') || (body.providerKind != null && !['local','cloud'].includes(body.providerKind))) throw new Error('Не удалось прочитать статус наставника');
    return body as TutorStatus;
  },
  async generateProgram(request, languageSkills, session, signal) {
    const response = await fetch('/api/tutor', { method: 'POST', signal, headers: { 'Content-Type': 'application/json', 'X-CodePath-Session': session }, body: JSON.stringify({ ...request, interfaceLanguage: currentInterfaceLanguage(), intent: 'program-plan' }) });
    const body = await response.json();
    if (!response.ok) throw new Error(typeof body.error === 'string' ? body.error : 'Не удалось получить программу');
    if (body.source !== 'external-model' || !['local','cloud'].includes(body.providerKind)) throw new Error('Источник программы не подтверждён сервером');
    return { providerKind: body.providerKind, proposal: validateProgramProposal(body.proposal, languageSkills, request.completedLessonIds as string[], request.programFacts as ProgramFact[], request.startingPoint as string, request.preparedLessonIds as string[] | undefined) as ProgramProposal };
  },
  async generateVariant(request, session, signal) {
    const response = await fetch('/api/tutor', { method: 'POST', signal, headers: { 'Content-Type': 'application/json', 'X-CodePath-Session': session }, body: JSON.stringify({ ...request, interfaceLanguage: currentInterfaceLanguage(), intent: 'exercise-variant' }) });
    const body = await response.json();
    if (!response.ok) throw new Error(typeof body.error === 'string' ? body.error : 'Не удалось получить вариант');
    if (body.source !== 'external-model' || !['local','cloud'].includes(body.providerKind)) throw new Error('Неизвестный источник варианта');
    const spec = validateVariantSpec(body.spec, request.skillId) as VariantSpec;
    if (request.templateId && spec.templateId !== request.templateId) throw new Error('Модель предложила другую форму задания');
    return { spec, providerKind: body.providerKind };
  },
  async ask(request, session, signal) {
    const response = await fetch('/api/tutor', { method: 'POST', signal,
      headers: { 'Content-Type': 'application/json', 'X-CodePath-Session': session },
      body: JSON.stringify({ ...request, interfaceLanguage: currentInterfaceLanguage() }),
    });
    const body = await response.json();
    if (!response.ok) throw new Error(typeof body.error === 'string' ? body.error : 'Наставник сейчас недоступен');
    if (body.source !== 'external-model' || typeof body.text !== 'string' || body.text.length > 8000 || !Array.isArray(body.recommendations)) throw new Error('Не удалось прочитать ответ наставника');
    return body as TutorResponse;
  },
};

export async function watchTutorStatus(onStatus: (status: TutorStatus) => void, signal: AbortSignal, load = tutorApi.status, wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))) {
  while (!signal.aborted) {
    const status = await load(signal);
    if (signal.aborted) return;
    onStatus(status);
    if (signal.aborted || status.state !== 'model-loading') return;
    await wait(1000);
  }
}

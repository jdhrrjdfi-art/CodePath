import { androidTutor } from '../accounts/android-request';
import { fetchTutor } from '../ai/tutor-fetch';
import {isCodePathPages} from '../platform/environment';
import { currentInterfaceLanguage } from '../i18n/locale';
import { validateProgramProposal } from '../content/program-contract.mjs';
import type { ProgramFact, ProgramProposal } from '../domain/program';
import type { Skill } from '../domain/skills';
import type { ModelLocation } from './contracts';
import { validateVariantSpec } from '../content/exercise-templates.mjs';
import type { VariantSpec } from '../domain/variants';
import type { TutorProvider, TutorResponse, TutorStatus } from './contracts';
import {loadProfile} from '../storage/database';
import {askBrowserModel,loadBrowserModel,localModelStatus,browserModels} from './browser-model';
// A restarted local backend rejects the old session before running a prompt.
export class TutorSessionRejected extends Error {}

export const tutorApi: TutorProvider & { generateProgram(request: Record<string, unknown>, languageSkills: Skill[], session: string, signal: AbortSignal): Promise<{ proposal: ProgramProposal; providerKind: ModelLocation }>; generateVariant(request: Record<string, unknown>, session: string, signal: AbortSignal): Promise<{ spec: VariantSpec; providerKind: ModelLocation }> } = {
  async status(signal) {
    let expected:{provider:string;model:string}|undefined;
    let statusUrl='/api/tutor/status';
    if(typeof window!=='undefined' && (isCodePathPages() || androidTutor())){
      const profile=await loadProfile();const model=profile?.aiSetup?.browserModel;
      if(androidTutor() && (!profile?.aiConsent?.enabled || profile.aiSetup?.mode!=='api')){
        return {available:false, configured:false, session:null, state:'not-configured'};
      }
      if(profile?.aiSetup?.mode==='local'&&model&&browserModels.some(item=>item.id===model)){
        let state=localModelStatus(model);
        if(!state.ready&&!state.loading&&!state.error){void loadBrowserModel(model).catch(()=>{});state=localModelStatus(model);}
        return state.ready?{available:true,configured:true,providerKind:'local',engine:'embedded',state:'configured',session:'browser-local',model}:{available:false,configured:true,providerKind:'local',engine:'embedded',state:state.error?'engine-failed':'model-loading',session:null,model};
      }
      if(profile?.aiSetup?.mode==='local')return {available:false,configured:false,providerKind:'local',engine:'embedded',state:'model-missing',session:null};
      if(profile?.aiSetup?.mode==='api'&&profile.aiSetup.api?.model)expected=profile.aiSetup.api;
      if(expected?.provider==='cloudflare'){
        // Older profiles stored a fixed service model in the cloudflare slot.
        expected={provider:'cloudflare',model:'auto'};
        statusUrl+='?model=auto';
      }
    }
    const response = await fetchTutor(statusUrl, { signal, cache: 'no-store' });
    if (!response.ok) throw new Error('Наставник недоступен');
    const body = await response.json();
    if (typeof body.available !== 'boolean' || (body.available && (!['local','cloud'].includes(body.providerKind) || typeof body.session !== 'string' || !/^[a-zA-Z0-9_.-]{1,200}$/.test(body.session))) || (body.session !== null && typeof body.session !== 'string') || (body.providerKind != null && !['local','cloud'].includes(body.providerKind))) throw new Error('Не удалось прочитать статус наставника');
    if(expected && body.available && (body.engine!==expected.provider||body.model!==expected.model)){
      return {available:false,configured:false,session:null,state:'invalid-configuration'};
    }
    return body as TutorStatus;
  },
  async generateProgram(request, languageSkills, session, signal) {
    if(session==='browser-local')throw new Error('Локальная модель пока поддерживает только вопросы наставнику');
    const response = await fetchTutor('/api/tutor', { method: 'POST', signal, headers: { 'Content-Type': 'application/json', 'X-CodePath-Request-Id': crypto.randomUUID(), 'X-CodePath-Session': session }, body: JSON.stringify({ ...request, interfaceLanguage: currentInterfaceLanguage(), intent: 'program-plan' }) });
    const body = await response.json();
    if (!response.ok) throw new Error(typeof body.error === 'string' ? body.error : 'Не удалось получить программу');
    if (body.source !== 'external-model' || !['local','cloud'].includes(body.providerKind)) throw new Error('Источник программы не подтверждён сервером');
    return { providerKind: body.providerKind, proposal: validateProgramProposal(body.proposal, languageSkills, request.completedLessonIds as string[], request.programFacts as ProgramFact[], request.startingPoint as string, request.preparedLessonIds as string[] | undefined) as ProgramProposal };
  },
  async generateVariant(request, session, signal) {
    if(session==='browser-local')throw new Error('Локальная модель пока поддерживает только вопросы наставнику');
    const response = await fetchTutor('/api/tutor', { method: 'POST', signal, headers: { 'Content-Type': 'application/json', 'X-CodePath-Request-Id': crypto.randomUUID(), 'X-CodePath-Session': session }, body: JSON.stringify({ ...request, interfaceLanguage: currentInterfaceLanguage(), intent: 'exercise-variant' }) });
    const body = await response.json();
    if (!response.ok) throw new Error(typeof body.error === 'string' ? body.error : 'Не удалось получить вариант');
    if (body.source !== 'external-model' || !['local','cloud'].includes(body.providerKind)) throw new Error('Неизвестный источник варианта');
    const spec = validateVariantSpec(body.spec, request.skillId) as VariantSpec;
    if (request.templateId && spec.templateId !== request.templateId) throw new Error('Модель предложила другую форму задания');
    return { spec, providerKind: body.providerKind };
  },
  async ask(request, session, signal) {
    if(session==='browser-local')return askBrowserModel(request,signal);
    const response = await fetchTutor('/api/tutor', { method: 'POST', signal,
      headers: { 'Content-Type': 'application/json', 'X-CodePath-Request-Id': crypto.randomUUID(), 'X-CodePath-Session': session },
      body: JSON.stringify({ ...request, interfaceLanguage: currentInterfaceLanguage() }),
    });
    const body = await response.json();
    if (!response.ok) {
      const message = typeof body.error === 'string' ? body.error : 'Наставник сейчас недоступен';
      if ((response.status === 403 || response.status === 409) && body.code === 'TUTOR_SESSION_CHANGED') throw new TutorSessionRejected(message);
      throw new Error(message);
    }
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

import { adviceRequest, adviceResponse } from '../src/content/home-advice.mjs';
import { validateReviewRequest, validateModelReview } from '../src/content/model-review.mjs';
import { settleZigPrintReview } from './zig-print-lesson.mjs';
import { settleBooleanReview } from './boolean-review.mjs';
import { executionRoutes, debuggerRoutes } from './execution-http.mjs';
import { executionLanguages } from '../src/content/execution-contract.mjs';
import { normalizedLanguage } from '../src/content/execution-contract.mjs';
import { GenerationJobs, jobIdentifier } from './generation-jobs.mjs';
import { validateScreenRequest, validateScreenResponse } from '../src/content/ui-screen-contract.mjs';
import { validateGuidance, validateNovelMaterial } from '../src/content/dynamic-guidance.mjs';
import { correctedCurriculum, correctedMaterial } from './generated-material.mjs';
import { dynamicContext, validateCurriculum, validateDynamicStudy, validateModelMaterial } from '../src/content/dynamic-contract.mjs';
import { hasContradictoryNumericComparison } from './numeric-claims.mjs';
import { validateProgramProposal, validatedProgramFacts, validatedPreparedLessonIds } from '../src/content/program-contract.mjs';
import { programTemplateIds } from '../src/content/program-tasks.mjs';
import { validateVariantSpec, templateIds, templateSkill } from '../src/content/exercise-templates.mjs';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import skills from '../src/content/skills.json' with { type: 'json' };
import { availableRecommendations, validateGraph } from '../src/learning/skill-graph.mjs';
validateGraph(skills);

const intents = new Set(['home-advice','help','recommend','map-goal','report','exercise-variant','program-plan','curriculum-plan','curriculum-material','curriculum-next','ui-screen','activity-review']);
const boundedText = (value, limit) => typeof value === 'string' && value.length <= limit;
export const tutorRequestTimeoutMs = engine => engine === 'embedded' ? 120000 : ['openrouter', 'cloudflare'].includes(engine) ? 60000 : 20000;
export function createTutorServer({ provider = null, setupManager = null, accounts = null, accountSessions = accounts, runtimeCatalog = null, execution = null, additionalOrigins = [], origin = 'http://127.0.0.1:5173', timeoutMs, generationTimeoutMs = ['openrouter', 'cloudflare'].includes(provider?.engine) ? 180000 : provider?.engine === 'embedded' ? 120000 : 60000, hourlyLimit = Infinity, dailyLimit = Infinity, jobOptions = {}, configurationState = 'not-configured', providerKind = provider?.kind ?? null, providerEngine = provider?.engine ?? null, tuneServer = true, initialSession = null } = {}) {
  const allowedOrigin = value => [origin,...additionalOrigins].includes(value);
  if (initialSession !== null && !jobIdentifier.test(initialSession)) throw new TypeError('Invalid tutor session');
  let session = initialSession ?? randomUUID();
  const setupSession = randomUUID();
  const executions = executionRoutes({ queue: execution, catalog: () => execution ? execution.catalog() : executionLanguages.map(item => ({...item, available:false})), session: () => setupSession, allowedOrigin, accounts:accountSessions });
  const debuggers = debuggerRoutes({worker:execution,session:()=>setupSession,allowedOrigin,accounts:accountSessions});
  const currentKind = () => setupManager ? provider.kind : providerKind;
  let busy = false;
  let backgroundWork = null;
  let hour = Date.now();
  let day = Date.now();
  let hourRequests = 0;
  let dayRequests = 0;
  const acquire = ({background=false}={}) => {
    if(!background&&backgroundWork){const work=backgroundWork;backgroundWork=null;work.controller.abort();work.release();}
    if (Date.now() - hour > 3600000) { hour = Date.now(); hourRequests = 0; }
    if (Date.now() - day > 86400000) { day = Date.now(); dayRequests = 0; }
    if (busy || hourRequests >= hourlyLimit || dayRequests >= dailyLimit) throw Object.assign(new Error('Лимит запросов. Дождись текущей задачи или попробуй позже.'), { status: 429 });
    const lease=Symbol();busy=lease; hourRequests++; dayRequests++;
    return () => { if(busy===lease)busy = false; };
  };
  const jobs = new GenerationJobs({ ...jobOptions, provider, acquire, providerKind, execution, timeoutMs: generationTimeoutMs });
  const server = createServer(async (request, response) => {
    const send = (status, body) => {
      if (response.destroyed) return;
      response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      response.end(JSON.stringify(body));
    };
    if (request.url?.startsWith('/api/accounts/')) {
      if (accounts) { await accounts.handle(request,response); return; }
      return request.method === 'GET' && request.url === '/api/accounts/config' ? send(200,{configured:false}) : send(503,{error:'Аккаунты пока не настроены'});
    }
    if (request.headers.origin && !allowedOrigin(request.headers.origin)) return send(403, { error: 'Origin запрещён' });
    if (await executions(request, send)) return;
    if (await debuggers(request, send)) return;
    if (setupManager && request.url?.startsWith('/api/tutor/setup')) {
      if (!/^127\.0\.0\.1(?::\d+)?$|^localhost(?::\d+)?$/.test(request.headers.host ?? '') || request.headers['sec-fetch-site'] === 'cross-site') return send(403, { error: 'Local access only' });
      if (request.method === 'GET' && request.url === '/api/tutor/setup') {
        try { return send(200, { ...(await setupManager.catalog()), session: setupSession }); }
        catch { return send(503, { error: 'Не удалось проверить модели' }); }
      }
      if (request.method !== 'POST' || !allowedOrigin(request.headers.origin) || request.headers['x-codepath-session'] !== setupSession || request.headers['content-type'] !== 'application/json') return send(403, { error: 'Нет разрешения на настройку' });
      const chunks = []; let bytes = 0;
      try {
        for await (const chunk of request) { bytes += chunk.length; if (bytes > 8000) { request.resume(); return send(413, { error: 'Слишком большой запрос' }); } chunks.push(chunk); }
        const input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error();
        if (request.url === '/api/tutor/setup/download') return send(200, setupManager.startDownload(input.modelId));
        if (request.url === '/api/tutor/setup/pause') return send(200, await setupManager.pauseDownload());
        if (request.url === '/api/tutor/setup/remove') return send(200, await setupManager.removeModel(input.modelId));
        if (request.url === '/api/tutor/setup/select') {
          if (busy) return send(409, { error: 'Дождись завершения текущего запроса' });
          // The browser preview can switch providers without replacing a desktop preference.
          const ephemeral = input.preview === true && ['local', 'api'].includes(input.mode);
          const selected = await setupManager.select(input, !ephemeral);
          session = randomUUID();
          return send(200, selected);
        }
        return send(404, { error: 'Не найдено' });
      } catch(error) { return error?.code==='PROVIDER_QUOTA'?send(429,{code:'PROVIDER_QUOTA',error:'Квота провайдера сейчас недоступна, прежняя настройка сохранена'}):send(400, { error: 'Не удалось применить настройку - проверь поля, наличие модели и текущую загрузку' }); }
    }
    if (request.method === 'GET' && request.url?.split('?', 1)[0] === '/api/tutor/status') {
      let status = { available: Boolean(provider), state: provider ? 'configured' : configurationState };
      if (provider?.status) {
        try { status = await provider.status(); } catch { status = { available: false, state: 'server-unavailable' }; }
      }
      return send(200, { ...status, ...(setupManager && { setupMode: setupManager.mode, modelId: setupManager.modelId }), busy: Boolean(busy), configured: setupManager ? Boolean(setupManager.current) : Boolean(provider), providerKind: currentKind(), engine: setupManager ? provider.engine : providerEngine ?? (providerKind === 'local' ? 'lmstudio' : providerKind === 'cloud' ? 'openai' : null), session: status.available ? session : null });
    }
    const jobPath = request.url?.startsWith('/api/tutor/jobs/') ? request.url.slice('/api/tutor/jobs/'.length) : null;
    const jobId = jobPath && jobIdentifier.test(jobPath) ? jobPath : null;
    const owner = request.headers['x-codepath-job-owner'];
    if (jobId) {
      if (request.headers['x-codepath-session'] !== session || typeof owner !== 'string' || !jobIdentifier.test(owner)) return send(403, { error: 'Нет доступа к задаче. Возможно, сервер перезапущен. Новый запрос не запущен автоматически.' });
      if (request.method === 'GET' || request.method === 'DELETE') {
        try { return send(200, request.method === 'GET' ? jobs.get(jobId, owner) : jobs.cancel(jobId, owner)); }
        catch (error) { return send(error.status ?? 500, { error: error.message }); }
      }
    }
    if (request.method !== 'POST' || request.url !== '/api/tutor' && !jobId) return send(404, { error: 'Не найдено' });
    if (!allowedOrigin(request.headers.origin) || request.headers['content-type'] !== 'application/json') return send(403, { error: 'Нет разрешения на запрос' });
    if (request.headers['x-codepath-session'] !== session) return send(403, { error: 'Нет разрешения на запрос', code: 'TUTOR_SESSION_CHANGED' });
    if (!provider) return send(503, { error: 'ИИ-наставник пока не подключён' });
    const requestSession = session;
    let size = 0;
    const chunks = [];
    try {
      for await (const chunk of request) {
        size += chunk.length;
        if (size > 24000) { send(413, { error: 'Слишком большой запрос' }); request.resume(); return; }
        chunks.push(chunk);
      }
      const input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if (requestSession !== session) return send(409, { error: 'Подключение ИИ изменилось - обнови статус перед отправкой', code: 'TUTOR_SESSION_CHANGED' });
      if (input.interfaceLanguage !== undefined && !['ru', 'en'].includes(input.interfaceLanguage)) return send(400, { error: 'Invalid interface language' });
      if (input.consent !== true || !intents.has(input.intent) || !boundedText(input.question, 1000) || !input.question.trim() ||
        !boundedText(input.languageId, 50) || !Array.isArray(input.completedLessonIds) || input.completedLessonIds.length > 30) return send(400, { error: 'Проверь согласие и поля запроса' });
      let dynamic = null;
      let screen = null;
      let review = null;
      let homeAdvice=null;
      if(input.intent==='home-advice'){try{if(input.languageId!=='dynamic'||input.completedLessonIds.length||input.exercise!==undefined)throw Error();homeAdvice=adviceRequest(input.adviceRequest);}catch{return send(400,{error:'Invalid recommendations request'});}}
      if (input.intent === 'activity-review') {
        try { if(input.languageId !== 'dynamic' || input.completedLessonIds.length || input.exercise !== undefined) throw new Error(); review = validateReviewRequest(input.review); }
        catch { return send(400,{error:'Недопустимый запрос разбора решения'}); }
      }
      if (input.intent === 'ui-screen') {
        try {
          if (input.languageId !== 'dynamic' || input.completedLessonIds.length || input.exercise !== undefined) throw new Error('Invalid screen context');
          screen = validateScreenRequest(input.screenRequest);
        } catch { return send(400, { error: 'Недопустимый запрос учебного экрана. Прежняя работа сохранена.' }); }
      }
      if (input.intent.startsWith('curriculum-')) {
        try { dynamic = dynamicContext(input); } catch { return send(400, { error: 'Недопустимая тема, программа или согласие. Данные не изменены.' }); }
        if (dynamic.intent === 'curriculum-material' && dynamic.lessonFormat === 'activities-v2' && (runtimeCatalog || execution) && dynamic.learningRequest.subject.kind === 'language') {
          try { const language = normalizedLanguage(dynamic.learningRequest.subject.title); const available = await (runtimeCatalog??execution).catalog(); if (available.some(item => item.id === language.id && item.available)) dynamic.runtimeLanguage = language.id; } catch { /* Course generation remains available when the separate runtime service is down. */ }
        }
      }
      const language = skills.filter(skill => skill.languageId === input.languageId);
      let dynamicStudy;
      if (input.dynamicStudy !== undefined) {
        try {
          if (input.languageId !== 'dynamic' || input.intent !== 'help') throw new Error('Invalid study help');
          dynamicStudy = validateDynamicStudy(input.dynamicStudy);
        } catch { return send(400, { error: 'Недопустимый контекст помощи по теме.' }); }
      }
      const forecast = input.intent === 'report' && input.forecast === true && /^[a-z0-9][a-z0-9+#.-]{0,49}$/.test(input.languageId);
      if (!homeAdvice && !review && !dynamic && !screen && !dynamicStudy && !language.length && !forecast) return send(400, { error: 'Для этого языка пока нет зарегистрированных навыков' });
      const completedLessonIds = [...new Set(input.completedLessonIds)].filter(id => language.some(skill => skill.lessonId === id));
      if (completedLessonIds.length !== input.completedLessonIds.length) return send(400, { error: 'Чужие или неизвестные результаты' });
      let preparedLessonIds;
      try { preparedLessonIds = validatedPreparedLessonIds(input.preparedLessonIds, language); }
      catch { return send(400, { error: 'Недопустимые ссылки на подготовку' }); }
      const eligible = availableRecommendations(skills, input.languageId, [...completedLessonIds, ...preparedLessonIds]);
      const facts = input.facts ?? [];
      if (!Array.isArray(facts) || facts.length > 30 || facts.some(fact => !language.some(skill => skill.id === fact.skillId) ||
        fact.independent > fact.passed || fact.assisted > fact.passed || !['passed','independent','assisted','difficulties'].every(key => Number.isInteger(fact[key]) && fact[key] >= 0 && fact[key] <= 1000) ||
        !Array.isArray(fact.evidenceIds) || fact.evidenceIds.length > 30 || fact.evidenceIds.some(id => !/^attempt:\d+$|^completed:[a-z0-9-]+$/.test(id)))) return send(400, { error: 'Недопустимая сводка результатов' });
      const goal = input.goal;
      if (goal !== undefined && (!boundedText(goal, 600))) return send(400, { error: 'Слишком длинная цель' });
      const exercise = input.exercise;
      if (exercise !== undefined && (!(dynamicStudy ? exercise.lessonId === dynamicStudy.nodeId : language.some(skill => skill.lessonId === exercise.lessonId)) || !boundedText(exercise.exerciseId,80) ||
        !boundedText(exercise.code,6000) || !boundedText(exercise.stdout,2000) || !boundedText(exercise.error,2000) ||
        !boundedText(exercise.task,2000) || (exercise.helpLevel !== undefined && (!Number.isInteger(exercise.helpLevel) || exercise.helpLevel < 0 || exercise.helpLevel > 3)) || (exercise.solutionViewed !== undefined && typeof exercise.solutionViewed !== 'boolean'))) return send(400, { error: 'Недопустимый контекст упражнения' });
      const variantSkill = input.intent === 'exercise-variant' ? language.find(skill => skill.id === input.skillId && skill.availability === 'verified' && skill.languageId === 'python') : null;
      if (input.intent === 'exercise-variant' && !variantSkill) return send(400, { error: 'Для этого навыка нет проверенных шаблонов' });
      let allowedTemplates = variantSkill ? templateIds.filter(id => templateSkill(id) === variantSkill.id) : [];
      if (variantSkill && input.programStep !== undefined) {
        try {
          if (Object.keys(input.programStep ?? {}).sort().join(',') !== 'action,difficulty') throw new Error('Invalid step');
          allowedTemplates = programTemplateIds(variantSkill.id, input.programStep);
        } catch { return send(400, { error: 'Недопустимая сложность шага' }); }
      }
      const requestedTemplate = input.templateId;
      const recentTemplateIds = input.recentTemplateIds ?? [];
      if (variantSkill && ((requestedTemplate !== undefined && (!allowedTemplates.includes(requestedTemplate) || templateSkill(requestedTemplate) !== variantSkill.id)) ||
        !Array.isArray(recentTemplateIds) || recentTemplateIds.length > 5 || recentTemplateIds.some(id => !templateIds.includes(id) || templateSkill(id) !== variantSkill.id))) return send(400, { error: 'Недопустимая форма задания или история форм' });
      if (exercise?.checks !== undefined && (!Array.isArray(exercise.checks) || exercise.checks.length > 10 || exercise.checks.some(check => !boundedText(check.id,100) || typeof check.passed !== 'boolean' || !boundedText(check.message,500)))) return send(400, { error: 'Недопустимые результаты проверок' });
      let programFacts = [], previousProgram;
      const startingPoint = input.startingPoint ?? 'evidence';
      if (input.intent === 'program-plan') {
        try {
          if (!['zero','evidence'].includes(startingPoint)) throw new Error('Invalid start');
          programFacts = validatedProgramFacts(input.programFacts ?? [], language);
          if (input.previousProgram !== undefined) previousProgram = validateProgramProposal(input.previousProgram, language, completedLessonIds, programFacts, 'evidence', preparedLessonIds);
        } catch { return send(400, { error: 'Недопустимый контекст программы' }); }
      }
      const evidenceIds = new Set([...completedLessonIds.map(id => 'completed:' + id), ...facts.flatMap(fact => fact.evidenceIds)]);
      const context = (homeAdvice?{intent:'home-advice',locale:input.interfaceLanguage==='en'?'en':'ru',...homeAdvice}:null) ?? (review ? {intent:'activity-review',locale:input.interfaceLanguage === 'en' ? 'en':'ru',review} : null) ?? dynamic ?? (screen ? { intent: 'ui-screen', locale: input.interfaceLanguage === 'en' ? 'en' : 'ru', screenRequest: screen } : null) ?? { forecast, ...(variantSkill ? { allowedTemplates: requestedTemplate ? [requestedTemplate] : allowedTemplates, recentTemplateIds } : {}), ...(input.intent === 'program-plan' ? { programFacts, startingPoint, previousProgram, programSkills: language.map(skill => ({ id: skill.id, title: skill.title, prerequisites: skill.prerequisites, availability: skill.availability, lessonId: skill.lessonId })) } : {}), locale: input.interfaceLanguage === 'en' ? 'en' : 'ru', skillId: variantSkill?.id, languageId: input.languageId, intent: input.intent, question: input.question, goal,
        preparedLessonIds, preparationNote: 'Подготовка по фактической практике позволяет пробовать следующий навык. Она не является завершением авторского урока или доказательством самостоятельного владения.',
        facts: facts.map(fact => ({ skillId: fact.skillId, passed: fact.passed, independent: fact.independent, assisted: fact.assisted, difficulties: fact.difficulties, evidenceIds: fact.evidenceIds })),
        completedLessonIds, eligible: eligible.map(skill => ({ skillId: skill.id, lessonId: skill.lessonId, title: skill.title })),
        preparing: language.filter(skill => skill.availability !== 'verified').map(skill => ({ skillId: skill.id, title: skill.title })),
        exercise: exercise ? { lessonId: exercise.lessonId, exerciseId: exercise.exerciseId, task: exercise.task, code: exercise.code, stdout: exercise.stdout, error: exercise.error, helpLevel: exercise.helpLevel ?? 0, solutionViewed: exercise.solutionViewed === true, checks: exercise.checks?.map(check => ({ id: check.id, passed: check.passed, message: check.message })) } : undefined,
        solutionRequested: input.solutionRequested === true,
        ...(dynamicStudy ? { dynamicStudy } : {}),
      };
      if (jobId) {
        if (!dynamic) return send(400, { error: 'Этот тип запроса не поддерживает фоновые задачи.' });
        try { return send(202, jobs.create(jobId, owner, context)); }
        catch (error) { return send(error.status ?? 502, { error: error.message }); }
      }
      let release;
      try { release = acquire({background:Boolean(homeAdvice)}); } catch (error) { return send(error.status, { error: error.message }); }
      const controller = new AbortController();
      if(homeAdvice)backgroundWork={controller,release};
      const timer = setTimeout(() => controller.abort(), dynamic || screen ? generationTimeoutMs : timeoutMs ?? tutorRequestTimeoutMs(provider?.engine));
      request.on('aborted', () => controller.abort());
      response.on('close', () => { if (!response.writableEnded) controller.abort(); });
      try {
        let output = await Promise.race([provider.respond(context, controller.signal), new Promise((_, reject) => controller.signal.addEventListener('abort', () => reject(new Error('Timeout')), { once: true }))]);
        if(homeAdvice){try{return send(200,{source:'external-model',providerKind:currentKind(),advice:adviceResponse(output,homeAdvice)});}catch{return send(502,{error:'Invalid model recommendations'});}}
        if (review) {
          try {
            const answer=settleBooleanReview(settleZigPrintReview(validateModelReview(output),context),context);
            return send(200,{source:'external-model',providerKind:currentKind(),review:answer});
          } catch { return send(502,{error:'ИИ вернул неполный разбор решения'}); }
        }
        if (screen) {
          try { return send(200, { source: 'external-model', providerKind: currentKind(), spec: validateScreenResponse(output, screen) }); }
          catch (error) { return send(502, { error: 'Экран модели не прошёл проверку структуры. Прежняя версия сохранена.', reason: ['screen-shape','block-fields','unexpected-code','unexpected-markup','unexpected-link','unexpected-values','unexpected-items','editor-reference','miniapp-missing-code','miniapp-inline-code'].includes(error?.reason) ? error.reason : 'screen-shape' }); }
        }
        if(forecast){
          if(!output||!['day','week','month'].every(key=>boundedText(output[key],1200)&&output[key].trim()))return send(502,{error:'ИИ вернул неполный прогноз - попробуй обновить его'});
          output={text:JSON.stringify({day:output.day,week:output.week,month:output.month}),recommendations:[]};
        }
        if (dynamic) {
          try {
            const content = input.intent === 'curriculum-plan' ? await correctedCurriculum(output, dynamic, provider, controller.signal) : input.intent === 'curriculum-next' ? validateGuidance(output, dynamic) : await correctedMaterial(output, dynamic, provider, controller.signal);
            if(dynamic.runtimeLanguage && input.intent === 'curriculum-material' && content.practice?.verification?.language !== dynamic.runtimeLanguage) throw new Error('Missing runtime tests');
            return send(200,{source:'external-model',providerKind:currentKind(),content});
          }
          catch (problem) { return send(502, { error: 'Сгенерированный материал не прошёл проверку. Прежняя работа сохранена.', reason: problem instanceof Error ? problem.message.slice(0,200) : 'Invalid material' }); }
        }
        if (input.intent === 'program-plan') {
          try { return send(200, { source: 'external-model', providerKind: currentKind(), proposal: validateProgramProposal(output, language, completedLessonIds, programFacts, startingPoint, preparedLessonIds) }); }
          catch { return send(502, { error: 'Программа модели не прошла проверку навыков и зависимостей. Существующий маршрут не изменён.' }); }
        }
        if (variantSkill) {
          try {
            const spec = validateVariantSpec(output, variantSkill.id);
            if (!allowedTemplates.includes(spec.templateId) || (requestedTemplate && spec.templateId !== requestedTemplate)) throw new Error('Wrong requested template');
            return send(200, { source: 'external-model', providerKind: currentKind(), spec });
          }
          catch { return send(502, { error: 'Вариант модели не прошёл проверку. Подготовленные задания доступны.' }); }
        }
        if (!output || !boundedText(output.text, 8000) || !output.text.trim() || !Array.isArray(output.recommendations) || output.recommendations.length > 3 ||
          output.recommendations.some(item => !eligible.some(skill => skill.id === item.skillId && skill.lessonId === item.lessonId) ||
            !boundedText(item.reason,500) || !Array.isArray(item.evidenceIds) || item.evidenceIds.some(id => !evidenceIds.has(id)))) return send(502, { error: 'Не удалось обработать ответ модели' });
        if (hasContradictoryNumericComparison(output.text)) return send(502, { error: 'В ответе модели обнаружено противоречивое числовое сравнение. Ответ не показан. Код сохранён; ориентируйся на настоящий вывод и локальный разбор.' });
        send(200, { source: 'external-model', providerKind: currentKind(), text: output.text, recommendations: output.recommendations.map(item => ({ skillId: item.skillId, lessonId: item.lessonId, reason: item.reason, evidenceIds: item.evidenceIds })) });
      } catch (error) { send(error?.code === 'PROVIDER_QUOTA' ? 429 : 502, { error: error?.code === 'PROVIDER_QUOTA' ? 'Квота провайдера недоступна. Подготовленные задания и проверки работают без ИИ.' : 'Наставник сейчас не ответил. Код и прогресс сохранены; обычные проверки доступны.' }); }
      finally { if(backgroundWork?.controller===controller)backgroundWork=null; clearTimeout(timer); release(); }
    } catch { send(400, { error: 'Не удалось прочитать запрос' }); }
  });
  server.on('close', () => { jobs.dispose(); provider?.dispose?.(); });
  if (tuneServer) {
    server.requestTimeout = 10000;
    server.maxConnections = 32;
    server.headersTimeout = 10000;
  }
  return server;
}

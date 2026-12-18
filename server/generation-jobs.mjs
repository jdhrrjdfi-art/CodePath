import {revisePythonDraft} from './compact-lesson.mjs';
import {dailyLimit} from '../src/content/provider-limit.mjs';
import {generateGroundedLesson,groundedOutputCandidate,isCompiledOutputLesson} from './grounded-lesson.mjs';
import { createHash } from 'node:crypto';
import { checkedGuidance } from '../src/content/dynamic-guidance.mjs';
import { correctedCurriculum, correctedMaterial } from './generated-material.mjs';
import {materialExecutor,verifyGeneratedMaterial} from './material-execution.mjs';
import {generateNodeEventLesson,nodeEventLessonField} from './node-event-lesson.mjs';
import {generateZigPrintLesson,isZigPrintLesson} from './zig-print-lesson.mjs';
import {normalizedLanguage} from '../src/content/execution-contract.mjs';
import {generatePythonVariableLesson,isPythonVariableLesson} from './python-variable-lesson.mjs';

export const jobIdentifier = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const digest = value => createHash('sha256').update(value).digest('hex');
const failure = (status, message) => Object.assign(new Error(message), { status });
const terminal = new Set(['generated', 'failed', 'cancelled']);
const modelUnavailable = 'ИИ-наставник сейчас недоступен. Проверь подключение в настройках ИИ и повтори запрос.';
const oversizedResult = 'Материал превышает допустимый размер. Он не опубликован; прежняя работа сохранена.';

// Only fixed codes reach the polling API. Model text and execution diagnostics
// can contain source, local paths or private content.
const validationReasons = new Map([
  ['Subject choice marks a fact stated in theory as incorrect', 'subject-choice-contradicts-theory'],
  ['Find-error marks a valid Boolean negation as a logical error', 'subject-invalid-negation-key'],
  ['A singular choice question has multiple correct answers', 'subject-singular-choice-key-count'],
  ['A recursive algorithm is marked as sequential without branching or loops', 'subject-recursion-sequential-key'],
  ['Find-error has more than one option contradicted by the theory', 'subject-multiple-false-options'],
  ['Repair starter claimed to need no changes', 'repair-already-correct'],
  ['Subject repair starter is already correct for its prompt', 'repair-already-correct'],
  ['Boolean result choice has an incorrect answer key', 'subject-boolean-result-key'],
  ['Недопустимые варианты ответа: duplicate options', 'duplicate-options'],
  ['Недопустимые варианты ответа: duplicate answers', 'duplicate-answers'],
  ['Invalid named choices', 'choice-correction-shape'],
  ['Темы или результаты занятий повторяются в новом модуле', 'repeated-plan-topic'],
  ['Занятия нового модуля не связаны предпосылками', 'plan-missing-progression'],
  ['Закрепление повторяет существующую тему или результат.', 'repeated-reinforcement'],
  ['Закрепление требует браузерный API, недоступный в Node.js.', 'node-browser-dependency'],
  ['Distinct executed error choices unavailable: missing distinct working outputs', 'choice-outputs-not-distinct'],
  ['Distinct executed error choices unavailable: no working example', 'choice-working-example-missing'],
  ['Distinct executed error choices unavailable: missing confirmed runtime error', 'choice-error-not-confirmed'],
  ['Incorrect exercise correction', 'exercise-correction-shape'],
  ['Invalid runtime verification', 'runtime-verification-shape'],
  ['Every code exercise requires its own tests', 'runtime-check-coverage'],
  ['Invalid runtime test cases', 'runtime-test-shape'],
  ['Missing runtime tests', 'runtime-checks-missing'],
  ['Missing or duplicate runtime test', 'runtime-check-coverage'],
  ['Missing corrected runtime test', 'runtime-check-coverage'],
  ['Нужны все пять видов упражнений', 'exercise-kinds-missing'],
  ['Generated prose mixes Cyrillic and Latin within one word', 'mixed-script'],
  ['Zig example contains a shell command or an invented std.io call', 'zig-example-source'],
  ['Standalone Zig code calls std.debug.print without declaring std', 'zig-example-source'],
  ['Zig theory example calls std.debug.print outside a complete program', 'zig-example-source'],
  ['Zig lesson repeats the same explanation in multiple sections', 'zig-repeated-theory'],
  ['Lesson repeats the same theory content in multiple sections', 'repeated-theory'],
  ['Subject choice marks a fact stated in theory as incorrect', 'subject-choice-contradicts-theory'],
  ['Repair starter claimed to need no changes', 'repair-contradiction'],
  ['Find-error explanation claims every option is correct', 'find-error-contradiction'],
  ['Subject example introduces Python without request or pseudocode notation', 'subject-language-mismatch'],
  ['Subject example introduces JavaScript without request or pseudocode notation', 'subject-language-mismatch'],
  ['Find-error answer does not match the truth values of its Boolean equalities', 'boolean-answer-key'],
  ['Find-error labels a well-formed Boolean expression as incorrect without a stated requirement', 'boolean-expression-without-defect'],
  ['Subject lesson contains runtime verification for a model-assessed activity', 'subject-runtime-claim'],
  ['Exercise asks for a program even though the learner requested subject notation without programming', 'subject-program-prompt'],
  ['Subject repair starter is prose rather than an actionable algorithm', 'subject-pseudocode-not-actionable'],
  ['Subject write-code task asks for prose instead of an algorithm or pseudocode', 'subject-write-task-not-algorithmic'],
  ['Subject exercise prompt does not match its write-or-repair kind', 'subject-exercise-kind-mismatch'],
  ['Subject repair starter does not contain the statement named in its prompt', 'subject-repair-target-mismatch'],
  ['Subject repair starter already satisfies its stated Boolean condition', 'subject-repair-already-correct'],
  ['The lesson example does not execute', 'example-execution'],
  ['This task depends on a browser global absent from Node.js. Rebuild it around a plain object and call the function with sample data.', 'node-browser-dependency'],
  ['Node.js lesson exercises do not practice the requested browser DOM or event topic', 'node-browser-goal-mismatch'],
  ['The reference prints nothing. Include a concrete call with sample values and produce the required stdout.', 'reference-empty-output'],
  ['The reference does not produce exact expected stdout. Check final newlines and input.', 'reference-output-mismatch'],
  ['The incorrect program PASSED ALL TESTS. Changing quotation style does not change output. Generate a negative program that produces a DIFFERENT output for the provided test.', 'negative-passed-all-tests'],
  ['The repair starter already passes all tests. Generate genuinely broken starter code for this goal.', 'repair-starter-passed-all-tests'],
  ['Invalid runtime correction', 'runtime-correction-shape'],
  ['Invalid event function draft', 'runtime-correction-shape'],
  ['Invalid physical source lines', 'runtime-source-lines'],
  ['Invalid physical source size', 'runtime-source-size'],
  ['Invalid event lesson explanation', 'lesson-explanation-shape'],
  ['Hidden code-task reference appears before help', 'reference-disclosed'],
  ['Недопустимые варианты ответа: option text', 'choice-text-shape'],
  ['Модель повторила условие задания. Материал не опубликован.', 'repeated-activity'],
  ['Модель повторила пример из предыдущей темы.', 'repeated-example'],
  ['Модель повторила объяснение из предыдущей темы.', 'repeated-explanation'],
  ['Node.js event function does not use the supplied event type', 'node-event-type-not-used'],
  ['Corrected repair repeats the writing goal', 'repair-repeats-writing-goal'],
  ['Invalid grounded explanation', 'runtime-explanation-shape'],
  ['Missing actual interpreter/compiler error', 'choice-error-not-confirmed'],
]);
const runtimeTestReasons = new Set([
  'runtime-check-fields', 'runtime-check-activity', 'runtime-check-reference', 'runtime-check-negative',
  'runtime-check-case-count', 'runtime-check-case-fields', 'runtime-check-input', 'runtime-check-output', 'runtime-check-handler-cases',
]);
export function validationReason(error) {
  if (new Set(['plan-browser-api','plan-topic-mismatch','repeated-plan-topic','plan-missing-progression','plan-vague-outcome','plan-goal-coverage','plan-unavailable-practice','plan-unrequested-programming','plan-fact-contradiction','plan-shape','plan-node-shape','plan-mixed-script','plan-lesson-count','plan-untranslated-phrase','plan-compact-shape']).has(error?.planValidationReason)) return error.planValidationReason;
  if(runtimeTestReasons.has(error?.runtimeTestReason))return error.runtimeTestReason;
  if(error?.choiceSucceeded)return 'choice-error-not-confirmed';
  const message = typeof error?.message === 'string' ? error.message : '';
  return validationReasons.get(message) ??
    (message.startsWith('Материал модели не прошёл проверку структуры: ') ? 'lesson-shape' : 'invalid-content');
}

export class GenerationJobs {
  constructor({ provider, acquire, providerKind, execution=null, loadLocalPythonCheck=null, timeoutMs, ttlMs = 1800000, capacity = 8, maxResultBytes = 64000, now = Date.now, store = null, hold = null }) {
    Object.assign(this, { provider, acquire, providerKind, execution, loadLocalPythonCheck, timeoutMs, ttlMs, capacity, maxResultBytes, now, store, hold });
    this.records = new Map();
    for (const saved of store?.load() ?? []) {
      if (saved.expiresAt <= now()) { store.remove(saved.id); continue; }
      if (!terminal.has(saved.state)) {
        saved.state = 'failed';
        saved.error = 'Обработка прервалась после перезапуска. Повтори запрос вручную.';
        delete saved.result;
        store.save(saved);
      }
      this.records.set(saved.id, saved);
    }
    this.timer = setInterval(() => this.prune(), Math.min(ttlMs, 30000));
    this.timer.unref();
  }
  prune() {
    for (const [id, job] of this.records) if (this.now() >= job.expiresAt) {
      job.controller?.abort();
      this.store?.remove(id);
      this.records.delete(id);
    }
  }
  owned(id, owner) {
    this.prune();
    const job = this.records.get(id);
    if (!job || job.owner !== digest(owner)) throw failure(404, 'Задача не найдена: сервер перезапущен, срок хранения истёк или нет доступа. Повторный AI-запрос возможен только по твоей кнопке.');
    return job;
  }
  public(job) {
    return { id: job.id, state: job.state, createdAt: job.createdAt, expiresAt: job.expiresAt,
      ...(job.error ? { error: job.error } : {}), ...(job.validationStage ? {validationStage:job.validationStage,validationReason:job.validationReason} : {}), ...(job.state === 'generated' ? { result: job.result } : {}) };
  }
  get(id, owner) { return this.public(this.owned(id, owner)); }
  create(id, owner, context) {
    this.prune();
    const fingerprint = digest(JSON.stringify(context));
    const previous = this.records.get(id);
    if (previous) {
      if (previous.owner !== digest(owner) || previous.fingerprint !== null && previous.fingerprint !== fingerprint) throw failure(409, 'Этот ID уже принадлежит другому запросу.');
      return this.public(previous);
    }
    const duplicate = [...this.records.values()].find(job => job.owner === digest(owner) && job.fingerprint === fingerprint && !terminal.has(job.state));
    if (duplicate) return this.public(duplicate);
    if (this.records.size >= this.capacity) throw failure(429, 'Хранилище задач заполнено. Результаты хранятся 30 минут; дождись освобождения места.');
    const release = this.acquire();
    const job = { id, owner: digest(owner), fingerprint, state: 'waiting-model', createdAt: this.now(), expiresAt: this.now() + this.ttlMs, controller: new AbortController() };
    this.records.set(id, job);
    try { this.persist(job); } catch (error) { this.records.delete(id); release(); throw error; }
    const work = this.run(job, context, release).catch(() => {
      if (job.state === 'cancelled' || this.records.get(job.id) !== job) return;
      job.state = 'failed';
      job.error = 'Не удалось сохранить результат. Повтори запрос вручную.';
      delete job.result;
    });
    this.hold?.(work);
    return this.public(job);
  }
  async run(job, context, release) {
    const { signal } = job.controller;
    const timeout = setTimeout(() => job.controller.abort(), this.timeoutMs);
    const aborted = new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('Aborted')), { once: true }));
    try {
      if (this.provider.status) {
        while (true) {
          signal.throwIfAborted();
          const probe = Promise.resolve().then(() => this.provider.status()).catch(() => null);
          const status = await Promise.race([probe, aborted]);
          if (status?.available === true) break;
          if (status?.state !== 'model-loading') throw Object.assign(new Error('Model unavailable'), { code: 'MODEL_UNAVAILABLE' });
          await Promise.race([new Promise(resolve => setTimeout(resolve, 250)), aborted]);
        }
      }
      signal.throwIfAborted();
      let content, validationStage;
      const respond=async(input,responseSignal=signal)=>{
        signal.throwIfAborted();
        job.state='generating';
        let response;
        try{response=await this.provider.respond(input,responseSignal);}
        catch(error){throw Object.assign(new Error('Model response unavailable',{cause:error}),{code:error?.code,status:Number.isInteger(error?.status)&&error.status>=400&&error.status<=599?error.status:undefined,providerResponseFailed:true});}
        signal.throwIfAborted();
        job.state='validating';
        return response;
      };
      const remoteExecution=this.execution && context.runtimeLanguage && context.intent==='curriculum-material';
      try {
        let localPython=false, grounded=false;
        if(this.provider.engine==='embedded' && context.intent==='curriculum-material' && context.lessonFormat==='activities-v2' &&
           context.learningRequest.subject.kind==='language' && normalizedLanguage(context.learningRequest.subject.title).id==='python'){
          validationStage='lesson-route';
          const route=await Promise.race([respond({...context,runtimeLanguage:'python',groundedEligibility:true,classifyPython:true}),aborted]);
          // Legacy adapters can only distinguish literal output from other topics.
          const skill=['input','arithmetic','loop'].includes(route?.skill)?'general':route?.skill;
          const legacy=this.execution && context.runtimeLanguage==='python' && typeof route?.outputOnly==='boolean';
          if(!route || Object.keys(route).length!==1 || (!legacy && !['script','output','variable','general'].includes(skill)))throw new Error('Invalid Python lesson route');
          grounded=legacy && route.outputOnly;
          localPython=!legacy && skill!=='general' && !remoteExecution;
          context={...context,pythonSkill:legacy?'general':skill,runtimeLanguage:'python',
            ...(skill==='general'?{lessonTransport:'compact-v1',pythonTopic:route.skill}:{})};
        }
        const executable=localPython || remoteExecution;
        let execute=null;
        if(localPython){
          try {
            // Only the native host supplies this checker. The Worker bundle does not load Pyodide.
            execute=await Promise.race([this.loadLocalPythonCheck?.(),aborted]);
            if(typeof execute!=='function')throw new TypeError('Missing local Python checker');
          } catch(error) {
            signal.throwIfAborted();
            throw Object.assign(new Error('Local Python checker unavailable',{cause:error}),{code:'EXECUTION_UNAVAILABLE'});
          }
        }else if(remoteExecution)execute=materialExecutor(this.execution,'generation:'+job.id);
        const compiledOutput=executable&&this.provider.engine==='embedded'&&isCompiledOutputLesson(context);

        // Activate only the native output-lesson route exercised by live QA.
        // Other engines and richer topics retain their current wire protocol.
        if(executable&&!context.pythonSkill&&!compiledOutput&&context.lessonFormat==='activities-v2'&&this.provider.engine==='embedded'&&groundedOutputCandidate(context)){
          validationStage='lesson-route';
          const route=await Promise.race([respond({...context,groundedEligibility:true}),aborted]);
          if(!route||Object.keys(route).join(',')!=='outputOnly'||typeof route.outputOnly!=='boolean')throw new Error('Invalid lesson route');
          grounded=route.outputOnly;
        }
        const eventField=executable&&this.provider.engine==='embedded'&&nodeEventLessonField(context);
        if(eventField){
          validationStage='grounded-lesson';
          content=await Promise.race([generateNodeEventLesson(context,{respond},execute,signal,eventField),aborted]);
        }else if(this.provider.engine==='embedded'&&isZigPrintLesson(context)){
          validationStage='grounded-lesson';
          content=await Promise.race([generateZigPrintLesson(context,{respond},signal),aborted]);
        }else if(executable&&this.provider.engine==='embedded'&&isPythonVariableLesson(context)){
          validationStage='grounded-lesson';
          content=await Promise.race([generatePythonVariableLesson(context,{respond},execute,signal),aborted]);
        }else if(grounded||compiledOutput){
          validationStage='grounded-lesson';
          content=await Promise.race([generateGroundedLesson({...context,lessonTransport:'grounded-v1',groundedTopic:'text-output-v1',...(compiledOutput?{groundedLiteralOutput:true}:{})},{respond},execute,signal),aborted]);
        }else{
          validationStage='model-content';
          const output=await Promise.race([respond(context),aborted]);
          if(context.pythonSkill==='general')await Promise.race([revisePythonDraft(output,context,respond,signal),aborted]);
          signal.throwIfAborted();job.state='validating';
          validationStage='content-contract';
          const provider={respond,engine:this.provider.engine};
          content=context.intent==='curriculum-plan'?await Promise.race([correctedCurriculum(output,context,provider,signal),aborted]):context.intent==='curriculum-next'?checkedGuidance(output,context):await Promise.race([correctedMaterial(output,context,provider,signal,execute),aborted]);
          validationStage='execution-verification';
          if(executable)content=await Promise.race([verifyGeneratedMaterial(content,context,provider,execute,signal),aborted]);
        }
        signal.throwIfAborted();job.state='validating';
      } catch(error) {
        if(signal.aborted||error?.providerResponseFailed||['PROVIDER_QUOTA','EXECUTION_UNAVAILABLE'].includes(error?.code))throw error;
        throw Object.assign(new Error('Generated content failed independent contract validation'), { code: 'CONTENT_VALIDATION', validationStage, validationReason: validationReason(error) });
      }
      if(context.runtimeLanguage && context.intent === 'curriculum-material' && content.practice?.verification?.language !== context.runtimeLanguage) throw Object.assign(new Error('Missing runtime tests'),{code:'CONTENT_VALIDATION'});
      const executionValidation=remoteExecution?{version:1,language:context.runtimeLanguage,at:new Date(this.now()).toISOString(),contentSha256:digest(JSON.stringify(content))}:undefined;
      const result = { source: 'external-model', providerKind: this.provider?.kind ?? this.providerKind, content,...(executionValidation?{executionValidation}:{}) };
      if (Buffer.byteLength(JSON.stringify(result)) > this.maxResultBytes) throw Object.assign(new Error('Result exceeded limit'), { code: 'RESULT_TOO_LARGE' });
      signal.throwIfAborted();
      job.result = result;
      job.state = 'generated';
    } catch (error) {
      if (job.state !== 'cancelled') {
        job.state = 'failed';
        if(error?.code==='CONTENT_VALIDATION'&&error.validationStage){
          job.validationStage=error.validationStage;
          job.validationReason=error.validationReason;
        }
        const providerStatus=Number.isInteger(error?.status)&&error.status>=400&&error.status<=599?error.status:null;
        job.error = signal.aborted ? 'Истекло время ожидания модели. Частичный материал не опубликован. Повтори запрос вручную.'
          : error?.code === 'DAILY_ALLOCATION' ? dailyLimit
          : error?.code === 'PROVIDER_QUOTA' ? 'Квота провайдера сейчас недоступна. Подготовленные уроки и сохранённые материалы работают; платного переключения и автоматического повтора нет.'
          : error?.code === 'MODEL_UNAVAILABLE' ? modelUnavailable
          : error?.code === 'RESULT_TOO_LARGE' ? oversizedResult
          : error?.code === 'EXECUTION_UNAVAILABLE' ? 'Исполнитель сейчас недоступен, поэтому проверить урок не удалось. Материал не опубликован, прежняя работа сохранена'
          : error?.code === 'CONTENT_VALIDATION' ? 'ИИ ответил, но материал нарушил формат, доступность задания или проверяемый контракт. Такой урок не опубликован. Прежняя работа сохранена; повтор возможен только по твоей кнопке.'
          : providerStatus ? 'Провайдер вернул HTTP ' + providerStatus + '. Ответ урока не получен; материал не опубликован, автоматического повтора нет.'
          : 'Модель не ответила или материал не прошёл проверку структуры и практики. Прежняя работа сохранена.';
      }
      delete job.result;
    } finally {
      clearTimeout(timeout);
      // Expiry can remove or replace this record while the aborted worker unwinds.
      try { if (this.records.get(job.id) === job) this.persist(job); } finally { release(); }
    }
  }
  persist(job) {
    if (!this.store) return;
    const { controller, ...record } = job;
    this.store.save(record);
  }
  cancel(id, owner) {
    this.prune();
    let job = this.records.get(id);
    if (job && job.owner !== digest(owner)) throw failure(404, 'Задача не найдена.');
    if (!job) {
      if (this.records.size >= this.capacity) throw failure(429, 'Лимит сохранённых задач.');
      job = { id, owner: digest(owner), fingerprint: null, createdAt: this.now(), expiresAt: this.now() + this.ttlMs };
      this.records.set(id, job);
    }
    job.state = 'cancelled';
    delete job.result;
    delete job.error;
    delete job.validationStage;
    delete job.validationReason;
    job.controller?.abort();
    this.persist(job);
    return this.public(job);
  }
  dispose() {
    clearInterval(this.timer);
    for (const job of this.records.values()) if (!terminal.has(job.state)) job.controller?.abort();
    this.records.clear();
  }
}

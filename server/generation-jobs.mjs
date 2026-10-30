import { createHash } from 'node:crypto';
import { validateGeneratedCurriculum, validateCurriculum, validateModelMaterial } from '../src/content/dynamic-contract.mjs';
import { validateGuidance, validateNovelMaterial } from '../src/content/dynamic-guidance.mjs';
import { correctedMaterial } from './generated-material.mjs';
import {materialExecutor,verifyGeneratedMaterial} from './material-execution.mjs';

export const jobIdentifier = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const digest = value => createHash('sha256').update(value).digest('hex');
const failure = (status, message) => Object.assign(new Error(message), { status });
const terminal = new Set(['generated', 'failed', 'cancelled']);

export class GenerationJobs {
  constructor({ provider, acquire, providerKind, execution=null, timeoutMs, ttlMs = 1800000, capacity = 8, maxResultBytes = 64000, now = Date.now }) {
    Object.assign(this, { provider, acquire, providerKind, execution, timeoutMs, ttlMs, capacity, maxResultBytes, now });
    this.records = new Map();
    this.timer = setInterval(() => this.prune(), Math.min(ttlMs, 30000));
    this.timer.unref();
  }
  prune() {
    for (const [id, job] of this.records) if (this.now() >= job.expiresAt) {
      job.controller?.abort();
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
      ...(job.error ? { error: job.error } : {}), ...(job.state === 'generated' ? { result: job.result } : {}) };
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
    void this.run(job, context, release);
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
          const status = await Promise.race([this.provider.status(), aborted]);
          if (status.available) break;
          if (status.state !== 'model-loading') throw new Error('Model unavailable');
          await Promise.race([new Promise(resolve => setTimeout(resolve, 250)), aborted]);
        }
      }
      signal.throwIfAborted();
      job.state = 'generating';
      const output = await Promise.race([this.provider.respond(context, signal), aborted]);
      signal.throwIfAborted();
      job.state = 'validating';
      let content;
      try {
        content = context.intent === 'curriculum-plan' ? validateGeneratedCurriculum(output, context.planFormat) : context.intent === 'curriculum-next' ? validateGuidance(output, context) : await Promise.race([correctedMaterial(output, context, this.provider, signal), aborted]);
        if(this.execution&&context.runtimeLanguage&&context.intent==='curriculum-material')content=await Promise.race([verifyGeneratedMaterial(content,context,this.provider,materialExecutor(this.execution,'generation:'+job.id),signal),aborted]);
      } catch(error) {
        if(signal.aborted||['PROVIDER_QUOTA','EXECUTION_UNAVAILABLE'].includes(error?.code))throw error;
        throw Object.assign(new Error('Generated content failed independent contract validation'), { code: 'CONTENT_VALIDATION' });
      }
      if(context.runtimeLanguage && context.intent === 'curriculum-material' && content.practice?.verification?.language !== context.runtimeLanguage) throw Object.assign(new Error('Missing runtime tests'),{code:'CONTENT_VALIDATION'});
      const executionValidation=this.execution&&context.runtimeLanguage&&context.intent==='curriculum-material'?{version:1,language:context.runtimeLanguage,at:new Date(this.now()).toISOString(),contentSha256:digest(JSON.stringify(content))}:undefined;
      const result = { source: 'external-model', providerKind: this.provider?.kind ?? this.providerKind, content,...(executionValidation?{executionValidation}:{}) };
      if (Buffer.byteLength(JSON.stringify(result)) > this.maxResultBytes) throw new Error('Result exceeded limit');
      signal.throwIfAborted();
      job.result = result;
      job.state = 'generated';
    } catch (error) {
      if (job.state !== 'cancelled') {
        job.state = 'failed';
        job.error = error?.code === 'PROVIDER_QUOTA' ? 'Квота провайдера сейчас недоступна. Подготовленные уроки и сохранённые материалы работают; платного переключения и автоматического повтора нет.' : error?.code === 'EXECUTION_UNAVAILABLE' ? 'Исполнитель сейчас недоступен, поэтому проверить урок не удалось. Материал не опубликован, прежняя работа сохранена' : error?.code === 'CONTENT_VALIDATION' ? 'ИИ ответил, но материал нарушил формат, доступность задания или проверяемый контракт. Такой урок не опубликован. Прежняя работа сохранена; повтор возможен только по твоей кнопке.' : signal.aborted ? 'Истекло время ожидания модели. Частичный материал не опубликован. Повтори запрос вручную.' : 'Модель не ответила или материал не прошёл проверку структуры и практики. Прежняя работа сохранена.';
      }
      delete job.result;
    } finally { clearTimeout(timeout); release(); }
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
    job.controller?.abort();
    return this.public(job);
  }
  dispose() {
    clearInterval(this.timer);
    for (const job of this.records.values()) if (!terminal.has(job.state)) job.controller?.abort();
    this.records.clear();
  }
}

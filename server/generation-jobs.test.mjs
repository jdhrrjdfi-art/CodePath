import { listenForHttpTests } from './test-http.mjs';
import { afterEach, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { createTutorServer } from './app.mjs';
import { GenerationJobs, validationReason } from './generation-jobs.mjs';
import { activityMaterial, curriculum, learningRequest, material } from '../tests/dynamic-fixtures.mjs';
const servers = [], registries = [];
afterEach(async () => {
  registries.splice(0).forEach(registry => registry.dispose());
  for (const server of servers.splice(0)) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});
const input = { intent: 'curriculum-plan', consent: true, question: 'Synthetic plan', languageId: 'dynamic', completedLessonIds: [], learningRequest, curriculum: null, nodeId: null, revisionNote: '' };
it('restores completed jobs for their owner and fails interrupted jobs without retrying', async () => {
  const saved = new Map();
  const store = { load: () => [...saved.values()].map(value => structuredClone(value)), save: value => saved.set(value.id, structuredClone(value)), remove: id => saved.delete(id) };
  let calls = 0;
  const config = { provider: { respond: async () => { calls++; return curriculum; } }, acquire: () => () => {}, providerKind: 'local', timeoutMs: 1000, store };
  const owner = randomUUID(), id = randomUUID(), interruptedId = randomUUID();
  const first = new GenerationJobs(config); registries.push(first);
  first.create(id, owner, { intent: 'curriculum-plan' });
  await expect.poll(() => first.get(id, owner).state).toBe('generated');
  saved.set(interruptedId, { ...structuredClone(saved.get(id)), id: interruptedId, state: 'generating', result: undefined });
  const restored = new GenerationJobs(config); registries.push(restored);
  expect(restored.get(id, owner).result.content).toEqual(curriculum);
  expect(restored.get(interruptedId, owner)).toMatchObject({ state: 'failed', error: expect.stringContaining('перезапуска') });
  expect(() => restored.get(id, randomUUID())).toThrow('Задача не найдена');
  expect(calls).toBe(1);
});
it('does not resurrect an expired preparation in storage when its aborted worker finishes', async () => {
  const records = new Map();
  const store = { load: () => [], save: record => records.set(record.id, structuredClone(record)), remove: id => records.delete(id) };
  let now = 0, work;
  const release = vi.fn();
  const registry = new GenerationJobs({ provider: { respond: () => new Promise(() => {}) }, acquire: () => release, timeoutMs: 10000, ttlMs: 1000, now: () => now, store, hold: promise => { work = promise; } });
  registries.push(registry);
  const id = randomUUID();
  registry.create(id, randomUUID(), { intent: 'curriculum-plan' });
  expect(records.has(id)).toBe(true);
  now = 1001;
  registry.prune();
  await work;
  expect(records.has(id)).toBe(false);
  expect(release).toHaveBeenCalledOnce();
});
it('registers background work until the result is ready and saved', async () => {
  let finish, held;
  const saved = new Map();
  const store = { load: () => [], save: value => saved.set(value.id, structuredClone(value)), remove: id => saved.delete(id) };
  const registry = new GenerationJobs({ provider: { respond: () => new Promise(resolve => { finish = resolve; }) }, acquire: () => () => {}, timeoutMs: 1000, store, hold: promise => { held = promise; } });
  registries.push(registry);
  const owner = randomUUID(), id = randomUUID();
  registry.create(id, owner, { intent: 'curriculum-plan' });
  expect(held).toBeInstanceOf(Promise);
  finish(curriculum);
  await held;
  expect(saved.get(id).state).toBe('generated');
  expect(registry.get(id, owner).result.content).toEqual(curriculum);
});
it('does not start a model request when creating its durable record fails', () => {
  const release = vi.fn(), respond = vi.fn();
  const store = { load: () => [], save: () => { throw new Error('storage unavailable'); }, remove: () => {} };
  const registry = new GenerationJobs({ provider: { respond }, acquire: () => release, timeoutMs: 1000, store });
  registries.push(registry);
  const owner = randomUUID(), id = randomUUID();
  expect(() => registry.create(id, owner, { intent: 'curriculum-plan' })).toThrow('storage unavailable');
  expect(respond).not.toHaveBeenCalled();
  expect(release).toHaveBeenCalledOnce();
  expect(() => registry.get(id, owner)).toThrow('Задача не найдена');
});
it('keeps a safe fixed code for repeated lesson theory',()=>{
 expect(validationReason({planValidationReason:'plan-topic-mismatch'})).toBe('plan-topic-mismatch');
 expect(validationReason({planValidationReason:'private learner text'})).toBe('invalid-content');
 expect(validationReason(new Error('Lesson repeats the same theory content in multiple sections'))).toBe('repeated-theory');
 expect(validationReason(new Error('Subject choice marks a fact stated in theory as incorrect'))).toBe('subject-choice-contradicts-theory');
 expect(validationReason(new Error('Node.js lesson exercises do not practice the requested browser DOM or event topic'))).toBe('node-browser-goal-mismatch');
 expect(validationReason(new Error('private learner text'))).toBe('invalid-content');
});
it('validates the model-selected next step against the current curriculum and rejects unknown destinations', async () => {
  let output = { kind: 'continue', nextNodeId: 'compound-area', reinforcement: null, reason: 'Следующая открытая тема.' };
  let calls = 0;
  const connection = await connect({ kind: 'cloud', respond: async () => { calls++; return output; } });
  const request = { ...input, intent: 'curriculum-next', curriculum, nodeId: 'rectangle-area', guidance: { completedNodeIds: ['rectangle-area'], reinforcedNodeIds: [] } };
  const id = randomUUID();
  expect((await connection.send('POST', id, request)).status).toBe(202);
  await expect.poll(async () => (await (await connection.send('GET', id)).json()).state).toBe('generated');
  expect((await (await connection.send('GET', id)).json()).result.content.nextNodeId).toBe('compound-area');
  output = { ...output, nextNodeId: 'other-language' };
  const invalid = randomUUID();
  expect((await connection.send('POST', invalid, request)).status).toBe(202);
  await expect.poll(async () => (await (await connection.send('GET', invalid)).json()).state).toBe('failed');
  expect((await (await connection.send('GET', invalid)).json()).result).toBeUndefined();
  expect((await (await connection.send('GET', invalid)).json())).toMatchObject({validationStage:'content-contract',validationReason:'invalid-content'});
  expect((await connection.send('POST', randomUUID(), { ...request, guidance: { ...request.guidance, completedNodeIds: ['invented'] } })).status).toBe(400);
  expect((await connection.send('POST', randomUUID(), { ...request, consent: false })).status).toBe(400);
  expect(calls).toBe(2);
});
it('reports a fixed validation reason for a repeated choice defect without disclosing its text',async()=>{
  const lesson=activityMaterial();
  const items=lesson.activitySet.items.filter(item=>item.kind!=='remove-line');
  const item=items.find(item=>item.kind==='single-choice');
  item.options=['private-synthetic-option','private-synthetic-option'];
  item.answers=[0];
  delete lesson.activitySet;
  delete lesson.question;
  lesson.practice={kind:'model-review-v1',language:'Python',activitySet:{version:1,items}};
  const connection=await connect({kind:'local',respond:async context=>context.activityDraft
    ? {activity:item,verification:null} : {lesson}});
  const id=randomUUID();
  const request={...input,intent:'curriculum-material',curriculum,nodeId:'rectangle-area',lessonFormat:'activities-v2'};
  expect((await connection.send('POST',id,request)).status).toBe(202);
  await expect.poll(async()=> (await (await connection.send('GET',id)).json()).state).toBe('failed');
  const result=await (await connection.send('GET',id)).json();
  expect(result).toMatchObject({validationStage:'content-contract',validationReason:'duplicate-options'});
  expect(JSON.stringify(result)).not.toContain('private-synthetic-option');
  expect(result.result).toBeUndefined();
});
it('reports free-provider quota failure without publishing a partial result or retrying', async () => {
  let calls = 0;
  const connection = await connect({ kind: 'cloud', respond: async () => { calls++; throw Object.assign(new Error('Unavailable quota'), { code: 'PROVIDER_QUOTA' }); } });
  const id = randomUUID(); await connection.send('POST', id, input);
  await expect.poll(async () => (await (await connection.send('GET', id)).json()).state).toBe('failed');
  const output = await (await connection.send('GET', id)).json();
  expect(output.error).toContain('Квота провайдера'); expect(output.result).toBeUndefined(); expect(calls).toBe(1);
});
it('reports a safe upstream HTTP status without exposing response details or retrying',async()=>{
 let calls=0;
 const connection=await connect({kind:'cloud',respond:async()=>{calls++;throw Object.assign(new Error('private upstream response body'),{status:403});}});
 const id=randomUUID();await connection.send('POST',id,input);
 await expect.poll(async()=> (await (await connection.send('GET',id)).json()).state).toBe('failed');
 const result=await (await connection.send('GET',id)).json();
 expect(result.error).toContain('HTTP 403');
 expect(JSON.stringify(result)).not.toContain('private upstream response body');
 expect(result.result).toBeUndefined();expect(calls).toBe(1);
});
async function connect(provider, options = {}) {
  const server = createTutorServer({ provider, ...options }); servers.push(server);
  await listenForHttpTests(server);
  const base = 'http://127.0.0.1:' + server.address().port;
  const session = (await (await fetch(base + '/api/tutor/status')).json()).session;
  const owner = randomUUID();
  return { server, base, session, owner, send: (method, id, body, overrides = {}) => fetch(base + '/api/tutor/jobs/' + id, { method,
    headers: { Origin: 'http://127.0.0.1:5173', 'Content-Type': 'application/json', 'X-CodePath-Session': session, 'X-CodePath-Job-Owner': owner, ...overrides }, ...(body ? { body: JSON.stringify(body) } : {}) }) };
}
it('retains a validated result after request disconnect, deduplicates IDs and concurrent equivalent requests', async () => {
  let finish, calls = 0;
  const connection = await connect({ kind: 'local', respond: async () => { calls++; return await new Promise(resolve => { finish = resolve; }); } });
  const id = randomUUID();
  expect((await connection.send('POST', id, input)).status).toBe(202);
  await expect.poll(() => calls).toBe(1);
  expect((await (await connection.send('POST', id, input)).json()).id).toBe(id);
  expect((await (await connection.send('POST', randomUUID(), input)).json()).id).toBe(id);
  expect((await connection.send('POST', id, { ...input, revisionNote: 'different' })).status).toBe(409);
  finish(curriculum);
  await expect.poll(async () => (await (await connection.send('GET', id)).json()).state).toBe('generated');
  const job = await (await connection.send('GET', id)).json();
  expect(job.result.content).toEqual(curriculum); expect(calls).toBe(1);
  expect(JSON.stringify(job)).not.toContain(connection.owner);
});
it('requires session, owner capability and origin; restarting a server does not silently repeat a request', async () => {
  let calls = 0;
  const connection = await connect({ kind: 'local', respond: async () => { calls++; return curriculum; } });
  const id = randomUUID(); await connection.send('POST', id, input);
  expect((await connection.send('GET', id, null, { 'X-CodePath-Job-Owner': randomUUID() })).status).toBe(404);
  expect((await connection.send('GET', id, null, { 'X-CodePath-Session': 'wrong' })).status).toBe(403);
  expect((await connection.send('GET', id, null, { Origin: 'https://untrusted.example' })).status).toBe(403);
  const restarted = await connect({ kind: 'local', respond: async () => { calls++; return curriculum; } });
  expect((await restarted.send('GET', id, null, { 'X-CodePath-Session': connection.session })).status).toBe(403);
  expect((await restarted.send('GET', id)).status).toBe(404); expect(calls).toBe(1);
});
it('only explicit cancellation aborts the model and a cancellation tombstone blocks late POST races', async () => {
  let cancelled = false, calls = 0;
  const connection = await connect({ kind: 'local', respond: async (_context, signal) => { calls++; signal.addEventListener('abort', () => { cancelled = true; }); return new Promise(() => {}); } });
  const id = randomUUID(); await connection.send('POST', id, input);
  await expect.poll(() => calls).toBe(1);
  await connection.send('GET', id); expect(cancelled).toBe(false);
  expect((await (await connection.send('DELETE', id)).json()).state).toBe('cancelled');
  await expect.poll(() => cancelled).toBe(true);
  expect((await (await connection.send('GET', id)).json()).result).toBeUndefined();
  const late = randomUUID(); await connection.send('DELETE', late);
  expect((await (await connection.send('POST', late, input)).json()).state).toBe('cancelled'); expect(calls).toBe(1);
});
it('does not report an acknowledged cancellation as failed when the worker cannot write again', async () => {
  let work;
  const save = vi.fn().mockImplementationOnce(() => {}).mockImplementationOnce(() => {})
    .mockImplementation(() => { throw new Error('storage unavailable'); });
  const release = vi.fn();
  const registry = new GenerationJobs({
    provider: { respond: () => new Promise(() => {}) }, acquire: () => release,
    timeoutMs: 1000, store: { load: () => [], save }, hold: promise => { work = promise; },
  });
  registries.push(registry);
  const id = randomUUID(), owner = randomUUID();
  registry.create(id, owner, { intent: 'curriculum-plan' });
  const cancelled = registry.cancel(id, owner);
  expect(cancelled.state).toBe('cancelled');
  await work;
  expect(registry.get(id, owner)).toEqual(cancelled);
  expect(release).toHaveBeenCalledOnce();
});
it('clears obsolete failure details when a failed preparation is explicitly cancelled', async () => {
  const connection = await connect({ kind: 'local', respond: async () => ({ ...curriculum, passed: true }) });
  const id = randomUUID();
  await connection.send('POST', id, input);
  await expect.poll(async () => (await (await connection.send('GET', id)).json()).state).toBe('failed');
  expect(await (await connection.send('GET', id)).json()).toMatchObject({ validationStage: 'content-contract' });
  const response = await (await connection.send('DELETE', id)).json();
  expect(response.state).toBe('cancelled');
  expect(response).not.toHaveProperty('error');
  expect(response).not.toHaveProperty('validationReason');
  expect(await (await connection.send('GET', id)).json()).toEqual(response);
});
it('reports an unavailable model distinctly when it becomes unavailable before preparation starts', async () => {
  const status = vi.fn().mockResolvedValueOnce({ available: true }).mockResolvedValue({
    available: false, state: 'model-missing', detail: 'private local model details',
  });
  const respond = vi.fn();
  const connection = await connect({ kind: 'local', status, respond });
  const id = randomUUID();
  expect((await connection.send('POST', id, input)).status).toBe(202);
  await expect.poll(async () => (await (await connection.send('GET', id)).json()).state).toBe('failed');
  const job = await (await connection.send('GET', id)).json();
  expect(job.error).toContain('ИИ-наставник сейчас недоступен');
  expect(job).not.toHaveProperty('result');
  expect(JSON.stringify(job)).not.toContain('private local model details');
  expect(respond).not.toHaveBeenCalled();
});
it('never exposes partial, invalid or timed-out answers; shares provider concurrency and quota', async () => {
  const bad = await connect({ kind: 'local', respond: async () => ({ ...curriculum, passed: true }) });
  const id = randomUUID(); await bad.send('POST', id, input);
  await expect.poll(async () => (await (await bad.send('GET', id)).json()).state).toBe('failed');
  expect((await (await bad.send('GET', id)).json()).result).toBeUndefined();
  const slow = await connect({ kind: 'local', respond: async () => new Promise(() => {}) }, { generationTimeoutMs: 40, hourlyLimit: 1 });
  const slowId = randomUUID(); await slow.send('POST', slowId, input);
  expect((await slow.send('POST', randomUUID(), { ...input, revisionNote: 'not a duplicate' })).status).toBe(429);
  await expect.poll(async () => (await (await slow.send('GET', slowId)).json()).state).toBe('failed');
  expect((await slow.send('POST', randomUUID(), input)).status).toBe(429);
});
it('validates material on the server but does not claim browser Python preflight or lesson completion', async () => {
  const connection = await connect({ kind: 'local', respond: async () => material });
  const id = randomUUID(); await connection.send('POST', id, { ...input, intent: 'curriculum-material', curriculum, nodeId: 'rectangle-area' });
  await expect.poll(async () => (await (await connection.send('GET', id)).json()).state).toBe('generated');
  const output = (await (await connection.send('GET', id)).json()).result;
  expect(output.content).toEqual(material); expect(output.validation).toBeUndefined(); expect(output.completed).toBeUndefined();
});
it('bounds retention, memory and lifetime without persisting private job data to project files', async () => {
  let now = 0, calls = 0;
  const registry = new GenerationJobs({ provider: { respond: async () => { calls++; return curriculum; } }, acquire: () => () => {}, providerKind: 'local', timeoutMs: 1000, ttlMs: 100, capacity: 1, now: () => now }); registries.push(registry);
  const owner = randomUUID(), id = randomUUID(), context = { intent: 'curriculum-plan' };
  registry.create(id, owner, context);
  await expect.poll(() => registry.get(id, owner).state).toBe('generated');
  expect(() => registry.create(randomUUID(), owner, { ...context, revisionNote: 'new' })).toThrow('заполнено');
  now = 101; expect(() => registry.get(id, owner)).toThrow('истёк');
  registry.create(randomUUID(), owner, context); expect(calls).toBe(2);
  const small = new GenerationJobs({ provider: { respond: async () => curriculum }, acquire: () => () => {}, providerKind: 'local', timeoutMs: 1000, maxResultBytes: 10 }); registries.push(small);
  const smallId = randomUUID(); small.create(smallId, owner, context);
  await expect.poll(() => small.get(smallId, owner).state).toBe('failed'); expect(small.get(smallId, owner).result).toBeUndefined();
  expect(small.get(smallId, owner).error).toContain('Материал превышает допустимый размер');
});

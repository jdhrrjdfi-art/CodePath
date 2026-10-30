import { listenForHttpTests } from './test-http.mjs';
import { afterEach, expect, it } from 'vitest';
import { createTutorServer } from './app.mjs';
import { activityMaterial, curriculum, learningRequest, material } from '../tests/dynamic-fixtures.mjs';
import { OpenAIProvider } from './provider.mjs';
import { LMStudioProvider } from './local-provider.mjs';
import { providerContext } from './provider-contract.mjs';
const servers = [];
afterEach(async () => { for (const server of servers.splice(0)) await new Promise(resolve => server.close(resolve)); });
async function connect(provider, options = {}) {
  const server = createTutorServer({ provider, ...options }); servers.push(server);
  await listenForHttpTests(server);
  const base = 'http://127.0.0.1:' + server.address().port;
  const status = await (await fetch(base + '/api/tutor/status')).json();
  return body => fetch(base + '/api/tutor', { method: 'POST', headers: { Origin: 'http://127.0.0.1:5173', 'Content-Type': 'application/json', 'X-CodePath-Session': status.session }, body: JSON.stringify(body) });
}
const body = { intent: 'curriculum-plan', consent: true, question: 'Plan', languageId: 'dynamic', completedLessonIds: [], learningRequest, curriculum: null, nodeId: null, revisionNote: '' };
it('sends compact prior-topic metadata while retaining complete independent repetition checks outside the model request', async () => {
  const recentMaterials = [{ title: 'Prior printing topic', examples: ['print("private-old-example")'], prompts: ['old question'], explanations: ['old paragraph'], outputLines: ['Earlier output'] }];
  const context = { intent: 'curriculum-material', learningRequest, recentMaterials, node: curriculum.nodes[0], studyFacts: { version: 1, topics: [] } };
  const input = providerContext(context);
  expect(input.recentMaterials).toEqual([{ title: recentMaterials[0].title, outputLines: ['Earlier output'] }]);
  expect(input.studyFacts).toBe(context.studyFacts);
  expect(context.recentMaterials[0].explanations).toEqual(['old paragraph']);
  for (const provider of [new LMStudioProvider({ model: 'controlled', fetchImpl: async (_url, init) => {
    const payload = JSON.parse(init.body); expect(JSON.parse(payload.messages[1].content).recentMaterials).toEqual(input.recentMaterials);
    return new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(material) } }] }), { headers: { 'Content-Type': 'application/json' } });
  } }), new OpenAIProvider({ apiKey: 'placeholder', model: 'controlled', fetchImpl: async (_url, init) => {
    const payload = JSON.parse(init.body); expect(JSON.parse(payload.input[0].content).recentMaterials).toEqual(input.recentMaterials);
    return new Response(JSON.stringify({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(material) }] }] }), { headers: { 'Content-Type': 'application/json' } });
  } })]) await provider.respond(context, new AbortController().signal);
});
it('normalizes the nested numeric wire format and rejects ambiguous duplicate activity sets', async () => {
  const generated = activityMaterial();
  const nested = { ...generated, practice: { kind: 'python-function', parameters: ['width', 'height'], expression: 'width * height', hints: material.practice.hints, activitySet: generated.activitySet } };
  delete nested.activitySet;
  let output = { lesson: nested };
  const send = await connect({ kind: 'local', respond: async () => output });
  const request = { ...body, intent: 'curriculum-material', curriculum, nodeId: 'rectangle-area', lessonFormat: 'activities-v1' };
  const response = await send(request);
  expect(response.status).toBe(200);
  const saved = (await response.json()).content;
  expect(saved.practice.kind).toBe('python-formula-v1');
  expect(saved.activitySet.items).toHaveLength(generated.activitySet.items.length);
  expect(saved.practice).not.toHaveProperty('activitySet');
  output = { lesson: { ...nested, activitySet: generated.activitySet } };
  expect((await send(request)).status).toBe(502);
});
it('requires 5-10 activities for the new format, accepts old materials only for old requests, and bounds adaptive facts', async () => {
  let output = material;
  const contexts = [];
  const send = await connect({ kind: 'cloud', respond: async context => { contexts.push(context); return output; } });
  const input = { ...body, intent: 'curriculum-material', curriculum, nodeId: 'rectangle-area', lessonFormat: 'activities-v1' };
  expect((await send(input)).status).toBe(502);
  output = activityMaterial();
  expect((await send({ ...input, studyFacts: { version: 1, topics: [] } })).status).toBe(200);
  expect(contexts.at(-1).studyFacts).toEqual({ version: 1, topics: [] });
  expect((await send({ ...input, studyFacts: { version: 1, topics: [], code: 'private' } })).status).toBe(400);
});
it('explains an actual dynamic exercise through the existing tutor contract without inventing a registered course', async () => {
  const contexts = [];
  const send = await connect({ kind: 'cloud', respond: async context => { contexts.push(context); return { text: 'Функция вернула сумму, а проверка ждёт произведение. Проверь операцию над сторонами.', recommendations: [] }; } });
  const help = { consent: true, intent: 'help', question: 'Объясни ошибку', languageId: 'dynamic', completedLessonIds: [], dynamicStudy: { subject: learningRequest.subject, nodeId: 'rectangle-area', title: 'Площадь' }, exercise: { lessonId: 'rectangle-area', exerciseId: 'repair-area', task: 'Вернуть площадь', code: 'def solve(width, height): return width + height', stdout: '', error: '', checks: [{ id: 'case-1', passed: false, message: 'Вход 1, 2; ожидалось 2; вернулось 3' }] } };
  expect((await send(help)).status).toBe(200);
  expect(contexts[0].dynamicStudy.nodeId).toBe('rectangle-area'); expect(contexts[0].eligible).toEqual([]);
  expect((await send({ ...help, consent: false })).status).toBe(400);
  expect((await send({ ...help, exercise: { ...help.exercise, lessonId: 'another-topic' } })).status).toBe(400);
  expect((await send({ ...help, dynamicStudy: { ...help.dynamicStudy, unrecognizedField: true } })).status).toBe(400);
  expect(contexts).toHaveLength(1);
});
it('generates unregistered curricula and on-demand content through the protected real HTTP contract', async () => {
  const contexts = [];
  const send = await connect({ kind: 'local', respond: async context => { contexts.push(context); return context.intent === 'curriculum-plan' ? curriculum : material; } });
  const plan = await send(body); expect(plan.status).toBe(200); expect((await plan.json()).content).toEqual(curriculum);
  const lesson = await send({ ...body, intent: 'curriculum-material', curriculum, nodeId: 'rectangle-area' });
  expect(lesson.status).toBe(200); expect((await lesson.json()).content).toEqual(material);
  expect(contexts[1].node.id).toBe('rectangle-area'); expect(contexts[1].previousCurriculum).toBe(null);
  expect(contexts[1]).not.toHaveProperty('profile');
});
it('normalizes a constrained model formula before exposing the unchanged persisted/API contract', async () => {
  const wire = { ...material, practice: { kind: 'python-function', parameters: material.practice.parameters, hints: material.practice.hints, expression: 'height * width' } };
  const send = await connect({ kind: 'local', respond: async () => wire });
  const response = await send({ ...body, intent: 'curriculum-material', curriculum, nodeId: 'rectangle-area' });
  expect(response.status).toBe(200);
  const output = (await response.json()).content;
  expect(output.practice.kind).toBe('python-formula-v1'); expect(output.practice.expression.op).toBe('multiply');
  expect(output.practice.expression.left.value).toBe(1); expect(wire.practice.expression).toBe('height * width');
});
it('rejects consent bypass, unknown fields, bad references, false credits and unsupported runtimes', async () => {
  let calls = 0, output = curriculum;
  const send = await connect({ kind: 'local', respond: async () => { calls++; return output; } });
  for (const input of [{ ...body, consent: false }, { ...body, extra: 'secret' }, { ...body, intent: 'curriculum-material', curriculum, nodeId: 'missing' }]) expect((await send(input)).status).toBe(400);
  expect(calls).toBe(0);
  output = { ...curriculum, passed: true }; expect((await send(body)).status).toBe(502);
  output = material; expect((await send({ ...body, intent: 'curriculum-material', curriculum, nodeId: 'rectangle-area', learningRequest: { ...learningRequest, subject: { kind: 'language', key: 'cpp', title: 'C++' } } })).status).toBe(502);
});
it('fails closed without a model, on timeout, invalid output and shared request limits', async () => {
  const none = await connect(null); expect((await none(body)).status).toBe(403);
  const timeout = await connect({ kind: 'local', respond: async () => new Promise(() => {}) }, { generationTimeoutMs: 10 });
  expect((await timeout(body)).status).toBe(502);
  const limited = await connect({ kind: 'local', respond: async () => curriculum }, { hourlyLimit: 1 });
  expect((await limited(body)).status).toBe(200); expect((await limited(body)).status).toBe(429);
});
it('both real adapters request a bounded curriculum/material JSON schema without tools or automatic retries', async () => {
  for (const kind of ['local', 'cloud']) {
    const calls = [];
    const fetchImpl = async (url, init) => { calls.push({ url, body: JSON.parse(init.body) }); return new Response(JSON.stringify(kind === 'local' ? { choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(curriculum) } }] } : { status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(curriculum) }] }] }), { headers: { 'Content-Type': 'application/json' } }); };
    const provider = kind === 'local' ? new LMStudioProvider({ model: 'controlled-test', fetchImpl }) : new OpenAIProvider({ apiKey: 'placeholder', model: 'controlled-test', fetchImpl });
    await provider.respond({ intent: 'curriculum-plan', learningRequest }, new AbortController().signal);
    expect(calls).toHaveLength(1);
    const payload = calls[0].body;
    expect(kind === 'local' ? payload.max_tokens : payload.max_output_tokens).toBe(5000);
    const schema = kind === 'local' ? payload.response_format.json_schema.schema : payload.text.format.schema;
    expect(schema.properties.modules).toMatchObject({ minItems: 1, maxItems: 2 });
    expect(schema.properties.nodes).toMatchObject({ minItems: 10, maxItems: 20 });
    expect(schema.properties.nodes.items.properties.outcome).toMatchObject({ minLength: 1, maxLength: 400 });
    expect(payload).not.toHaveProperty('tools');
    expect(JSON.stringify(payload)).toContain('modules'); expect(JSON.stringify(payload)).toContain('НЕДОВЕРЕННЫЕ'.toLowerCase());
  }
});

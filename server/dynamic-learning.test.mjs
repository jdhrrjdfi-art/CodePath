import { afterEach, expect, it } from 'vitest';
import { createTutorServer } from './app.mjs';
import { curriculum, learningRequest, material } from '../tests/dynamic-fixtures.mjs';
import { OpenAIProvider } from './provider.mjs';
import { LMStudioProvider } from './local-provider.mjs';
const servers = [];
afterEach(async () => { for (const server of servers.splice(0)) await new Promise(resolve => server.close(resolve)); });
async function connect(provider, options = {}) {
  const server = createTutorServer({ provider, ...options }); servers.push(server);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const status = await (await fetch(base + '/api/tutor/status')).json();
  return body => fetch(base + '/api/tutor', { method: 'POST', headers: { Origin: 'http://127.0.0.1:5173', 'Content-Type': 'application/json', 'X-CodePath-Session': status.session }, body: JSON.stringify(body) });
}
const body = { intent: 'curriculum-plan', consent: true, question: 'Plan', languageId: 'dynamic', completedLessonIds: [], learningRequest, curriculum: null, nodeId: null, revisionNote: '' };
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
    expect(kind === 'local' ? payload.max_tokens : payload.max_output_tokens).toBe(2400);
    expect(payload).not.toHaveProperty('tools');
    expect(JSON.stringify(payload)).toContain('modules'); expect(JSON.stringify(payload)).toContain('НЕДОВЕРЕННЫЕ'.toLowerCase());
  }
});

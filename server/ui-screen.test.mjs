import { afterEach, expect, it, vi } from 'vitest';
import { createTutorServer } from './app.mjs';
import { listenForHttpTests } from './test-http.mjs';
import { exampleScreen } from '../src/content/ui-screen-examples.mjs';
import { screenModelContext } from '../src/content/ui-screen-contract.mjs';
import { providerSpecification } from './provider-contract.mjs';
const servers = [];
afterEach(async () => { await Promise.all(servers.splice(0).map(server => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }))); });
async function start() {
  const provider = { kind: 'local', respond: vi.fn(async () => exampleScreen()) };
  const server = createTutorServer({ provider, hourlyLimit: 20 }); servers.push(server);
  await listenForHttpTests(server);
  const base = 'http://127.0.0.1:' + server.address().port;
  const status = await fetch(base + '/api/tutor/status').then(response => response.json());
  return { provider, send: body => fetch(base + '/api/tutor', { method: 'POST', headers: { Origin: 'http://127.0.0.1:5173', 'Content-Type': 'application/json', 'X-CodePath-Session': status.session }, body: JSON.stringify(body) }) };
}
const request = { consent: true, intent: 'ui-screen', languageId: 'dynamic', completedLessonIds: [], question: 'Экран по программированию', facts: [], screenRequest: { mode: 'create', prompt: 'Экран по программированию', previous: null, includeCode: false, facts: null } };
it('uses the real protected HTTP pipeline and common model schema for dynamic screens', async () => {
  const { provider, send } = await start();
  const response = await send(request);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ source: 'external-model', providerKind: 'local', spec: exampleScreen() });
  const context = provider.respond.mock.calls[0][0];
  expect(Object.keys(context).sort()).toEqual(['intent','locale','screenRequest']);
  expect(providerSpecification(context).schema.properties.blocks).toBeDefined();
  provider.respond.mockResolvedValueOnce({ ...exampleScreen(), blocks: [{ type: 'raw-script' }] });
  expect((await send(request)).status).toBe(502);
  expect((await send({ ...request, consent: false })).status).toBe(400);
});
it('rejects source sharing without explicit permission and keeps learner code out of screen requests', async () => {
  const { provider, send } = await start();
  expect((await send({ ...request, exercise: { code: 'private' } })).status).toBe(400);
  expect((await send({ ...request, screenRequest: { ...request.screenRequest, mode: 'edit', previous: exampleScreen() } })).status).toBe(400);
  expect(provider.respond).not.toHaveBeenCalled();
  const previous = screenModelContext(exampleScreen());
  expect((await send({ ...request, screenRequest: { ...request.screenRequest, mode: 'edit', previous } })).status).toBe(200);
  expect(provider.respond.mock.calls[0][0].screenRequest.previous.blocks.every(block => !block.code && !block.markup && !block.style)).toBe(true);
});

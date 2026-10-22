import { listenForHttpTests } from './test-http.mjs';
import { OpenAIProvider } from './provider.mjs';
import { createTutorServer } from './app.mjs';
import { providerSpecification } from './provider-contract.mjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import skills from '../src/content/skills.json' with { type: 'json' };

const servers = [];
afterEach(async () => { await Promise.all(servers.splice(0).map(server => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }))); });
const step = (skillId, changes = {}) => ({ skillId, action: 'learn', practiceCount: 3, difficulty: 'intro', reason: 'Начальная последовательность без оценки знаний.', evidenceIds: [], ...changes });
const beginner = { summary: 'Контролируемое предложение для новичка, не ответ живой модели.', explanationStyle: 'step-by-step', targetSkillId: null, steps: [step('python.print'), step('python.variables'), step('python.arithmetic')] };
const request = { intent: 'program-plan', consent: true, languageId: 'python', question: 'Хочу свой план', completedLessonIds: [], facts: [], programFacts: [], startingPoint: 'zero' };
async function start(respond) {
  const server = createTutorServer({ provider: { kind: 'local', respond } });
  servers.push(server);
  await listenForHttpTests(server);
  const base = 'http://127.0.0.1:' + server.address().port;
  const status = await fetch(base + '/api/tutor/status').then(response => response.json());
  return body => fetch(base + '/api/tutor', { method: 'POST', headers: { Origin: 'http://127.0.0.1:5173', 'Content-Type': 'application/json', 'X-CodePath-Session': status.session }, body: JSON.stringify(body) });
}
describe('AI Learning Architect contract with explicit test provider, not a live model', () => {
  it('supports genuinely different controlled proposals from goal and evidence without forcing a universal route', async () => {
    const respond = vi.fn(async context => context.goal?.includes('файлы') ? {
      summary: 'Контролируемый пересмотр: файлы пока недоступны, подготовим переменные.',
      explanationStyle: 'examples', targetSkillId: 'python.files',
      steps: [step('python.arithmetic', { action: 'review', practiceCount: 1, difficulty: 'transfer', reason: 'Есть отдельные самостоятельные проверки.', evidenceIds: ['attempt:0'] }), step('python.variables', { practiceCount: 4, difficulty: 'basic' })],
    } : beginner);
    const send = await start(respond);
    const first = await send(request);
    expect((await first.json()).proposal).toEqual(beginner);
    const second = await send({ ...request, startingPoint: 'evidence', goal: 'Хочу обрабатывать файлы', completedLessonIds: ['python-first-program'],
      programFacts: [{ skillId: 'python.arithmetic', independent: 3, transfer: 1, assisted: 0, difficulties: 0, theory: true, historical: false, evidenceIds: ['attempt:0','attempt:1','attempt:2'] }] });
    const body = await second.json();
    expect(second.status).toBe(200); expect(body.providerKind).toBe('local');
    expect(body.proposal.steps.map(step => step.skillId)).toEqual(['python.arithmetic','python.variables']);
    expect(body.proposal.steps[1].practiceCount).toBe(4);
    expect(body.proposal.targetSkillId).toBe('python.files');
    expect(body.proposal.steps.some(step => step.skillId === 'python.files')).toBe(false);
    expect(respond.mock.calls[0][0].programSkills).toEqual(skills.map(({ id, title, prerequisites, availability, lessonId }) => ({ id, title, prerequisites, availability, lessonId })));
  });
  it('rejects unsupported/preparing/foreign IDs, fabricated evidence, mastery claims through fields and wrong dependencies', async () => {
    for (const output of [
      { ...beginner, steps: [step('python.files')] }, { ...beginner, steps: [step('python.variables')] },
      { ...beginner, steps: [step('javascript.variables')] }, { ...beginner, passed: true },
      { ...beginner, steps: [step('python.print', { evidenceIds: ['attempt:404'] })] },
      { ...beginner, steps: [step('python.print', { difficulty: 'transfer' })] },
    ]) {
      const send = await start(async () => output);
      expect((await send(request)).status).toBe(502);
    }
  });
  it('requires consent and valid minimal program facts before invoking a provider; never forwards hidden profile fields', async () => {
    const respond = vi.fn(async () => beginner), send = await start(respond);
    expect((await send({ ...request, consent: false })).status).toBe(400);
    expect((await send({ ...request, programFacts: [{ skillId: 'unknown' }] })).status).toBe(400);
    expect((await send({ ...request, previousProgram: { unsafe: true } })).status).toBe(400);
    expect(respond).not.toHaveBeenCalled();
    expect((await send({ ...request, profile: { private: 'not sent' }, endpoint: 'http://evil.invalid' })).status).toBe(200);
    const context = respond.mock.calls[0][0];
    expect(context.profile).toBeUndefined(); expect(context.endpoint).toBeUndefined(); expect(context.goal).toBeUndefined();
    expect(context.exercise).toBeUndefined(); expect(context.programFacts).toEqual([]);
  });
  it('uses the actual cloud adapter transport contract for programs without an API request', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, json: async () => ({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(beginner) }] }] }) }));
    const provider = new OpenAIProvider({ apiKey: 'placeholder', model: 'user-selected', fetchImpl });
    expect(await provider.respond({ intent: 'program-plan', programSkills: skills, programFacts: [], startingPoint: 'zero' }, new AbortController().signal)).toEqual(beginner);
    const body = JSON.parse(fetchImpl.mock.calls[0][1].body);
    expect(body.text.format.schema.properties.steps.items.properties.skillId.enum).toEqual(['python.print','python.variables','python.arithmetic']);
    expect(body.store).toBe(false); expect(body.tools).toBeUndefined();
  });
  it('defines one schema for both providers, never hands the model lesson registration or progress-writing tools', () => {
    const specification = providerSpecification({ intent: 'program-plan', programSkills: skills });
    expect(specification.schema.additionalProperties).toBe(false);
    expect(specification.schema.properties.steps.items.properties.skillId.enum).toEqual(['python.print','python.variables','python.arithmetic']);
    expect(specification.schema.properties.steps.items.properties.action.enum).not.toContain('diagnose');
    expect(specification.instructions).toContain('НЕДОВЕРЕННЫЕ');
    expect(specification.instructions).toContain('Самооценка');
    expect(specification.tools).toBeUndefined();
  });
});

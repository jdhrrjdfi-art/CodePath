import { beforeEach, expect, it, vi } from 'vitest';
import { generationEnvelope, generationPending, generationRequest, generationTargetKey, generationTargetsMatch, readGenerationRegistry, writeGenerationRegistry } from './generation-jobs';
import type { GenerationInput, GenerationJob } from './generation-jobs';
import { learningRequest, curriculum } from '../../tests/dynamic-fixtures.mjs';
const storage = vi.hoisted(() => ({ value: undefined as unknown, writes: 0 }));
vi.mock('../storage/database', () => ({
  loadSourceDraft: async () => storage.value,
  saveSourceDraft: async (languageId: string, _id: string, source: string) => { storage.value = { version: 1, languageId, source }; storage.writes++; },
}));
beforeEach(() => { storage.value = undefined; storage.writes = 0; vi.unstubAllGlobals(); });
const input: GenerationInput = { intent: 'curriculum-plan', request: learningRequest as GenerationInput['request'], curriculum: null, nodeId: null, revisionNote: '' };
it('stores job handles in an independent draft record and restores the same identity without changing a legacy profile', async () => {
  const value = await readGenerationRegistry();
  const id = crypto.randomUUID();
  value.jobs.push({ id, serverId: id, session: 'controlled-session', input, target: { kind: 'plan' }, phase: 'generating', createdAt: Date.now() });
  await writeGenerationRegistry(value);
  expect(await readGenerationRegistry()).toEqual(value); expect(storage.writes).toBe(1);
  expect(generationPending(value.jobs[0])).toBe(true);
  expect(generationPending({ ...value.jobs[0], phase: 'cancelling' })).toBe(true);
  expect(generationTargetKey({ kind: 'material', programId: id, nodeId: 'one' })).not.toBe(generationTargetKey({ kind: 'material', programId: id, nodeId: 'two' }));
});
it('deduplicates a pending plan for the same course without blocking a different course', () => {
  const python = { kind: 'plan' as const, requestKey: 'language:python' };
  expect(generationTargetKey(python)).toBe(generationTargetKey({ ...python }));
  expect(generationTargetKey(python)).not.toBe(generationTargetKey({ kind: 'plan', requestKey: 'language:javascript' }));
});
it('matches a legacy pending plan to its subject after reload', () => {
  const id = crypto.randomUUID();
  const job: GenerationJob = { id, serverId: id, session: 'controlled-session', input: { ...input, request: { ...input.request, subject: { kind: 'language', key: 'python', title: 'Python' } } }, target: { kind: 'plan', guided: true }, phase: 'disconnected', createdAt: Date.now() };
  expect(generationTargetsMatch(job, { kind: 'plan', requestKey: 'language:python' })).toBe(true);
  expect(generationTargetsMatch(job, { kind: 'plan', requestKey: 'language:javascript' })).toBe(false);
});
it('restores a subject-specific pending plan key', async () => {
  const value = await readGenerationRegistry(); const id = crypto.randomUUID();
  value.jobs.push({ id, serverId: id, session: 'controlled-session', input, target: { kind: 'plan', requestKey: 'topic:course:computer-science' }, phase: 'disconnected', createdAt: Date.now() });
  await writeGenerationRegistry(value);
  expect((await readGenerationRegistry()).jobs[0].target).toEqual(value.jobs[0].target);
});
it('does not erase or overwrite malformed and future-version job state', async () => {
  storage.value = { version: 1, languageId: 'generation', source: JSON.stringify({ version: 2, owner: crypto.randomUUID(), jobs: [] }) };
  const before = storage.value;
  await expect(readGenerationRegistry()).rejects.toThrow(); expect(storage.value).toBe(before); expect(storage.writes).toBe(0);
});
it('preserves accepted legacy program identifiers when attaching a new material job', async () => {
  const value = await readGenerationRegistry(); const id = crypto.randomUUID();
  value.jobs.push({ id, serverId: id, session: 'controlled-session', input: { ...input, intent: 'curriculum-material', curriculum, nodeId: 'rectangle-area' }, target: { kind: 'material', programId: 'dynamic-legacy', nodeId: 'rectangle-area' }, phase: 'waiting-model', createdAt: Date.now() });
  await writeGenerationRegistry(value); expect((await readGenerationRegistry()).jobs[0].target).toEqual(value.jobs[0].target);
});
it('polling and cancellation never post another generation body or an entire profile', async () => {
  const id = crypto.randomUUID(), owner = crypto.randomUUID();
  const job: GenerationJob = { id, serverId: id, session: 'controlled-session', input, target: { kind: 'plan' }, phase: 'generating', createdAt: 0 };
  const calls: RequestInit[] = [];
  vi.stubGlobal('fetch', async (_url: string, options: RequestInit) => { calls.push(options); return new Response(JSON.stringify({ id, state: 'generating' }), { headers: { 'Content-Type': 'application/json' } }); });
  await generationRequest('GET', job, owner); await generationRequest('DELETE', job, owner);
  expect(calls.map(call => call.method)).toEqual(['GET', 'DELETE']); expect(calls.every(call => call.body === undefined)).toBe(true);
  expect(generationEnvelope(input)).not.toHaveProperty('profile'); expect(generationEnvelope(input)).not.toHaveProperty('code');
});

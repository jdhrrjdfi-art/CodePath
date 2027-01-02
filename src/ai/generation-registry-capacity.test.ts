import { beforeEach, expect, it, vi } from 'vitest';
import { curriculum, learningRequest } from '../../tests/dynamic-fixtures.mjs';
import { generationPending, prepareGenerationAdmission, readGenerationRegistry, writeGenerationRegistry } from './generation-jobs';
import type { GenerationJob, GenerationPhase, GenerationRegistry } from './generation-jobs';

const db = vi.hoisted(() => ({ saved: '', writes: 0 }));
vi.mock('../storage/database', () => ({
  loadSourceDraft: async () => db.saved ? { version: 1, languageId: 'generation', source: db.saved } : undefined,
  saveSourceDraft: async (_language: string, _key: string, source: string) => { db.saved = source; db.writes++; },
}));
beforeEach(() => { db.saved = ''; db.writes = 0; });

function job(phase: GenerationPhase, createdAt: number): GenerationJob {
  const id = crypto.randomUUID();
  const recentMaterials = Array.from({ length: 2 }, (_, n) => ({
    title: 'Previous topic ' + n,
    prompts: Array.from({ length: 15 }, (_, i) => ('Question ' + i + ' ').padEnd(595, 'x')),
    examples: Array.from({ length: 3 }, (_, i) => ('print ' + i + ' ').padEnd(495, 'y')),
    explanations: Array.from({ length: 2 }, (_, i) => ('Explain ' + i + ' ').padEnd(495, 'z')),
  }));
  return { id, serverId: crypto.randomUUID(), phase, createdAt, session: 'fixture-session',
    target: { kind: 'material', programId: 'fixture-course', nodeId: 'rectangle-area' },
    input: { intent: 'curriculum-material', request: learningRequest as GenerationJob['input']['request'],
      curriculum, nodeId: 'rectangle-area', revisionNote: '', recentMaterials } };
}

function registry(jobs: GenerationJob[]): GenerationRegistry {
  return { version: 1, owner: crypto.randomUUID(), jobs };
}

it('admits a new lesson after seven valid long contexts; reload preserves all live handles and newest history', async () => {
  const history = [job('done', 0), job('cancelled', 1), job('failed', 2),
    job('disconnected', 3), job('cancelling', 4), job('saving', 5), job('generating', 6)];
  const before = registry(history);
  await writeGenerationRegistry(before);
  const restored = await readGenerationRegistry(); // includes full wire-schema validation
  const next = job('waiting-model', 7);
  expect(JSON.stringify({ ...restored, jobs: [...restored.jobs, next] }).length).toBeGreaterThan(180_000);
  const admitted = prepareGenerationAdmission(restored, next);
  expect(restored.jobs).toEqual(history); // preflight is side-effect free
  expect(admitted.jobs).toEqual([...history.slice(1), next]);
  await writeGenerationRegistry(admitted);
  const reloaded = await readGenerationRegistry();
  expect(reloaded).toEqual(admitted);
  expect(reloaded.jobs.filter(generationPending)).toEqual([...history.slice(3), next]);
});

it('does not evict a live handle or overwrite the old draft when live work alone is too large', async () => {
  const live = Array.from({ length: 7 }, (_, i) => job('generating', i));
  await writeGenerationRegistry(registry(live));
  const saved = db.saved;
  const value = await readGenerationRegistry();
  const next = job('waiting-model', 8);
  expect(() => prepareGenerationAdmission(value, next)).toThrow(/Лимит/);
  expect(value.jobs).toEqual(live);
  expect(db.saved).toBe(saved);
  expect(db.writes).toBe(1);
});

it('reclaims terminal history when an existing live handle grows, preserving its updated phase and error', async () => {
  const recentFailure = job('failed', 7);
  const old = registry([job('done', 0), ...Array.from({ length: 5 }, (_, i) => job('generating', i+1)), recentFailure]);
  await writeGenerationRegistry(old);
  const r = await readGenerationRegistry();
  const updated = r.jobs[r.jobs.length - 1];
  // Bring the persisted source just over the character budget by updating the current result.
  updated.error = 'x'.repeat(180_001 - JSON.stringify({ ...r, jobs: r.jobs.map(j => j === updated ? { ...j, error: '' } : j) }).length);
  await writeGenerationRegistry(r, updated.id);
  expect(r.jobs.map(j => j.id)).toEqual(old.jobs.slice(1).map(j => j.id));
  expect((await readGenerationRegistry()).jobs.at(-1)).toEqual(updated);
});

it('still enforces the eight-handle cap for small jobs without dropping unresolved cancellations', async () => {
  const jobs = Array.from({ length: 8 }, (_, i) => {
    const value = job('cancelling', i);
    value.input.recentMaterials = [];
    return value;
  });
  const r = registry(jobs);
  await writeGenerationRegistry(r);
  const next = job('waiting-model', 9);
  expect(() => prepareGenerationAdmission(r, next)).toThrow(/Лимит/);
  expect((await readGenerationRegistry()).jobs).toEqual(jobs);
  jobs[7].phase = 'done';
  expect(prepareGenerationAdmission(r, next).jobs).toEqual([...jobs.slice(0, 7), next]);
});

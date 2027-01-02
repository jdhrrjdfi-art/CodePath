import { expect, it, vi } from 'vitest';
import type { GenerationInput, GenerationJob } from '../ai/generation-jobs';
import { learningRequest } from '../../tests/dynamic-fixtures.mjs';
import { admitGenerationJob, cancelGenerationJob } from './generation-context';

vi.mock('./learning-context', () => ({ useLearning: vi.fn() }));

const owner = '11111111-1111-4111-8111-111111111111';
const job: GenerationJob = {
  id: '22222222-2222-4222-8222-222222222222',
  serverId: '22222222-2222-4222-8222-222222222222',
  session: 'fixture-session',
  phase: 'waiting-model',
  createdAt: 0,
  target: { kind: 'plan' },
  input: { intent: 'curriculum-plan', request: learningRequest as GenerationInput["request"], curriculum: null, nodeId: null, revisionNote: '' },
};
const acceptedId = '33333333-3333-4333-8333-333333333333';

it('keeps the server-returned ID after delayed admission so Stop cancels that job', async () => {
  let accepted!: (response: { id: string; state: string }) => void;
  const request = vi.fn(async (method: string, current: GenerationJob) => {
    if (method === 'POST') return new Promise<{ id: string; state: string }>(resolve => { accepted = resolve; });
    return { id: current.serverId, state: 'cancelled' };
  });
  const admission = admitGenerationJob(job, owner, request);
  accepted({ id: acceptedId, state: 'generating' });

  const admitted = await admission;
  expect(admitted.phase).toBe('waiting-model');
  expect(admitted.serverId).toBe(acceptedId);
  expect(await cancelGenerationJob(admitted, owner, request)).toMatchObject({ phase: 'cancelled' });
  expect(request.mock.calls.map(([method, current]) => [method, current.serverId])).toEqual([
    ['POST', job.id], ['DELETE', acceptedId],
  ]);
});

it('disconnects an ambiguous admission without posting a second generation or reporting it stopped', async () => {
  const request = vi.fn().mockRejectedValue(new TypeError('offline'));
  const result = await admitGenerationJob(job, owner, request);
  expect(result).toMatchObject({ serverId: job.id, phase: 'disconnected', error: 'offline' });
  expect(request).toHaveBeenCalledExactlyOnceWith('POST', job, owner);
});

it('keeps cancellation unconfirmed across a dropped connection or an unexpected success response', async () => {
  const request = vi.fn().mockRejectedValueOnce(new TypeError('offline'))
    .mockResolvedValueOnce({ id: job.serverId, state: 'generating' })
    .mockResolvedValueOnce({ id: acceptedId, state: 'cancelled' });
  for (let i = 0; i < 3; i++) expect(await cancelGenerationJob(job, owner, request)).toMatchObject({ phase: 'cancelling' });
  expect(request.mock.calls.map(([method]) => method)).toEqual(['DELETE', 'DELETE', 'DELETE']);
});

it('reports an inaccessible old handle as failure, not confirmed cancellation', async () => {
  const request = vi.fn().mockRejectedValue(Object.assign(new Error('expired fixture'), { status: 404 }));
  expect(await cancelGenerationJob(job, owner, request)).toMatchObject({ phase: 'failed' });
});

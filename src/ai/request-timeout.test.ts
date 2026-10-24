import { expect, test } from 'vitest';
import { tutorClientTimeoutMs } from './request-timeout';

test('all direct AI forms wait beyond their provider server deadline', () => {
  expect(tutorClientTimeoutMs('embedded')).toBe(125000);
  expect(tutorClientTimeoutMs('cloudflare')).toBe(65000);
  expect(tutorClientTimeoutMs('openrouter')).toBe(65000);
  expect(tutorClientTimeoutMs('lmstudio')).toBe(25000);
});

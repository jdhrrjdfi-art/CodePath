import { expect, it } from 'vitest';
import { apiProvider } from './api-provider';

it('recognizes service-specific keys before checking legacy OpenAI keys', () => {
  for (const [prefix, expected] of [
    ['sk-or-v1-', 'openrouter'], ['sk-ant-', 'anthropic'], ['AIza', 'google'],
    ['sk-proj-', 'openai'], ['sk-svcacct-', 'openai'],
  ]) expect(apiProvider(prefix + 'fixture', 'gpt-example')).toBe(expected);
  expect(apiProvider('sk-' + 'fixture', 'gpt-example')).toBe('openai');
});

it('does not guess a destination from a model name or an ambiguous key', () => {
  expect(apiProvider('unknown', 'gpt-example')).toBeNull();
  expect(apiProvider('sk-' + 'fixture', 'some/model')).toBeNull();
  expect(apiProvider('sk-or-v1-invalid key', 'gpt-example')).toBeNull();
});

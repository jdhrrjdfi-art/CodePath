import { expect, it } from 'vitest';
import { codeCompletions, completionPrefix } from './completions';
import { pythonSignature } from './python-intelligence';

it('offers actual Python members, imports and function parameters from the current file', () => {
  const source = 'import math\nnames = []\ndef greet(name, count=1):\n    return name\nnames.';
  expect(codeCompletions('python', '', source, source.length).some(entry => entry.label === 'append')).toBe(true);
  const imported = 'import math\nmath.';
  expect(codeCompletions('python', '', imported, imported.length).some(entry => entry.label === 'sqrt')).toBe(true);
  expect(pythonSignature(source + '\ngreet(', source.length + 7)?.parameters).toEqual(['name', 'count=1']);
});

it('does not offer identifiers found only inside comments or strings', () => {
  const source = '# secret_comment_identifier\ntext = "secret_string_identifier"\nsecret_real_identifier = 1\nsec';
  const labels = codeCompletions('python', 'sec', source, source.length).map(entry => entry.label);
  expect(labels).toContain('secret_real_identifier');
  expect(labels).not.toContain('secret_comment_identifier');
  expect(labels).not.toContain('secret_string_identifier');
});

it('replaces only the current Python member prefix and keeps Unicode identifiers', () => {
  const source = 'имя.upper';
  expect(completionPrefix(source, source.length, 'python')).toEqual({ prefix: 'upper', start: 4 });
  expect(codeCompletions('python', 'им', 'имя = 1\nим', 10).some(entry => entry.label === 'имя')).toBe(true);
});

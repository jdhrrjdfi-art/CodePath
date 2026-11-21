import { expect, it } from 'vitest';
import { lessonBlocks } from './lesson-presentation';

it('separates the reported code/output pair without changing its source or output values', () => {
  const source = 'print("Запрос на Python")';
  expect(lessonBlocks('Ожидаемый вывод:\nЗапрос на Python\n\n' + source, true)).toEqual([
    { kind: 'output', text: 'Запрос на Python\n' }, { kind: 'code', text: source }]);
});
it('preserves significant spaces, blank output lines, code indentation and CRLF', () => {
  const output = '  first\r\n\r\nlast\r\n';
  expect(lessonBlocks('Fix the code\r\n\r\nExpected output:\r\n' + output)).toEqual([
    { kind: 'text', text: 'Fix the code' }, { kind: 'output', text: output }]);
  expect(lessonBlocks('Task\n```python\ndef example():\n    return 1\n```')[1].text).toBe('def example():\n    return 1');
});
it('extracts inline quoted print source, leaving unknown or conceptual questions intact', () => {
  expect(lessonBlocks('Что выведет код? print("Hello")')).toEqual([
    { kind: 'text', text: 'Что выведет код?' }, { kind: 'code', text: 'print("Hello")' }]);
  const question = 'What does print() do?';
  expect(lessonBlocks(question)).toEqual([{ kind: 'text', text: question }]);
});
it('separates a live-model question with punctuation after source, preserving question marks inside strings', () => {
  expect(lessonBlocks('Какой будет вывод программы print("Готов?")?')).toEqual([
    { kind: 'text', text: 'Какой будет вывод программы?' }, { kind: 'code', text: 'print("Готов?")' }]);
});

import { expect, it } from 'vitest';
import { decodePythonTrace, pythonTraceSource, scopedInterfaceCss, screenOutputPassed } from './screen-runtime';
import { interfaceChecks } from '../content/interface-css.mjs';

it('scopes actual interface practice styles and rejects selectors, resources and executable CSS outside the exercise', () => {
  expect(scopedInterfaceCss('.screen-action { border-radius: 16px; }\n.screen-title { font-size: 24px; }', 'screen-123')).toBe('#screen-123 .screen-action{border-radius:16px}\n#screen-123 .screen-title{font-size:24px}');
  for (const css of ['body { font-size: 24px; }','.screen-action, body { font-size: 24px; }','@import "https://example.invalid";','.screen-action { background: url(https://example.invalid); }','.screen-title { font-size: 0px; }','.screen-title { font-size: 24px !important; }','.screen-action { border-radius: expression(alert(1)); }']) expect(() => scopedInterfaceCss(css, 'screen-123')).toThrow();
  expect(() => scopedInterfaceCss('.screen-title{font-size:24px}', 'x}body{')).toThrow();
  expect(scopedInterfaceCss('.screen-block { padding: 24px; grid-column: auto; } .screen-title {color:var(--accent); font-weight:600;}', 'screen-123')).toContain('#screen-123 .screen-block{padding:24px;grid-column:auto}');
  for (const css of ['.screen-block {position: fixed;}','.screen-title {color:var(--private);}','.screen-block {padding:999px;}']) expect(() => scopedInterfaceCss(css,'screen-123')).toThrow();
  expect(interfaceChecks(['.screen-title|color|var(--accent)','.screen-block-grid|columns|2'])).toHaveLength(2);
  expect(() => interfaceChecks(['body|color|#fff'])).toThrow();
  expect(() => interfaceChecks(['.screen-block|columns|2'])).toThrow();
});

it('accepts only a real successful exact stdout result for screen tests', () => {
  const result = { status: 'success' as const, stdout: 'Привет!\n', stderr: '', durationMs: 1 };
  expect(screenOutputPassed(result, ['Привет!'])).toBe(true);
  expect(screenOutputPassed({ ...result, stdout: 'Привет!' }, ['Привет!'])).toBe(false);
  expect(screenOutputPassed({ ...result, status: 'error' }, ['Привет!'])).toBe(false);
});

it('checks bounded trace states without replacing failed execution with invented variables', () => {
  const trace = { steps: [{ line: 1, event: 'line', variables: [] }, { line: 2, event: 'return', variables: [{ name: 'value', type: 'int', value: '3', objectId: '128', children: [] }] }], truncated: false, error: null };
  const execution = { status: 'success' as const, stdout: '3\n__trace__' + JSON.stringify(trace) + '\n', stderr: '', durationMs: 1 };
  expect(decodePythonTrace(execution, '__trace__', 2)).toEqual({ ...trace, stdout: '3\n' });
  expect(() => decodePythonTrace({ ...execution, status: 'timeout' }, '__trace__', 2)).toThrow();
  expect(() => decodePythonTrace(execution, '__trace__', 1)).toThrow();
  expect(() => decodePythonTrace({ ...execution, stdout: '__trace__{}' }, '__trace__', 2)).toThrow();
  expect(pythonTraceSource('print("a\\nb")', '__trace__')).toContain('exec(compile(__cp_source');
});

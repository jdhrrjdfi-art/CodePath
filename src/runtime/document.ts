import type { CodeFiles, LessonTest, RuntimeReport } from '../domain/types';

function serialize(value: unknown) {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}
export function buildDocument(files: CodeFiles, tests: LessonTest[], runId: string, nonce: string) {
  const payload = serialize({ files, tests, runId });
  return `<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}' 'unsafe-eval'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'; font-src 'none'; media-src 'none'; frame-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"></head><body><script nonce="${nonce}">
(() => {
  'use strict';
  const { files, tests, runId } = ${payload};
  const send = window.parent.postMessage.bind(window.parent);
  const post = (kind, extra = {}) => send({ channel: 'codepath-runtime', runId, kind, ...extra }, '*');
  const stringify = (value) => {
    try { return typeof value === 'string' ? value : JSON.stringify(value) ?? String(value); }
    catch { return '[Не удалось отобразить значение]'; }
  };
  let logs = 0;
  for (const level of ['log', 'info', 'warn', 'error']) {
    console[level] = (...values) => {
      if (logs++ < 100) post('console', { level: level === 'info' ? 'log' : level, message: values.map(stringify).join(' ').slice(0, 2000) });
    };
  }
  window.addEventListener('error', (event) => post('error', { message: event.message }));
  window.addEventListener('unhandledrejection', (event) => post('error', { message: String(event.reason) }));
  document.body.innerHTML = files.html;
  const style = document.createElement('style');
  style.textContent = files.css;
  document.head.appendChild(style);
  document.addEventListener('click', (event) => {
    if (event.target instanceof Element && event.target.closest('a')) event.preventDefault();
  }, true);
  try { new Function(files.javascript)(); }
  catch (error) { post('error', { message: error instanceof Error ? error.message : String(error) }); }
  post('ready');
  if (!tests.length) return;
  setTimeout(() => {
    const results = tests.map((test) => {
      try {
        for (const action of test.actions ?? []) {
          const target = document.querySelector(action.selector);
          if (!target) throw new Error('Не найден элемент ' + action.selector);
          if (action.kind === 'input') {
            target.value = action.value ?? '';
            target.dispatchEvent(new Event('input', { bubbles: true }));
            target.dispatchEvent(new Event('change', { bubbles: true }));
          } else {
            for (let index = 0; index < (action.times ?? 1); index++) target.click();
          }
        }
        const element = document.querySelector(test.selector);
        let passed = false;
        if (test.kind === 'count') passed = document.querySelectorAll(test.selector).length === Number(test.expected);
        else if (element) {
          if (test.kind === 'exists') passed = true;
          if (test.kind === 'text') passed = new RegExp(test.expected, 'su').test(element.textContent.trim());
          if (test.kind === 'attribute') passed = element.getAttribute(test.property) === test.expected;
          if (test.kind === 'style') passed = getComputedStyle(element).getPropertyValue(test.property).trim() === test.expected;
        }
        return { id: test.id, passed, message: passed ? test.label : test.feedback };
      } catch { return { id: test.id, passed: false, message: test.feedback }; }
    });
    post('results', { results });
  }, 100);
})();
</script></body></html>`;
}
export function isRuntimeReport(data: unknown, runId: string): data is RuntimeReport {
  if (!data || typeof data !== 'object') return false;
  const report = data as Partial<RuntimeReport>;
  if (report.channel !== 'codepath-runtime' || report.runId !== runId) return false;
  if (!['ready', 'console', 'error', 'results'].includes(report.kind ?? '')) return false;
  if ((report.kind === 'console' || report.kind === 'error') && typeof report.message !== 'string') return false;
  if (report.kind === 'results') return Array.isArray(report.results) && report.results.every((result) => result && typeof result.id === 'string' && typeof result.passed === 'boolean' && typeof result.message === 'string');
  return true;
}

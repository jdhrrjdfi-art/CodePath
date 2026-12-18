import { workspaceDirectory } from '../workspace-paths.mjs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';
import { EmbeddedProvider } from '../../server/embedded-provider.mjs';
import { createTutorServer } from '../../server/app.mjs';
import { loadLocalPythonCheck } from '../../server/local-lesson-check.mjs';

if (!process.argv.includes('--run-local-model')) throw new Error('Explicit --run-local-model required. Only the owned local model and a fresh synthetic browser are used.');
const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const directory = path.resolve(workspaceDirectory(project, 'resources'), 'live-learning-' + new Date().toISOString().replace(/[:.]/g, '-'));
await mkdir(directory);
const report = { at: new Date().toISOString(), synthetic: true, cloudRequests: 0, passed: false, aiRequests: 0, phases: [], replay: [], modelOutputs: [] };
const provider = new EmbeddedProvider({ resourceRoot: path.resolve(workspaceDirectory(project, 'resources'), 'windows-qwen3-4b-q4km-vulkan') });
const respond = provider.respond.bind(provider);
provider.respond = async (context, signal) => { report.aiRequests++; const start = performance.now(); const output = await respond(context, signal); report.modelOutputs.push({ intent: context.intent, durationMs: Math.round(performance.now() - start), output }); return output; };
const server = createTutorServer({ provider, jobOptions:{loadLocalPythonCheck} });
let browser, page;
async function stored(page) { return page.evaluate(async () => (await import('/src/storage/database.ts')).loadProfile()); }
async function write(page, source) {
  const editor = page.getByRole('textbox', { name: 'Редактор python', exact: true });
  await editor.focus(); await editor.press('ControlOrMeta+A');
  await editor.evaluate((element, text) => { const data = new DataTransfer(); data.setData('text/plain', text); element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); }, source);
}
try {
  await provider.status(); await provider.initialization; report.provider = await provider.status();
  if (!report.provider.available || report.provider.computeBackend !== 'vulkan') throw new Error('The verified Vulkan backend is unavailable');
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.route(/\/api\/tutor(?:\/status|\/jobs\/[a-f0-9-]+)?$/, async route => {
    const response = await route.fetch({ url: base + new URL(route.request().url()).pathname }); await route.fulfill({ response });
  });
  page = await context.newPage();
  page.on('response', async response => {
    if (response.url().includes('/api/tutor/jobs/') && response.ok()) try { const body = await response.json(); if (body.state && !report.phases.includes(body.state)) report.phases.push(body.state); } catch {}
  });
  await page.goto('http://127.0.0.1:5173/');
  await page.getByRole('checkbox', { name: 'Python', exact: true }).check(); await page.getByRole('button', { name: 'Продолжить', exact: true }).click(); await page.getByRole('button', { name: 'Завершить настройку', exact: true }).click();
  await page.getByRole('navigation', { name: 'Основная навигация', exact: true }).getByRole('link', { name: 'Мой путь', exact: true }).click();
  await page.getByRole('navigation', { name: 'Основная навигация', exact: true }).getByRole('link', { name: 'Прогресс', exact: true }).click(); await expect(page).toHaveURL(/#\/progress$/);
  await page.getByRole('link', { name: 'Настройки', exact: true }).filter({ visible: true }).click();
  await page.getByRole('button', { name: 'Включить светлую тему', exact: true }).click();
  await page.goto('http://127.0.0.1:5173/#/studio');
  await page.getByRole('combobox', { name: 'Что изучать', exact: true }).selectOption('language:python');
  await page.getByLabel('Зачем тебе это? Необязательно', { exact: true }).fill('Знаком с print, переменными, умножением и функциями. Хочу практиковать расчёт площади прямоугольника по двум целым параметрам.');
  await page.getByRole('combobox', { name: 'Знакомство с темой', exact: true }).selectOption('familiar');
  await page.getByRole('checkbox', { name: /Разрешаю ИИ-обработку/ }).check();
  const planStarted = page.waitForResponse(response => response.request().method() === 'POST' && response.url().includes('/api/tutor/jobs/'));
  await page.getByRole('button', { name: 'Создать программу с ИИ', exact: true }).click(); await planStarted;
  await page.goto('http://127.0.0.1:5173/#/progress'); await page.reload();
  await expect.poll(async () => Object.keys((await stored(page))?.dynamicLearning?.programs ?? {}).length, { timeout: 90000 }).toBe(1);
  await expect(page).toHaveURL(/#\/progress$/);
  await page.goto('http://127.0.0.1:5173/#/studio'); await page.getByRole('link', { name: 'Открыть программу', exact: true }).click();
  let profile = await stored(page); const program = Object.values(profile.dynamicLearning.programs)[0];
  report.actualPlan = program.proposal;
  const nodeIndex = program.proposal.nodes.findIndex(node => node.prerequisites.length === 0); const nodeId = program.proposal.nodes[nodeIndex].id;
  await page.getByLabel('Тема ' + (nodeIndex + 1), { exact: true }).fill('Площадь прямоугольника');
  await page.getByLabel('Чему учиться', { exact: false }).nth(nodeIndex).fill('Создать числовую функцию, которая получает две целые стороны и возвращает их произведение. Предварительно знаком с функциями, return и умножением.');
  await page.getByRole('button', { name: 'Принять программу', exact: true }).click();
  await page.locator('.dynamic-nodes > li').nth(nodeIndex).getByRole('link', { name: 'Открыть тему', exact: true }).click();
  const topicUrl = page.url(); const materialStarted = page.waitForResponse(response => response.request().method() === 'POST' && response.url().includes('/api/tutor/jobs/'));
  await page.getByRole('button', { name: 'Создать материал с ИИ', exact: true }).click(); await materialStarted;
  await page.goto('http://127.0.0.1:5173/#/progress'); await page.reload();
  const deadline = Date.now() + 150000;
  while (!Object.keys((await stored(page))?.dynamicLearning?.materials ?? {}).length) {
    const registry = await page.evaluate(async () => { const draft = await (await import('/src/storage/database.ts')).loadSourceDraft('generation', 'jobs-v1'); return draft ? JSON.parse(draft.source) : null; });
    const job = registry?.jobs.at(-1);
    if (job && ['failed', 'disconnected', 'cancelled'].includes(job.phase)) throw new Error('Material job ' + job.phase + ': ' + job.error);
    if (Date.now() > deadline) throw new Error('Material was not saved before the explicit browser deadline');
    await page.waitForTimeout(250);
  }
  await expect(page).toHaveURL(/#\/progress$/); await page.goto(topicUrl);
  profile = await stored(page); const generated = Object.values(profile.dynamicLearning.materials)[0]; const content = generated.content;
  if (!generated.validation || content.practice.kind !== 'python-formula-v1') throw new Error('Actual generated practice unavailable or not verified; no editor readiness claim');
  await expect(page.getByRole('textbox', { name: 'Редактор python', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Открыть вопрос в теории', exact: true }).click();
  await page.getByRole('radio').nth(content.question.answer).check(); await page.getByRole('button', { name: 'Проверить понимание', exact: true }).click(); await page.getByRole('button', { name: 'К практике', exact: true }).click();
  const spec = content.practice; const expression = spec.reference.split('\n')[1].trim().slice('return '.length);
  const cases = await page.evaluate(async spec => (await import('/src/content/dynamic-contract.mjs')).formulaCases(spec), spec);
  const alternative = 'def solve(' + spec.parameters.join(', ') + '):\n    calculated = ' + expression + '\n    return calculated';
  await write(page, alternative + '\nprint(solve(' + cases[1].input.join(', ') + '))');
  await page.getByRole('button', { name: 'Запустить', exact: true }).click(); await expect(page.locator('.dynamic-result pre').first()).toHaveText(String(cases[1].expected) + '\n', { timeout: 30000 });
  await write(page, 'def solve(' + spec.parameters.join(', ') + '):\n    return ' + (cases[0].expected >= 1000000000 ? cases[0].expected - 1 : cases[0].expected + 1));
  await page.getByRole('button', { name: 'Проверить', exact: true }).click(); await expect(page.getByText('Функция вернула другое значение.', { exact: false })).toBeVisible({ timeout: 30000 });
  await write(page, alternative); await page.getByRole('button', { name: 'Проверить', exact: true }).click(); await expect(page.locator('.test-success')).toBeVisible({ timeout: 30000 });
  await page.screenshot({ path: path.join(directory, 'desktop.png'), fullPage: true });
  await page.goto('http://127.0.0.1:5173/#/playground/python'); await write(page, 'print("ordinary sandbox works")');
  await page.getByRole('button', { name: 'Запустить', exact: true }).click(); await expect(page.getByText('ordinary sandbox works', { exact: true })).toBeVisible({ timeout: 30000 });
  await page.setViewportSize({ width: 390, height: 844 }); await page.goto(topicUrl); await page.reload(); await page.getByRole('button', { name: 'Мой код', exact: true }).click(); await expect(page.locator('.monaco-editor')).toContainText('calculated =');
  await page.screenshot({ path: path.join(directory, 'mobile-code.png'), fullPage: true });
  await page.getByRole('button', { name: 'Результат', exact: true }).click(); await expect(page.locator('.test-success')).toBeVisible();
  await page.screenshot({ path: path.join(directory, 'mobile-result.png'), fullPage: true });
  await page.getByRole('navigation', { name: 'Мобильная навигация', exact: true }).getByRole('link', { name: 'Прогресс', exact: true }).click(); await expect(page).toHaveURL(/#\/progress$/);
  const final = await stored(page); const attempts = final.dynamicLearning.programs[program.id].progress[nodeId].attempts;
  expect(attempts.map(attempt => attempt.check.passed)).toEqual([false, true]); expect(final.completed).toEqual({}); expect(final.attempts).toEqual([]); expect(report.aiRequests).toBe(2);
  report.actualMaterial = content; report.pythonValidation = generated.validation; report.attempts = attempts;
  for (const option of ['--cpu-report', '--gpu-report']) if (process.argv.includes(option)) {
    const filename = process.argv[process.argv.indexOf(option) + 1]; const previous = JSON.parse(await readFile(filename, 'utf8'));
    if (!previous.synthetic) throw new Error('Only synthetic model reports may be replayed');
    for (const sample of previous.samples.filter(sample => sample.intent === 'curriculum-material' && sample.passed)) {
      const verified = await page.evaluate(async content => {
        const runtime = await import('/src/learning/dynamic-runtime.ts'); const contracts = await import('/src/content/dynamic-contract.mjs'); const signal = AbortSignal.timeout(120000); const start = performance.now();
        const receipt = await runtime.preflightMaterial(content, true, { signal }); const spec = content.practice;
        if (spec.kind !== 'python-formula-v1') return { receipt, practice: 'unavailable' };
        const expression = spec.reference.split('\n')[1].trim().slice('return '.length);
        const alternative = 'def solve(' + spec.parameters.join(', ') + '):\n    value = ' + expression + '\n    return value';
        const correct = await runtime.checkFormula(alternative, spec, { signal }); const syntax = await runtime.checkFormula('def solve(:', spec, { signal });
        return { durationMs: Math.round(performance.now() - start), receipt, correct, syntax, independentQuestion: contracts.isComputedQuestion(content) };
      }, sample.result.content);
      expect(verified.receipt).toMatchObject({ referencePassed: true, negativeRejected: true }); expect(verified.correct?.passed).toBe(true); expect(verified.syntax?.passed).toBe(false); expect(verified.syntax?.error).toContain('SyntaxError');
      report.replay.push({ source: option, round: sample.round ?? null, ...verified });
    }
  }
  report.passed = true; report.note = 'Real owned Vulkan model, original plan and material through persistent jobs; user-visible title/outcome of one proposed topic explicitly edited before acceptance to target the supported numeric contract. Real browser Python, no cloud or user profile. Replays do not issue model requests. Not a general pedagogy or source fact-check audit.';
} catch (error) { report.error = error.message; if (page) report.localJobs = await page.evaluate(async () => { const draft = await (await import('/src/storage/database.ts')).loadSourceDraft('generation', 'jobs-v1'); return draft ? JSON.parse(draft.source).jobs.map(({ id, target, phase, error }) => ({ id, target, phase, error })) : []; }).catch(() => []); if (page) await page.screenshot({ path: path.join(directory, 'failure.png'), fullPage: true }).catch(() => {}); }
finally {
  if (browser) await browser.close(); provider.dispose(); server.closeAllConnections(); if (server.listening) await new Promise(resolve => server.close(resolve));
  await writeFile(path.join(directory, 'LIVE_LEARNING.json'), JSON.stringify(report, null, 2), { flag: 'wx' }); console.log(JSON.stringify({ directory, passed: report.passed, aiRequests: report.aiRequests, replay: report.replay.length, error: report.error ?? null }));
  if (!report.passed) process.exitCode = 1;
}

import { workspaceDirectory } from '../workspace-paths.mjs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { EmbeddedProvider } from '../../server/embedded-provider.mjs';
import { createTutorServer } from '../../server/app.mjs';

const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
if (!process.argv.includes('--run-local-model')) throw new Error('Explicit --run-local-model required. No downloads or cloud requests are performed.');
const resources = process.env.CODEPATH_MODEL_RESOURCES || path.resolve(workspaceDirectory(project, 'resources'), 'windows-qwen3-4b-q4km');
const directory = path.resolve(workspaceDirectory(project, 'resources'), 'verification-' + new Date().toISOString().replace(/[:.]/g, '-'));
await mkdir(directory);
const report = { at: new Date().toISOString(), synthetic: true, provider: 'embedded', cloudRequests: 0, resources, profile: 'no-repack-small-batch', startupMs: null, status: null, samples: [], modelOutputs: [], inferenceUsage: [], qualityParityVerified: false };
const provider = new EmbeddedProvider({ resourceRoot: resources,
  fetchImpl: async (url, options) => {
    const response = await fetch(url, options);
    if (options.method === 'POST' && response.ok) { const payload = await response.clone().json(); report.inferenceUsage.push({ usage: payload.usage ?? null, timings: payload.timings ?? null }); }
    return response;
  },
});
const respond = provider.respond.bind(provider);
provider.respond = async (context, signal) => { const output = await respond(context, signal); report.modelOutputs.push({ intent: context.intent, output }); return output; };
const server = createTutorServer({ provider });
let base, session;
async function send(body) {
  console.log('Local smoke request: ' + body.intent);
  const start = performance.now();
  const response = await fetch(base + '/api/tutor', { method: 'POST', headers: { Origin: 'http://127.0.0.1:5173', 'Content-Type': 'application/json', 'X-CodePath-Session': session }, body: JSON.stringify(body), signal: AbortSignal.timeout(130000) });
  const result = await response.json();
  report.samples.push({ intent: body.intent, durationMs: Math.round(performance.now() - start), status: response.status, passed: response.ok, result });
  console.log('Local smoke result: ' + body.intent + ' HTTP ' + response.status);
  return response.ok ? result : null;
}
try {
  const start = performance.now();
  await provider.status(); await provider.initialization;
  report.startupMs = Math.round(performance.now() - start); report.status = await provider.status();
  if (!report.status.available) throw new Error('Verified embedded model did not become available');
  report.provenance = JSON.parse(await readFile(path.join(resources, 'PROVENANCE.json'), 'utf8'));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  base = 'http://127.0.0.1:' + server.address().port;
  session = (await (await fetch(base + '/api/tutor/status')).json()).session;
  await send({ intent: 'help', consent: true, question: 'Объясни коротко, почему print(15 / 6 / 2) не равно одному делению 15 на 6. Не давай готовый ответ упражнения.', languageId: 'python', completedLessonIds: [], facts: [], solutionRequested: false,
    exercise: { lessonId: 'python-arithmetic', exerciseId: 'synthetic-smoke', task: 'Разделить 15 на 6 один раз.', code: 'print(15 / 6 / 2)', stdout: '1.25', error: '', helpLevel: 0, solutionViewed: false, checks: [{ id: 'operation', passed: false, message: 'Выполнено дополнительное деление.' }] } });
  const request = { subject: { kind: 'language', key: 'python', title: 'Python' }, goal: 'Понимать расчёт площади прямоугольника. Знаком с print, переменными, умножением и функциями, хочу практиковаться.', level: 'familiar', style: 'examples', locale: 'ru' };
  const envelope = { intent: 'curriculum-plan', consent: true, question: 'Предложи короткую персональную программу по моей цели.', languageId: 'dynamic', completedLessonIds: [], learningRequest: request, curriculum: null, nodeId: null, revisionNote: '' };
  const proposal = await send(envelope);
  if (proposal) {
    const node = proposal.content.nodes.at(-1);
    report.materialTopic = node ? { id: node.id, title: node.title, prerequisites: node.prerequisites, scope: 'API smoke of the last proposed topic, not evidence of prerequisite completion' } : null;
    if (node) await send({ ...envelope, intent: 'curriculum-material', question: 'Объясни эту тему и предложи подходящую практику.', curriculum: proposal.content, nodeId: node.id, lessonFormat: 'activities-v1' });
  }
  report.passed = report.samples.length === 3 && report.samples.every(sample => sample.passed);
  report.note = 'Real local HTTP responses, not a quality benchmark. Generated practice still needs independent browser Python preflight before publication.';
} catch (error) { report.passed = false; report.error = error.message; }
finally {
  if (process.platform === 'win32' && provider.child?.pid) {
    const memory = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '$process=Get-Process -Id ' + provider.child.pid + ';@{workingSetBytes=$process.WorkingSet64;peakWorkingSetBytes=$process.PeakWorkingSet64;privateBytes=$process.PrivateMemorySize64}|ConvertTo-Json -Compress'], { windowsHide: true, encoding: 'utf8', timeout: 10000 });
    try { report.memory = JSON.parse(memory.stdout); } catch { report.memory = null; }
  }
  provider.dispose(); server.closeAllConnections();
  if (server.listening) await new Promise(resolve => server.close(resolve));
  await writeFile(path.join(directory, 'LIVE_MODEL_REPORT.json'), JSON.stringify(report, null, 2), { flag: 'wx' });
  console.log(JSON.stringify({ directory, passed: report.passed, samples: report.samples.map(({ intent, status, durationMs }) => ({ intent, status, durationMs })), error: report.error ?? null }, null, 2));
  if (!report.passed) process.exitCode = 1;
}

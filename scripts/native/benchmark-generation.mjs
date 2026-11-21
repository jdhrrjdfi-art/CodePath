import { workspaceDirectory } from '../workspace-paths.mjs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { createConnection } from 'node:net';
import { fileURLToPath } from 'node:url';
import { EmbeddedProvider } from '../../server/embedded-provider.mjs';
import { createTutorServer } from '../../server/app.mjs';

if (!process.argv.includes('--run-local-model') || !process.argv.includes('--baseline')) throw new Error('Explicit --run-local-model --baseline <synthetic CPU report> required. No downloads or cloud requests.');
const baselinePath = process.argv[process.argv.indexOf('--baseline') + 1];
const baseline = JSON.parse(await readFile(baselinePath, 'utf8'));
if (!baseline.synthetic || !baseline.passed) throw new Error('Use a successful synthetic baseline, never a user profile');
const previousPlan = baseline.samples.find(sample => sample.intent === 'curriculum-plan' && sample.passed)?.result.content;
if (!previousPlan) throw new Error('Baseline plan unavailable');
await Promise.all([5173,8787].map(port=>new Promise((resolve,reject)=>{
  const socket=createConnection({host:'127.0.0.1',port});
  const finish=error=>{socket.destroy();if(error)reject(error);else resolve();};
  socket.setTimeout(3500,()=>finish(new Error('Cannot confirm that CodePath is stopped')));
  socket.once('connect',()=>finish(new Error('Stop CodePath before this isolated benchmark')));
  socket.once('error',error=>finish(error.code==='ECONNREFUSED'?null:error));
})));
const processes=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',
  "if(Get-Process -Name llama-server,cs2 -ErrorAction SilentlyContinue){exit 1}; if(Get-Process -Name ollama -ErrorAction SilentlyContinue){'ollama'}"],
  {windowsHide:true,timeout:10000,encoding:'utf8'});
if(processes.status!==0)throw new Error('A model or game is active, or process state could not be checked');
if(processes.stdout.trim()==='ollama'){
  const response=await fetch('http://127.0.0.1:11434/api/ps',{signal:AbortSignal.timeout(4000)});
  if(!response.ok||(await response.json()).models.length)throw new Error('An Ollama model is already active');
}
const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const backend = process.argv.includes('--cpu') ? 'cpu' : 'vulkan';
const resources = path.resolve(workspaceDirectory(project, 'resources'), 'windows-qwen3-4b-q4km' + (backend === 'vulkan' ? '-vulkan' : ''));
const directory = path.resolve(workspaceDirectory(project, 'resources'), 'generation-benchmark-' + new Date().toISOString().replace(/[:.]/g, '-'));
await mkdir(directory);
const report = { at: new Date().toISOString(), synthetic: true, cloudRequests: 0, backend, resources, baseline: baselinePath, startupMs: null, samples: [], inferenceUsage: [], memory: [], deviceProof: [], qualityParityVerified: false };
const provider = new EmbeddedProvider({ resourceRoot: resources,
  spawnProcess: (executable, args, options) => {
    const child = spawn(executable, [...args.filter(argument => argument !== '--log-disable'), '--verbose'], { ...options, stdio: ['ignore', 'pipe', 'pipe'] });
    let remaining = '', consumed = 0;
    const capture = chunk => {
      consumed += chunk.length; if (consumed > 128000) return;
      const lines = (remaining + chunk.toString('utf8')).split(/\r?\n/); remaining = lines.pop();
      for (const line of lines) if (/ggml_vulkan:.*(?:AMD|device)|using device Vulkan|offload.*layers|Vulkan.*buffer size/.test(line)) report.deviceProof.push(line.trim());
    };
    child.stderr.on('data', capture); child.stdout.on('data', capture);
    return child;
  },
  fetchImpl: async (url, options) => {
    const response = await fetch(url, options);
    if (options.method === 'POST' && response.ok) { const payload = await response.clone().json(); report.inferenceUsage.push({ usage: payload.usage ?? null, timings: payload.timings ?? null }); }
    return response;
  },
});
function memory(stage) {
  const processId = provider.child?.pid;
  if (!Number.isSafeInteger(processId)) return;
  const command = '$process=Get-Process -Id ' + processId + ';$gpu=@(Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUProcessMemory -ErrorAction SilentlyContinue | Where-Object {$_.Name -like "pid_' + processId + '_*"});@{workingSetBytes=$process.WorkingSet64;peakWorkingSetBytes=$process.PeakWorkingSet64;privateBytes=$process.PrivateMemorySize64;gpuCounterInstances=$gpu.Count;dedicatedVramBytes=($gpu | Measure-Object DedicatedUsage -Sum).Sum;sharedGpuBytes=($gpu | Measure-Object SharedUsage -Sum).Sum}|ConvertTo-Json -Compress';
  const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], { windowsHide: true, timeout: 15000, encoding: 'utf8' });
  try { report.memory.push({ stage, ...JSON.parse(result.stdout) }); } catch { report.memory.push({ stage, unavailable: true }); }
}
const server = createTutorServer({ provider, hourlyLimit: 12, dailyLimit: 30 });
try {
  const started = performance.now(); await provider.prepare();
  report.startupMs = Math.round(performance.now() - started); report.status = await provider.status();
  if (!report.status.available || report.status.computeBackend !== backend) throw new Error('Requested backend did not become available');
  memory('loaded');
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const session = (await (await fetch(base + '/api/tutor/status')).json()).session;
  const learningRequest = { subject: { kind: 'language', key: 'python', title: 'Python' }, goal: 'Понимать расчёт площади прямоугольника. Знаком с print, переменными, умножением и функциями, хочу практиковаться.', level: 'familiar', style: 'examples', locale: 'ru' };
  const envelope = { intent: 'curriculum-plan', consent: true, question: 'Предложи короткую персональную программу по моей цели.', languageId: 'dynamic', completedLessonIds: [], learningRequest, curriculum: null, nodeId: null, revisionNote: '' };
  for (let round = 1; round <= 2; round++) for (const intent of ['curriculum-plan', 'curriculum-material']) {
    const body = intent === 'curriculum-plan' ? envelope : { ...envelope, intent, question: 'Объясни эту тему и предложи подходящую практику.', curriculum: previousPlan, nodeId: previousPlan.nodes.at(-1).id };
    const start = performance.now();
    const response = await fetch(base + '/api/tutor', { method: 'POST', headers: { Origin: 'http://127.0.0.1:5173', 'Content-Type': 'application/json', 'X-CodePath-Session': session }, body: JSON.stringify(body), signal: AbortSignal.timeout(130000) });
    const result = await response.json();
    const sample = { round, intent, durationMs: Math.round(performance.now() - start), status: response.status, passed: response.ok, result, input: body };
    report.samples.push(sample); console.log(JSON.stringify({ round, intent, durationMs: sample.durationMs, status: sample.status, practice: result.content?.practice?.kind ?? null }));
    memory('round-' + round + '-' + intent);
  }
  report.passed = report.samples.length === 4 && report.samples.every(sample => sample.passed) && (backend !== 'vulkan' || report.deviceProof.some(line => /offloaded.*layers/.test(line)));
  report.note = 'Same weights, quantization, context, batch, sampling and task inputs as CPU baseline; model outputs may differ. HTTP/schema checks are not Python preflight or a general pedagogy/quality benchmark. VRAM is sampled per-process Windows GPU counters, not a measured all-time peak.';
} catch (error) { report.passed = false; report.error = error.message; }
finally {
  provider.dispose(); server.closeAllConnections(); if (server.listening) await new Promise(resolve => server.close(resolve));
  try { await provider.whenStopped(); } catch (error) { report.passed = false; report.shutdownError = error.message; }
  await writeFile(path.join(directory, 'BENCHMARK.json'), JSON.stringify(report, null, 2), { flag: 'wx' });
  console.log(JSON.stringify({ directory, passed: report.passed, startupMs: report.startupMs, deviceProof: report.deviceProof }));
  if (!report.passed) process.exitCode = 1;
}

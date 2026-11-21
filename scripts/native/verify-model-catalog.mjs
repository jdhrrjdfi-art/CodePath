import { workspaceDirectory } from '../workspace-paths.mjs';
// Explicit, bounded real inference. This never changes the user's selection,
// profile, API keys or model files, and never calls a cloud provider.
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import candidates from '../../server/model-candidates.json' with { type: 'json' };
import { EmbeddedProvider } from '../../server/embedded-provider.mjs';
import { verifyConnection } from '../../server/connection-check.mjs';
import { correctedMaterial } from '../../server/generated-material.mjs';
import { verifyGeneratedMaterial, materialExecutor } from '../../server/material-execution.mjs';
import { ExecutionProxy } from '../../server/execution-proxy.mjs';
import { dynamicContext, validateGeneratedCurriculum } from '../../src/content/dynamic-contract.mjs';

if (!process.argv.includes('--run-local-model')) throw new Error('Explicit --run-local-model required');
const argument = name => process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined;
const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const root = workspaceDirectory(project, 'resources');
const selected = argument('--model');
const models = candidates.filter(model => model.platform === 'windows-x64' && (!selected || model.id === selected));
if (!models.length) throw new Error('Unknown catalog model');
const report = { at: new Date().toISOString(), synthetic: true, cloudRequests: 0, selectedModelChanged: false, samples: [] };
const reportFile = argument('--report') ?? path.join(root, 'catalog-verification-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json');
await mkdir(path.dirname(reportFile), { recursive: true });
const worker = new ExecutionProxy({ endpoint: process.env.CODEPATH_EXECUTION_ENDPOINT, credential: process.env.CODEPATH_EXECUTION_CREDENTIAL });
// Fail before expensive inference if the actual independent checker is offline.
await worker.catalog();
for (const model of models) {
  const sample = { modelId: model.id, stages: [], passed: false };
  report.samples.push(sample);
  const resourceRoot = ['-cuda', '-vulkan', ''].map(suffix => path.join(root, 'windows-' + model.id + suffix)).find(folder => existsSync(path.join(folder, 'bundle.json')));
  if (!resourceRoot) { sample.error = 'Not installed'; await save(); continue; }
  const provider = new EmbeddedProvider({ resourceRoot });
  const signal = AbortSignal.timeout(180000);
  try {
    let started = performance.now();
    await verifyConnection(provider);
    sample.stages.push({ kind: 'authenticated-response', ms: Math.round(performance.now() - started), passed: true });
    const learningRequest = { subject: { kind: 'language', key: 'python', title: 'Python' }, goal: 'С нуля научиться писать небольшие программы для учёта книг', level: 'beginner', style: 'examples', locale: 'ru' };
    const input = { intent: 'curriculum-plan', planFormat: 'ten-lessons-v1', consent: true, question: 'Создай учебную программу', languageId: 'dynamic', completedLessonIds: [], learningRequest, revisionNote: '', curriculum: null, nodeId: null };
    const planContext = dynamicContext(input);
    started = performance.now();
    const proposal = await provider.respond(planContext, signal);
    sample.planOutput = proposal;
    const curriculum = validateGeneratedCurriculum(proposal, 'ten-lessons-v1');
    sample.stages.push({ kind: 'ten-lesson-plan', ms: Math.round(performance.now() - started), passed: true });
    const node = curriculum.nodes.find(item => item.prerequisites.length === 0);
    if (!node) throw new Error('No initial lesson');
    const context = { ...dynamicContext({ ...input, intent: 'curriculum-material', lessonFormat: 'activities-v2', curriculum, nodeId: node.id }), runtimeLanguage: 'python' };
    started = performance.now();
    const output = await provider.respond(context, signal);
    sample.lessonOutput = output;
    const content = await correctedMaterial(output, context, provider, signal);
    sample.stages.push({ kind: 'five-exercise-forms', ms: Math.round(performance.now() - started), passed: true });
    started = performance.now();
    sample.checkedLesson = await verifyGeneratedMaterial(content, context, provider, materialExecutor(worker, 'generation:' + randomUUID()), signal);
    sample.stages.push({ kind: 'actual-execution-and-negative-tests', ms: Math.round(performance.now() - started), passed: true });
    sample.passed = true;
  } catch (error) { sample.error = error.message; }
  finally { provider.dispose(); await save(); }
}
report.passed = report.samples.length === models.length && report.samples.every(sample => sample.passed);
await save();
console.log('Catalog report: ' + reportFile);
if (!report.passed) process.exitCode = 2;
async function save() {
  await writeFile(reportFile, JSON.stringify(report, null, 2));
  const sample = report.samples.at(-1);
  console.log(JSON.stringify({ modelId: sample?.modelId, stages: sample?.stages, passed: sample?.passed, error: sample?.error }));
}

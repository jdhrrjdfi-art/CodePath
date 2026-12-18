import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, readdir, readFile, realpath } from 'node:fs/promises';
import { createServer } from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { LMStudioProvider, boundedJson } from './local-provider.mjs';
import { providerSpecification, providerContext } from './provider-contract.mjs';
import { generationTokens } from '../src/content/dynamic-contract.mjs';
import { sourceDraftRequest, parseSourceDraft } from './source-draft.mjs';
import candidates from './model-candidates.json' with { type: 'json' };
import vulkanArtifact from './runtime-vulkan-artifact.json' with { type: 'json' };
import cudaArtifact from './runtime-cuda-artifact.json' with { type: 'json' };
import runtimeArtifact from './runtime-artifact.json' with { type: 'json' };

// Qwen3's published non-thinking recipe is used only by the opt-in staged
// producer. Existing generation and connection probes retain their profile.
const nativeSampling=context=>context.classifyPython
  ?{temperature:0,repeat_penalty:1}
  :context.compactCurriculum
  ?{temperature:0.55,repeat_penalty:1.07}
  :context.lessonTransport==='grounded-v1'
  ?{temperature:0.7,top_p:0.8,top_k:20,min_p:0,repeat_penalty:1}
  :{temperature:0.3,repeat_penalty:1};

async function sha256(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}
async function checkEmbeddedBundle(root, catalog, runtimeFiles, verifyContents) {
  const resolved = await realpath(root);
  if ((await lstat(root)).isSymbolicLink()) throw new Error('Invalid resource directory');
  const manifestPath = path.join(resolved, 'bundle.json');
  if ((await lstat(manifestPath)).size > 32000) throw new Error('Invalid bundle manifest');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const candidate = catalog.find(item => item.id === manifest.modelId && item.platform === 'windows-x64');
  if (manifest.version !== 1 || manifest.backend !== 'llama.cpp' || !candidate || !Array.isArray(manifest.files) ||
    manifest.files.length < 4 || manifest.files.length > 40 || Object.keys(manifest).sort().join(',') !== 'backend,files,modelId,version') throw new Error('Invalid bundle manifest');
  const computeBackend = manifest.files.some(file => file?.path === 'runtime/ggml-cuda.dll') ? 'cuda' : manifest.files.some(file => file?.path === 'runtime/ggml-vulkan.dll') ? 'vulkan' : 'cpu';
  runtimeFiles ??= computeBackend === 'cuda' ? cudaArtifact.files : computeBackend === 'vulkan' ? vulkanArtifact.files : runtimeArtifact.files;
  const known = new Set();
  for (const file of manifest.files) {
    if (!file || Object.keys(file).sort().join(',') !== 'bytes,path,sha256' || typeof file.path !== 'string' ||
      !/^(runtime\/[a-zA-Z0-9_.-]+\.(exe|dll)|model\/model\.gguf|licenses\/[a-zA-Z0-9_.-]+\.txt)$/.test(file.path) ||
      file.path.includes('..') || !/^[a-f0-9]{64}$/.test(file.sha256) || !Number.isSafeInteger(file.bytes) || file.bytes <= 0 || known.has(file.path)) throw new Error('Invalid resource entry');
    known.add(file.path);
    if (file.path.startsWith('runtime/')) {
      const approved = runtimeFiles.find(entry => entry.path === file.path);
      if (!approved || approved.bytes !== file.bytes || approved.sha256 !== file.sha256) throw new Error('Unapproved runtime artifact');
    }
    const absolute = path.join(resolved, ...file.path.split('/'));
    const info = await lstat(absolute);
    const canonical = await realpath(absolute);
    if (!info.isFile() || info.isSymbolicLink() || !canonical.startsWith(resolved + path.sep) || info.size !== file.bytes ||
      (verifyContents && await sha256(absolute) !== file.sha256)) throw new Error('Resource integrity check failed');
  }
  if (!known.has('runtime/llama-server.exe') || !known.has('model/model.gguf') || !known.has('licenses/model.txt') || !known.has('licenses/runtime.txt')) throw new Error('Incomplete embedded bundle');
  if ([...known].filter(name => name.startsWith('runtime/')).length !== runtimeFiles.length) throw new Error('Incomplete approved runtime');
  const model = manifest.files.find(file => file.path === 'model/model.gguf');
  if (model.bytes !== candidate.bytes || model.sha256 !== candidate.sha256) throw new Error('Unapproved model artifact');
  const runtimeDirectory = path.join(resolved, 'runtime');
  for (const name of await readdir(runtimeDirectory)) if (!known.has('runtime/' + name)) throw new Error('Unlisted runtime dependency');
  return { root: resolved, executable: path.join(runtimeDirectory, 'llama-server.exe'), model: path.join(resolved, 'model', 'model.gguf'), modelId: candidate.id, computeBackend };
}
export function inspectEmbeddedBundle(root, catalog = candidates, runtimeFiles) {
  return checkEmbeddedBundle(root, catalog, runtimeFiles, false);
}
export function verifyEmbeddedBundle(root, catalog = candidates, runtimeFiles) {
  return checkEmbeddedBundle(root, catalog, runtimeFiles, true);
}
async function reservePort() {
  const reservation = createServer();
  await new Promise((resolve, reject) => { reservation.once('error', reject); reservation.listen(0, '127.0.0.1', resolve); });
  const port = reservation.address().port;
  await new Promise(resolve => reservation.close(resolve));
  return port;
}
export class EmbeddedProvider {
  constructor({ resourceRoot, platform = process.platform, architecture = process.arch, verifyBundle = verifyEmbeddedBundle, spawnProcess = spawn, fetchImpl = fetch, startupTimeoutMs = 60000, idleTimeoutMs = 120000 }) {
    this.kind = 'local';
    this.engine = 'embedded';
    this.resourceRoot = resourceRoot;
    this.platform = platform;
    this.architecture = architecture;
    this.verifyBundle = verifyBundle;
    this.spawnProcess = spawnProcess;
    this.fetchImpl = fetchImpl;
    this.startupTimeoutMs = startupTimeoutMs;
    this.state = !resourceRoot ? 'bundle-missing' : platform !== 'win32' || architecture !== 'x64' ? 'platform-unsupported' : 'model-idle';
    this.idleTimeoutMs = idleTimeoutMs;
    this.active = 0;
    this.pending = 0;
    this.serial = Promise.resolve();
    this.confirmed = false;
    this.stopping = Promise.resolve();
    this.stoppingChild = null;
    this.exitedChild = null;
    this.stopFailed = false;
    this.closed = false;
    this.child = null;
    this.adapter = null;
    this.initialization = null;
    this.abort = new AbortController();
  }
  async initialize() {
    if (this.platform !== 'win32' || this.architecture !== 'x64') { this.state = 'platform-unsupported'; return; }
    if (!this.resourceRoot) { this.state = 'bundle-missing'; return; }
    this.state = 'model-loading';
    try {
      const bundle = await this.verifyBundle(this.resourceRoot);
      this.abort.signal.throwIfAborted();
      this.computeBackend = bundle.computeBackend ?? 'cpu';
      const port = await reservePort();
      this.abort.signal.throwIfAborted();
      const credential = randomUUID() + randomUUID();
      const args = ['--model', bundle.model, '--alias', 'codepath-embedded', '--host', '127.0.0.1', '--port', String(port),
        '--ctx-size', '8192', '--batch-size', '256', '--ubatch-size', '64', '--no-repack', '--parallel', '1', '--threads', '4', '--n-gpu-layers', this.computeBackend === 'cpu' ? '0' : '99', ...(this.computeBackend === 'cpu' ? [] : ['--device', this.computeBackend === 'cuda' ? 'CUDA0' : 'Vulkan0']), '--no-webui', '--offline', '--no-agent', '--log-disable', '--jinja', '--chat-template-kwargs', '{"enable_thinking":false}'];
      const systemRoot = process.env.SystemRoot ?? 'C:\\Windows';
      this.child = this.spawnProcess(bundle.executable, args, {
        cwd: path.dirname(bundle.executable), windowsHide: true, shell: false, stdio: 'ignore',
        env: { SystemRoot: systemRoot, WINDIR: systemRoot, PATH: path.join(systemRoot, 'System32'), LLAMA_API_KEY: credential,
          // Keep discrete Vulkan allocations in device-local memory; UMA keeps its native allocator.
          ...(this.computeBackend === 'vulkan' ? { GGML_VK_DISABLE_HOST_VISIBLE_VIDMEM: '1' } : {}),
        },
      });
      const child = this.child;
      let reachedReady = false;
      this.exitedChild = null;
      child.once('error', () => { if (this.child === child) { this.state = 'engine-failed'; this.adapter = null; } });
      const childEnded = () => {
        if (this.child !== child) return;
        this.exitedChild = child;
        this.adapter = null;
        if (this.closed) return;
        if (!reachedReady) { this.state = 'engine-failed'; return; }
        // The verified worker is gone. Rearm only for the next caller;
        // neither status polling nor the failed inference should launch it.
        clearTimeout(this.idleTimer);
        this.child = null;
        this.initialization = null;
        this.confirmed = false;
        this.state = 'model-idle';
      };
      child.once('exit', childEnded);
      child.once('close', childEnded);
      this.adapter = new LMStudioProvider({ endpoint: 'http://127.0.0.1:' + port, model: 'codepath-embedded', apiKey: credential,
        fetchImpl: this.fetchImpl, statusTimeoutMs: 500, statusCacheMs: 0 });
      const deadline = Date.now() + this.startupTimeoutMs;
      while (!this.closed && this.state === 'model-loading' && Date.now() < deadline) {
        const status = await this.adapter.status();
        if (status.available && !this.closed && this.child === child && this.state === 'model-loading') {
          reachedReady = true;
          this.state = 'model-visible';
          return;
        }
        await new Promise(resolve => setTimeout(resolve, 250));
      }
      if (!this.closed) this.state = 'engine-failed';
      this.stopChild(this.child); this.adapter = null;
    } catch { if (!this.closed) this.state = 'bundle-invalid'; this.stopChild(this.child); this.adapter = null; }
  }
  async status() {
    return { available: !this.closed && (this.state === 'model-idle' || this.state === 'model-visible' && Boolean(this.adapter)), state: this.state, engine: this.engine, connectionVerified: this.confirmed, computeBackend: this.computeBackend ?? null };
  }
  async prepare() {
    if (this.closed) throw new Error('Embedded model stopped');
    clearTimeout(this.idleTimer);
    await this.whenStopped();
    if (this.state === 'model-visible' && this.adapter) { this.armIdle(); return; }
    if (!this.initialization) this.initialization = this.initialize();
    await this.initialization;
    if (this.state !== 'model-visible' || !this.adapter) throw new Error('Embedded model unavailable');
    this.armIdle();
  }
  armIdle() {
    clearTimeout(this.idleTimer);
    if (this.closed || this.active || this.pending || !this.child) return;
    this.idleTimer = setTimeout(() => this.sleep(), this.idleTimeoutMs);
    this.idleTimer.unref?.();
  }
  sleep() {
    if (this.active || this.pending || this.closed) return false;
    if (this.stoppingChild) return true;
    clearTimeout(this.idleTimer);
    const child = this.child; this.child = null; this.adapter = null; this.initialization = null;
    this.state = 'model-idle'; this.stopChild(child, { resumeIdle: true }); return true;
  }
  stopChild(child, { resumeIdle = false } = {}) {
    if (!child || child === this.stoppingChild || child === this.exitedChild || child.exitCode != null || child.signalCode != null) return;
    this.stoppingChild = child;
    this.stopping = new Promise((resolve, reject) => {
      const finish = () => {
        clearTimeout(timer);
        child.removeListener('exit', finish); child.removeListener('close', finish);
        const restoreIdle = resumeIdle && this.stopFailed && !this.closed && this.state === 'engine-failed' && !this.child;
        this.stoppingChild = null; this.stopFailed = false;
        // A slow stop must forbid a second worker only until the old worker exits.
        if (restoreIdle) this.state = 'model-idle';
        resolve();
      };
      const timer = setTimeout(() => reject(new Error('Owned model did not stop')), 5000);
      timer.unref?.(); child.once('exit', finish); child.once('close', finish); child.kill();
    }).catch(() => {
      if (this.stoppingChild === child) {
        this.stopFailed = true;
        if (!this.closed) this.state = 'engine-failed';
      }
    });
  }
  async whenStopped() {
    await this.stopping;
    if (this.stopFailed) throw new Error('Previous owned model has not stopped');
  }
  async respond(context, signal) {
    if (this.pending >= 8) throw new Error('Local model queue is full');
    const previous = this.serial;
    let release; this.serial = new Promise(resolve => { release = resolve; });
    this.pending++; clearTimeout(this.idleTimer);
    try {
      await previous; signal.throwIfAborted(); this.active++;
      try {
        await this.prepare();
        const child = this.child;
        const result = await this.respondReady(context, signal);
        if (this.child === child && this.state === 'model-visible' &&
            (context.intent !== 'connection-check' || result?.nonce === context.nonce)) this.confirmed = true;
        return result;
      }
      finally { this.active--; }
    } finally { this.pending--; release(); this.armIdle(); }
  }
  async respondReady(context, signal) {
    if (this.closed || this.state !== 'model-visible' || !this.adapter) throw new Error('Embedded model unavailable');
    if(context.sourceDraft) {
      const request=sourceDraftRequest(context);
      if(!['cpu','cuda','vulkan'].includes(this.computeBackend))throw new Error('Single source transport unavailable');
      signal.throwIfAborted();
      const post=async(endpoint,body)=>boundedJson(await this.fetchImpl(this.adapter.endpoint+endpoint,{
        method:'POST',headers:this.adapter.headers(),signal,redirect:'manual',body:JSON.stringify(body),
      }));
      const rendered=await post('/apply-template',{messages:[
        {role:'system',content:request.instructions+' Return only source code, without JSON or Markdown.'+(request.grammar?' Use top-level print calls with double-quoted string literals. Put the supplied output messages inside those literals; never return the printed messages as source.':'')},
        {role:'user',content:JSON.stringify(request.data)},
      ],chat_template_kwargs:{enable_thinking:false}});
      if(typeof rendered.prompt!=='string'||!rendered.prompt.trim()||rendered.prompt.length>50000)throw new Error('Invalid embedded prompt');
      signal.throwIfAborted();
      const payload=await post('/completion',{prompt:rendered.prompt,n_predict:512,...nativeSampling(context),
        ...(request.grammar?{grammar:request.grammar}:{}),
        stream:false,cache_prompt:true,response_fields:['content','stop_type','truncated']});
      signal.throwIfAborted();
      if(payload.stop_type!=='eos'||payload.truncated!==false)throw new Error('Incomplete single source output');
      return parseSourceDraft(payload.content,{literalPython:Boolean(request.grammar)});
    }
    // b11753's chat PEG parser can reject schema-constrained Qwen responses.
    // Its native completion endpoint applies the same schema as a sampling grammar.
    if (['cpu', 'cuda', 'vulkan'].includes(this.computeBackend)) {
      const { schema, instructions } = providerSpecification(context);
      // Large bounded-string automata make this runtime's grammar sampling
      // prohibitively slow. Keep the wire shape/enums here; the unchanged
      // independent validators enforce textual bounds/patterns before use.
      const samplingSchema = JSON.parse(JSON.stringify(schema, (key, value) =>
        ['minLength', 'maxLength', 'pattern'].includes(key) ? undefined : value));
      const post = async (endpoint, body) => boundedJson(await this.fetchImpl(this.adapter.endpoint + endpoint, {
        method: 'POST', headers: this.adapter.headers(), signal, redirect: 'manual', body: JSON.stringify(body),
      }));
      // Native grammar constrains tokens but does not tell the model the schema.
      // Supply that shape explicitly so references and task fields have context.
      const rendered = await post('/apply-template', { messages: [{ role: 'system', content: instructions + '\nOutput JSON schema (data describing the required structure):\n' + JSON.stringify(samplingSchema) }, { role: 'user', content: JSON.stringify(providerContext(context)) }], chat_template_kwargs: { enable_thinking: false } });
      if (typeof rendered.prompt !== 'string' || !rendered.prompt.trim() || rendered.prompt.length > 50000) throw new Error('Invalid embedded prompt');
      signal.throwIfAborted();
      const payload = await post('/completion', { prompt: rendered.prompt, json_schema: samplingSchema, n_predict: generationTokens(context),
        ...nativeSampling(context), stream: false, cache_prompt: true, response_fields: ['content', 'stop_type', 'truncated', 'timings'] });
      if (payload.stop_type !== 'eos' || payload.truncated !== false || typeof payload.content !== 'string' || !payload.content.trim() ||
        payload.content.length > (['activities-v1','activities-v2'].includes(context.lessonFormat) ? 24000 : 16000)) throw new Error('Invalid embedded model output');
      return JSON.parse(payload.content);
    }
    return this.adapter.respond(context, signal);
  }
  dispose() {
    clearTimeout(this.idleTimer);
    this.closed = true;
    this.abort.abort();
    const child = this.child;
    this.child = null;
    this.stopChild(child);
    this.adapter = null;
    this.state = 'engine-stopped';
  }
}

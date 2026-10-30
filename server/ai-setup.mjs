import path from 'node:path';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import candidates from './model-candidates.json' with { type: 'json' };
import { EmbeddedProvider, verifyEmbeddedBundle } from './embedded-provider.mjs';
import { prepareWindows } from '../scripts/native/prepare-windows.mjs';
import { tutorConfiguration } from './configuration.mjs';
import { LMStudioProvider, localEndpoint } from './local-provider.mjs';
import { verifyConnection } from './connection-check.mjs';

const models = candidates.filter(item => item.platform === 'windows-x64');
export class AiSetup {
  constructor({ provider, root, settingsFile, verify = verifyEmbeddedBundle, prepare = prepareWindows, configure = tutorConfiguration, externalFactory = options => new LMStudioProvider(options), embeddedFactory = options => new EmbeddedProvider(options), checkConnection = verifyConnection }) {
    Object.assign(this, { current: provider, root, settingsFile, verify, prepare, configure, externalFactory, embeddedFactory, checkConnection });
    this.verified = new WeakSet();
    this.mode = provider?.kind === 'cloud' ? 'api' : provider ? provider.engine === 'embedded' ? 'local' : 'external' : 'none';
    this.external = null;
    this.modelId = 'qwen3-4b-q4km';
    this.paths = new Map(); this.download = null; this.active = 0; this.switching = false;
  }
  get kind() { return this.current?.kind ?? null; }
  get engine() { return this.current?.engine ?? (this.current ? 'openai' : null); }
  async restore() {
    try {
      const saved = JSON.parse(await readFile(this.settingsFile, 'utf8'));
      if (saved.mode === 'none') { this.current?.dispose?.(); this.current = null; this.mode = 'none'; }
      if (saved.mode === 'api') { this.current?.dispose?.(); this.current = null; this.mode = 'api'; }
      if (saved.mode === 'external') {
        this.current?.dispose?.(); this.current = null; this.mode = 'external';
        if (!saved.requiresKey) await this.select(saved, false);
      }
      if (saved.mode === 'local') {
        this.current?.dispose?.(); this.current = null; this.mode = 'local';
        if (models.some(model => model.id === saved.modelId)) await this.select({ mode: 'local', modelId: saved.modelId }, false);
      }
    } catch { /* Existing environment remains usable when no valid saved choice exists. */ }
  }
  async status() {
    if (!this.current) return { available: false, state: 'disabled', engine: null };
    if (this.current.kind === 'cloud' && !this.verified.has(this.current)) return { available: false, state: 'configured', engine: this.engine };
    return { ...(await this.current.status?.() ?? { available: true, state: 'configured' }), engine: this.engine };
  }
  async respond(context, signal) {
    if (!this.current || this.switching) throw new Error('AI is disabled or switching');
    const provider = this.current; this.active++;
    try { return await provider.respond(context, signal); } finally { this.active--; }
  }
  async locate(id) {
    if (this.paths.has(id)) return this.paths.get(id);
    const locations = [path.join(this.root, 'windows-' + id + '-cuda'), path.join(this.root, 'windows-' + id + '-vulkan'), path.join(this.root, 'windows-' + id)];
    for (const root of locations) if (existsSync(path.join(root, 'bundle.json'))) {
      try { const bundle = await this.verify(root); if (bundle.modelId === id) { this.paths.set(id, root); return root; } } catch {}
    }
    return null;
  }
  async catalog() {
    const entries = await Promise.all(models.map(async model => ({ id: model.id, title: model.filename.replace('.gguf', ''), bytes: model.bytes,
      installed: Boolean(await this.locate(model.id)), source: model.source, license: model.license })));
    return { models: entries, mode: this.mode, modelId: this.modelId, engine: this.engine, external: this.external, subscription: { configured: false, available: false }, download: this.publicDownload() };
  }
  publicDownload() { if (!this.download) return null; const { modelId, state, percent } = this.download; return { modelId, state, percent }; }
  startDownload(id) {
    if (!models.some(model => model.id === id)) throw new Error('Unknown model');
    if (this.download && ['downloading', 'verifying'].includes(this.download.state)) throw new Error('Download already active');
    const job = { modelId: id, state: 'downloading', percent: 0, abort: new AbortController() };
    this.download = job;
    job.promise = (async () => {
      try {
        const existing = await this.locate(id);
        const root = existing ?? path.join(this.root, 'windows-' + id);
        if (!existing) await this.prepare({ output: root, allowDownload: true, modelId: id, maxModelBytes: 3000000000,
          signal: job.abort.signal, onProgress: percent => { job.percent = percent; job.state = percent === 100 ? 'verifying' : 'downloading'; } });
        this.paths.set(id, root); job.state = 'installed'; job.percent = 100;
      } catch { job.state = job.abort.signal.aborted ? 'paused' : 'failed'; }
    })();
    return this.publicDownload();
  }
  async pauseDownload() { if (this.download) { this.download.abort.abort(); await this.download.promise; } return this.publicDownload(); }
  async select(input, persist = true) {
    if (this.switching || this.active) throw new Error('Wait for the current request');
    this.switching = true;
    let provider;
    try {
      if (input.mode === 'none') provider = null;
      else if (input.mode === 'external') {
        if (!['lmstudio', 'ollama', 'llamacpp'].includes(input.engine)) throw new Error('Choose a local server');
        const endpoint = localEndpoint(input.endpoint);
        if (typeof input.model !== 'string' || !input.model.trim() || input.model.length > 200 || /[\x00-\x1f\x7f]/.test(input.model)) throw new Error('Choose a local model');
        if (input.apiKey !== undefined && (typeof input.apiKey !== 'string' || input.apiKey.length > 512 || /\s/.test(input.apiKey))) throw new Error('Invalid local key');
        provider = this.externalFactory({ endpoint, model: input.model, engine: input.engine, apiKey: input.apiKey ?? '' });
        if (!(await provider.status()).available) throw new Error('Start the local server and load the selected model');
      }
      else if (input.mode === 'local') {
        if (!models.some(model => model.id === input.modelId)) throw new Error('Unknown model');
        const root = await this.locate(input.modelId);
        if (!root) throw new Error('Download and verify the model first');
        provider = this.mode === 'local' && input.modelId === this.modelId && this.current ? this.current : this.embeddedFactory({ resourceRoot: root });
      } else if (input.mode === 'api') {
        if (!['openrouter', 'cloudflare', 'openai', 'google', 'anthropic', 'compatible'].includes(input.provider) || typeof input.apiKey !== 'string' || !input.apiKey.trim() || input.apiKey.length > 512 || /\s/.test(input.apiKey)) throw new Error('Invalid API settings');
        if (['openai', 'google', 'anthropic', 'compatible'].includes(input.provider) && (input.paidAllowed !== true || typeof input.model !== 'string' || !/^[a-zA-Z0-9._:/-]{1,200}$/.test(input.model))) throw new Error('Choose a model and confirm provider charges');
        const env = { TUTOR_ENABLED: 'true', TUTOR_PROVIDER: input.provider,
          OPENROUTER_API_KEY: input.apiKey, CLOUDFLARE_API_TOKEN: input.apiKey, CLOUDFLARE_ACCOUNT_ID: input.accountId,
          OPENROUTER_MODEL:input.model||undefined,OPENROUTER_PAID_ALLOWED:input.paidAllowed===true?'true':'false',CLOUDFLARE_MODEL:input.model||undefined,
          CLOUDFLARE_WORKERS_FREE_CONFIRMED: input.freeConfirmed === true ? 'true' : 'false', OPENAI_API_KEY: input.apiKey, OPENAI_MODEL: input.model,
          GOOGLE_AI_API_KEY: input.apiKey, GOOGLE_AI_MODEL: input.model, ANTHROPIC_API_KEY: input.apiKey, ANTHROPIC_MODEL: input.model,
          COMPATIBLE_API_KEY: input.apiKey, COMPATIBLE_MODEL: input.model, COMPATIBLE_BASE_URL: input.apiBase };
        provider = this.configure(env).provider;
        if (!provider) throw new Error('Invalid API settings');
      } else throw new Error('Unknown AI mode');
      if (provider && (provider !== this.current || !this.verified.has(provider))) {
        await this.checkConnection(provider);
        this.verified.add(provider);
      }
      if (persist) {
        await mkdir(path.dirname(this.settingsFile), { recursive: true });
        const temporary = this.settingsFile + '.' + randomUUID();
        await writeFile(temporary, JSON.stringify({ mode: input.mode, ...(input.mode === 'local' ? { modelId: input.modelId } : {}), ...(input.mode === 'external' ? { engine: input.engine, endpoint: provider.endpoint ?? localEndpoint(input.endpoint), model: input.model, requiresKey: Boolean(input.apiKey) } : {}) }), { flag: 'wx', mode: 0o600 });
        await rename(temporary, this.settingsFile);
      }
      const previous = this.current;
      this.current = provider; this.mode = input.mode;
      this.external = input.mode === 'external' ? { engine: input.engine, endpoint: provider.endpoint ?? localEndpoint(input.endpoint), model: input.model } : null;
      if (input.mode === 'local') this.modelId = input.modelId;
      if (previous !== provider) previous?.dispose?.();
      return { mode: this.mode, modelId: this.modelId, engine: this.engine };
    } catch (error) {
      if (provider && provider !== this.current) provider.dispose?.();
      throw error;
    } finally { this.switching = false; }
  }
  dispose() { this.download?.abort.abort(); this.current?.dispose?.(); }
}

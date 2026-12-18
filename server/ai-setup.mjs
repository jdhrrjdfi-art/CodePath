import path from 'node:path';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile, rename, rm, lstat } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import candidates from './model-candidates.json' with { type: 'json' };
import { EmbeddedProvider, inspectEmbeddedBundle, verifyEmbeddedBundle } from './embedded-provider.mjs';
import { prepareWindows } from '../scripts/native/prepare-windows.mjs';
import { tutorConfiguration } from './configuration.mjs';
import { LMStudioProvider, localEndpoint } from './local-provider.mjs';
import { verifyConnection } from './connection-check.mjs';

const models = candidates.filter(item => item.platform === 'windows-x64');
export class AiSetup {
  constructor({ provider, root, settingsFile, verify = verifyEmbeddedBundle, inspect = inspectEmbeddedBundle, prepare = prepareWindows, configure = tutorConfiguration, externalFactory = options => new LMStudioProvider(options), embeddedFactory = options => new EmbeddedProvider(options), checkConnection = verifyConnection }) {
    Object.assign(this, { current: provider, root, settingsFile, verify, inspect, prepare, configure, externalFactory, embeddedFactory, checkConnection });
    this.verified = new WeakSet();
    this.mode = provider?.kind === 'cloud' ? 'api' : provider ? provider.engine === 'embedded' ? 'local' : 'external' : 'none';
    this.external = null;
    this.modelId = 'qwen3-4b-q4km';
    this.paths = new Map(); this.invalidBundles = new Set(); this.download = null; this.active = 0; this.switching = false;
    this.stoppingCandidate = null;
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
        if (models.some(model => model.id === saved.modelId)) {
          this.modelId = saved.modelId;
          const root = await this.locate(saved.modelId);
          if (root) this.current = this.embeddedFactory({resourceRoot:root});
        }
      }
    } catch { /* Existing environment remains usable when no valid saved choice exists. */ }
  }
  async status() {
    try { await this.ensureCandidateStopped(); }
    catch { return { available: false, state: 'engine-failed', engine: this.engine }; }
    if (!this.current) return { available: false, state: 'disabled', engine: null };
    if (this.current.kind === 'cloud' && !this.verified.has(this.current)) return { available: false, state: 'configured', engine: this.engine };
    return { ...(await this.current.status?.() ?? { available: true, state: 'configured' }), engine: this.engine };
  }
  async respond(context, signal) {
    if (!this.current || this.switching) throw new Error('AI is disabled or switching');
    const provider = this.current; this.active++;
    try { await this.ensureCandidateStopped(); return await provider.respond(context, signal); } finally { this.active--; }
  }
  async ensureCandidateStopped() {
    const candidate = this.stoppingCandidate;
    if (!candidate) return;
    await candidate.whenStopped();
    if (this.stoppingCandidate === candidate) this.stoppingCandidate = null;
  }
  async locate(id, { metadataOnly = false } = {}) {
    if (!metadataOnly && this.paths.has(id)) return this.paths.get(id);
    const locations = [path.join(this.root, 'windows-' + id + '-cuda'), path.join(this.root, 'windows-' + id + '-vulkan'), path.join(this.root, 'windows-' + id)];
    for (const root of locations) {
      if ((metadataOnly && this.invalidBundles.has(root)) || !existsSync(path.join(root, 'bundle.json'))) continue;
      try {
        const bundle = await (metadataOnly ? this.inspect(root) : this.verify(root));
        if (bundle.modelId === id) {
          if (!metadataOnly) { this.paths.set(id, root); this.invalidBundles.delete(root); }
          return root;
        }
      } catch {}
      if (!metadataOnly) this.invalidBundles.add(root);
    }
    return null;
  }
  async catalog() {
    const entries = await Promise.all(models.map(async model => ({ id: model.id, title: model.filename.replace('.gguf', ''), bytes: model.bytes,
      installed: !(this.download?.modelId === model.id && ['downloading','verifying'].includes(this.download.state)) && Boolean(await this.locate(model.id, { metadataOnly:true })), source: model.source, license: model.license })));
    return { serverSelection:true, models: entries, mode: this.mode, modelId: this.modelId, engine: this.engine, external: this.external, subscription: { configured: false, available: false }, download: this.publicDownload() };
  }
  publicDownload() { if (!this.download) return null; const { modelId, state, percent } = this.download; return { modelId, state, percent }; }
  startDownload(id) {
    const model = models.find(model => model.id === id);
    if (!model) throw new Error('Unknown model');
    if (this.download && ['downloading', 'verifying'].includes(this.download.state)) throw new Error('Download already active');
    const job = { modelId: id, state: 'downloading', percent: 0, abort: new AbortController() };
    this.download = job;
    job.promise = (async () => {
      let root = path.join(this.root, 'windows-' + id);
      try {
        const existing = await this.locate(id);
        root = existing ?? root;
        if (!existing) await this.prepare({ output: root, allowDownload: true, modelId: id, maxModelBytes: model.bytes,
          signal: job.abort.signal, onProgress: percent => { job.percent = percent; job.state = percent === 100 ? 'verifying' : 'downloading'; } });
        this.paths.set(id, root); this.invalidBundles.delete(root); job.state = 'installed'; job.percent = 100;
      } catch { this.invalidBundles.add(root); job.state = job.abort.signal.aborted ? 'paused' : 'failed'; }
    })();
    return this.publicDownload();
  }
  async pauseDownload() { if (this.download) { this.download.abort.abort(); await this.download.promise; } return this.publicDownload(); }
  async removeModel(id) {
    if (!models.some(model => model.id === id)) throw new Error('Unknown model');
    if (this.active || this.switching || ['downloading', 'verifying'].includes(this.download?.state)) throw new Error('Wait for the current request');
    if (this.mode === 'local' && this.modelId === id) throw new Error('Select another model first');
    const location = await this.locate(id);
    if (!location) return { removed: false };
    if (path.dirname(path.resolve(location)).toLowerCase() !== path.resolve(this.root).toLowerCase()) throw new Error('Model path is outside the resource directory');
    const stats = await lstat(location);
    if (!stats.isDirectory() || stats.isSymbolicLink()) throw new Error('Model package must be a real directory');
    await rm(location, { recursive: true });
    this.paths.delete(id); this.invalidBundles.delete(location);
    return { removed: true };
  }
  async select(input, persist = true) {
    if (this.switching || this.active) throw new Error('Wait for the current request');
    this.switching = true;
    let provider;
    try {
      await this.ensureCandidateStopped();
      if (input.mode === 'server') {
        // Only the host chooses the installed model. Never accept a client endpoint here.
        const {models: entries} = await this.catalog();
        const selected = entries.find(m => m.installed && m.id === this.modelId) ?? entries.find(m => m.installed);
        if (!selected) throw new Error('Server model unavailable');
        input = {mode:'local', modelId:selected.id};
      }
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
      if (provider !== this.current && this.current?.sleep) {
        if (!this.current.sleep()) throw new Error('Wait for the current request');
        await this.current.whenStopped?.();
      }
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
      if (provider && provider !== this.current) {
        if (provider.whenStopped) this.stoppingCandidate = provider;
        provider.dispose?.();
        await this.ensureCandidateStopped();
      }
      throw error;
    } finally { this.switching = false; }
  }
  dispose() { this.download?.abort.abort(); this.current?.dispose?.(); }
}

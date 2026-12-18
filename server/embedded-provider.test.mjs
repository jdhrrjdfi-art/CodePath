import { afterEach, expect, it, vi } from 'vitest';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { EmbeddedProvider, inspectEmbeddedBundle, verifyEmbeddedBundle } from './embedded-provider.mjs';
import { tutorConfiguration } from './configuration.mjs';
import candidates from './model-candidates.json' with { type: 'json' };
const folders = [], providers = [];
afterEach(async () => { providers.splice(0).forEach(provider => provider.dispose()); for (const folder of folders.splice(0)) { if (!path.resolve(folder).startsWith(path.join(tmpdir(), 'codepath-embedded-fixture-'))) throw new Error('Unexpected cleanup target'); await rm(folder, { recursive: true, force: true }); } });
async function fixture() {
  const root = await mkdtemp(path.join(tmpdir(), 'codepath-embedded-fixture-')); folders.push(root);
  const files = [];
  for (const name of ['runtime/llama-server.exe', 'model/model.gguf', 'licenses/model.txt', 'licenses/runtime.txt']) {
    await mkdir(path.dirname(path.join(root, name)), { recursive: true });
    const content = Buffer.from('Synthetic integrity fixture. Never executed as a model or binary. ' + name);
    await writeFile(path.join(root, name), content);
    files.push({ path: name, bytes: content.length, sha256: createHash('sha256').update(content).digest('hex') });
  }
  const manifest = { version: 1, backend: 'llama.cpp', modelId: 'controlled-candidate', files };
  await writeFile(path.join(root, 'bundle.json'), JSON.stringify(manifest));
  const model = files.find(file => file.path === 'model/model.gguf');
  const catalog = [{ id: 'controlled-candidate', platform: 'windows-x64', bytes: model.bytes, sha256: model.sha256 }];
  return { root, manifest, catalog, runtimeFiles: files.filter(file => file.path.startsWith('runtime/')) };
}
it('pins official model metadata without including or downloading model weights', () => {
  expect(candidates.filter(candidate => candidate.platform === 'windows-x64').map(candidate=>candidate.id)).toEqual(['qwen3-4b-q4km','qwen3-06b-q8','qwen3-1.7b-q4km','qwen3-1.7b-q8','qwen3-8b-q4km']);
  expect(candidates.filter(candidate => candidate.platform === 'android-arm64')).toHaveLength(1);
  for (const candidate of candidates) { expect(candidate.sha256).toMatch(/^[a-f0-9]{64}$/); expect(candidate.revision).toMatch(/^[a-f0-9]{40}$/); expect(candidate.bytes).toBeGreaterThan(0); expect(candidate.bytes).toBeLessThan(candidate.platform==='windows-x64'?6000000000:3000000000); expect(candidate.status).toBe('candidate-not-benchmarked'); }
});
it('verifies all artifacts, approved model identity and licensing; refuses mutation, traversal and unlisted DLLs', async () => {
  const { root, manifest, catalog, runtimeFiles } = await fixture();
  expect((await verifyEmbeddedBundle(root, catalog, runtimeFiles)).modelId).toBe('controlled-candidate');
  await expect(verifyEmbeddedBundle(root)).rejects.toThrow();
  await writeFile(path.join(root, 'runtime', 'injected.dll'), 'unlisted');
  await expect(verifyEmbeddedBundle(root, catalog, runtimeFiles)).rejects.toThrow('Unlisted');
  await rm(path.join(root, 'runtime', 'injected.dll'));
  const invalid = { ...manifest, files: manifest.files.map((file, index) => index === 0 ? { ...file, path: '../llama-server.exe' } : file) };
  await writeFile(path.join(root, 'bundle.json'), JSON.stringify(invalid)); await expect(verifyEmbeddedBundle(root, catalog, runtimeFiles)).rejects.toThrow();
  await writeFile(path.join(root, 'bundle.json'), JSON.stringify(manifest));
  const model = manifest.files.find(file => file.path === 'model/model.gguf');
  await writeFile(path.join(root, model.path), Buffer.alloc(model.bytes));
  expect((await inspectEmbeddedBundle(root, catalog, runtimeFiles)).modelId).toBe('controlled-candidate');
  await expect(verifyEmbeddedBundle(root, catalog, runtimeFiles)).rejects.toThrow();
});
it('rejects a forged manifest even when its executable hash matches an attacker replacement', async () => {
  const { root, manifest, catalog, runtimeFiles } = await fixture();
  const bytes = Buffer.from('Replaced synthetic executable, never executed.');
  await writeFile(path.join(root, 'runtime/llama-server.exe'), bytes);
  const forged = { ...manifest, files: manifest.files.map(file => file.path === 'runtime/llama-server.exe' ? { ...file, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') } : file) };
  await writeFile(path.join(root, 'bundle.json'), JSON.stringify(forged));
  await expect(verifyEmbeddedBundle(root, catalog, runtimeFiles)).rejects.toThrow('Unapproved runtime artifact');
});
it('launches only an owned fixed executable with no shell, no inherited secrets, loopback, offline and private auth; disposes only its child', async () => {
  let invocation, fetches = 0;
  const child = new EventEmitter(); child.kill = () => { child.killed = true; };
  const provider = new EmbeddedProvider({ resourceRoot: 'controlled-resource', platform: 'win32', architecture: 'x64',
    verifyBundle: async () => ({ executable: 'C:/controlled/runtime/llama-server.exe', model: 'C:/controlled/model/model.gguf' }),
    spawnProcess: (executable, args, options) => { invocation = { executable, args, options }; return child; },
    fetchImpl: async (_url, options) => { fetches++; expect(options.headers.Authorization).toMatch(/^Bearer /); return new Response(JSON.stringify({ data: [{ id: 'codepath-embedded' }] }), { headers: { 'Content-Type': 'application/json' } }); },
  }); providers.push(provider);
  expect((await provider.status()).state).toBe('model-idle'); expect(invocation).toBeUndefined(); await provider.prepare();
  expect((await provider.status())).toMatchObject({ available: true, engine: 'embedded' });
  expect(invocation.args).toContain('--no-repack');
  expect(invocation.args[invocation.args.indexOf('--batch-size') + 1]).toBe('256');
  expect(invocation.args[invocation.args.indexOf('--ubatch-size') + 1]).toBe('64');
  expect(invocation.options.shell).toBe(false); expect(invocation.options.windowsHide).toBe(true); expect(invocation.options.stdio).toBe('ignore');
  expect(Object.keys(invocation.options.env).sort()).toEqual(['LLAMA_API_KEY', 'PATH', 'SystemRoot', 'WINDIR']);
  expect(invocation.args).toContain('--offline'); expect(invocation.args).toContain('127.0.0.1'); expect(invocation.args).not.toContain('--api-key'); expect(invocation.args).not.toContain('-hf');
  expect(fetches).toBe(1); provider.dispose(); expect(child.killed).toBe(true); expect((await provider.status()).available).toBe(false);
});
it.each([['vulkan', 'Vulkan0'], ['cuda', 'CUDA0']])('uses only the verified %s profile, explicit device and GPU offload while preserving private process boundaries', async (computeBackend, device) => {
  let invocation;
  const child = new EventEmitter(); child.kill = () => {};
  const provider = new EmbeddedProvider({ resourceRoot: 'controlled-vulkan', platform: 'win32', architecture: 'x64',
    verifyBundle: async () => ({ executable: 'C:/controlled/llama-server.exe', model: 'C:/controlled/model.gguf', computeBackend }),
    spawnProcess: (executable, args, options) => { invocation = { executable, args, options }; return child; },
    fetchImpl: async () => new Response(JSON.stringify({ data: [{ id: 'codepath-embedded' }] }), { headers: { 'Content-Type': 'application/json' } }),
  }); providers.push(provider); await provider.prepare();
  expect((await provider.status()).computeBackend).toBe(computeBackend);
  expect(invocation.args[invocation.args.indexOf('--n-gpu-layers') + 1]).toBe('99');
  expect(invocation.args[invocation.args.indexOf('--device') + 1]).toBe(device);
  expect(invocation.options.shell).toBe(false); expect(invocation.options.env).not.toHaveProperty('OPENAI_API_KEY');
  if (computeBackend === 'vulkan') expect(invocation.options.env.GGML_VK_DISABLE_HOST_VISIBLE_VIDMEM).toBe('1');
  else expect(invocation.options.env).not.toHaveProperty('GGML_VK_DISABLE_HOST_VISIBLE_VIDMEM');
  expect(invocation.args).toContain('--offline'); expect(invocation.args).toContain('--no-agent');
});
it('fails closed for missing bundles, unsupported devices, invalid hashes and engine exits, without cloud fallback', async () => {
  const missing = new EmbeddedProvider({ platform: 'win32', architecture: 'x64' }); providers.push(missing); await missing.prepare().catch(()=>{});
  expect((await missing.status()).state).toBe('bundle-missing');
  const android = new EmbeddedProvider({ resourceRoot: 'unused', platform: 'android' }); providers.push(android); await android.prepare().catch(()=>{});
  expect((await android.status()).state).toBe('platform-unsupported');
  await expect(android.respond({}, new AbortController().signal)).rejects.toThrow();
  const broken = new EmbeddedProvider({ resourceRoot: 'unused', platform: 'win32', architecture: 'x64', verifyBundle: async () => { throw new Error('Integrity'); } }); providers.push(broken); await broken.prepare().catch(()=>{});
  expect((await broken.status()).state).toBe('bundle-invalid');
  const config = tutorConfiguration({ TUTOR_ENABLED: 'true', TUTOR_PROVIDER: 'embedded' }); providers.push(config.provider);
  expect(config.kind).toBe('local'); expect(config.provider).toBeInstanceOf(EmbeddedProvider);
  expect(tutorConfiguration({ TUTOR_ENABLED: 'false', TUTOR_PROVIDER: 'embedded' }).provider).toBeNull();
});
it.each(['cpu','cuda','vulkan'])('uses native %s schema sampling with server-rendered template, private auth and the same cancellation signal', async computeBackend => {
  const child = new EventEmitter(); child.kill = () => {};
  const calls = [], controller = new AbortController();
  const result = { day: 'one', week: 'two', month: 'three' };
  const provider = new EmbeddedProvider({ resourceRoot: 'controlled', platform: 'win32', architecture: 'x64',
    verifyBundle: async () => ({ executable: 'C:/controlled/llama-server.exe', model: 'C:/controlled/model.gguf', computeBackend }),
    spawnProcess: () => child,
    fetchImpl: async (url, init) => {
      expect(init.headers.Authorization).toMatch(/^Bearer /);
      if (url.endsWith('/v1/models')) return Response.json({ data: [{ id: 'codepath-embedded' }] });
      expect(init.signal).toBe(controller.signal); expect(init.redirect).toBe('manual');
      const body = JSON.parse(init.body); calls.push({ url, body });
      return Response.json(url.endsWith('/apply-template') ? { prompt: 'server-rendered synthetic prompt' } : { content: JSON.stringify(result), stop_type: 'eos', truncated: false });
    },
  }); providers.push(provider); await provider.prepare();
  expect(await provider.respond({ forecast: true }, controller.signal)).toEqual(result);
  expect(calls.map(call => new URL(call.url).pathname)).toEqual(['/apply-template', '/completion']);
  expect(calls[0].body.chat_template_kwargs).toEqual({ enable_thinking: false });
  expect(calls[0].body.messages[0].content).toContain(JSON.stringify(calls[1].body.json_schema));
  expect(calls[1].body).toMatchObject({ prompt: 'server-rendered synthetic prompt', json_schema: { required: ['day', 'week', 'month'] }, stream: false, cache_prompt: true });
  expect(calls[1].body.repeat_penalty).toBe(1);
  expect(calls[1].body.temperature).toBe(0.3);
  expect(calls[1].body).not.toHaveProperty('messages');
  expect(calls[1].body.json_schema.properties.day).toEqual({ type: 'string' });
});
it.each([
  { content: '{}', stop_type: 'limit', truncated: false },
  { content: '{}', stop_type: 'word', truncated: false },
  { content: '{}', stop_type: 'eos', truncated: true },
  { content: 'invalid JSON', stop_type: 'eos', truncated: false },
  { content: ' '.repeat(24001), stop_type: 'eos', truncated: false },
])('rejects incomplete or malformed native CUDA output without another inference', async payload => {
  let completions = 0;
  const provider = new EmbeddedProvider({ resourceRoot: 'controlled' }); providers.push(provider);
  provider.state = 'model-visible'; provider.computeBackend = 'cuda';
  provider.adapter = { endpoint: 'http://127.0.0.1:1234', headers: () => ({}) };
  provider.fetchImpl = async url => { if (url.endsWith('/apply-template')) return Response.json({ prompt: 'synthetic' }); completions++; return Response.json(payload); };
  await expect(provider.respond({ forecast: true }, new AbortController().signal)).rejects.toThrow();
  expect(completions).toBe(1);
});
it('keeps status passive, unloads only its idle child and ignores late exit from an older process', async () => {
 const children=[];
 const provider=new EmbeddedProvider({resourceRoot:'controlled',platform:'win32',architecture:'x64',idleTimeoutMs:20,
  verifyBundle:async()=>({executable:'C:/controlled/llama-server.exe',model:'C:/controlled/model.gguf'}),
  spawnProcess:()=>{const child=new EventEmitter();child.kill=()=>{child.killed=true;child.emit('exit',0);};children.push(child);return child;},
  fetchImpl:async()=>Response.json({data:[{id:'codepath-embedded'}]})});providers.push(provider);
 expect(await provider.status()).toMatchObject({state:'model-idle',connectionVerified:false});expect(children).toHaveLength(0);
 await provider.prepare();await new Promise(resolve=>setTimeout(resolve,35));expect(children[0].killed).toBe(true);
 expect((await provider.status()).state).toBe('model-idle');expect(children).toHaveLength(1);
 await provider.prepare();children[0].emit('exit');expect((await provider.status()).state).toBe('model-visible');expect(children).toHaveLength(2);
});
it('serializes local responses and never unloads an active or queued request', async () => {
 let release;let calls=0;
 const child=new EventEmitter();child.kill=()=>{child.killed=true;child.emit('exit',0);};
 const provider=new EmbeddedProvider({resourceRoot:'controlled',platform:'win32',architecture:'x64',idleTimeoutMs:20,
  verifyBundle:async()=>({executable:'C:/controlled/llama-server.exe',model:'C:/controlled/model.gguf'}),spawnProcess:()=>child,
  fetchImpl:async()=>Response.json({data:[{id:'codepath-embedded'}]})});providers.push(provider);
 provider.respondReady=async()=>{calls++;if(calls===1)await new Promise(resolve=>{release=resolve;});return {ok:true};};
 const first=provider.respond({},new AbortController().signal);while(!release)await new Promise(resolve=>setTimeout(resolve,1));
 const second=provider.respond({},new AbortController().signal);await new Promise(resolve=>setTimeout(resolve,35));expect(calls).toBe(1);expect(child.killed).not.toBe(true);
 release();await Promise.all([first,second]);expect(calls).toBe(2);await new Promise(resolve=>setTimeout(resolve,35));expect(child.killed).toBe(true);
});

it.each(['exit', 'close'])('ignores a readiness response after the worker emitted %s', async event => {
 const child=new EventEmitter();
 child.kill=()=>{throw new Error('Worker has already exited');};
 const provider=new EmbeddedProvider({resourceRoot:'controlled',platform:'win32',architecture:'x64',
  verifyBundle:async()=>({executable:'C:/controlled/llama-server.exe',model:'C:/controlled/model.gguf'}),spawnProcess:()=>child,
  fetchImpl:async()=>{
   child.emit(event,null,event==='exit'?'SIGTERM':null);
   return Response.json({data:[{id:'codepath-embedded'}]});
  }});providers.push(provider);
 await expect(provider.prepare()).rejects.toThrow('Embedded model unavailable');
 expect(await provider.status()).toMatchObject({state:'engine-failed',available:false});
 provider.dispose();
 await expect(provider.whenStopped()).resolves.toBeUndefined();
});

it.each(['exit','close'])('reloads on a new request after a ready worker emits %s without repeating the interrupted request',async event=>{
 const children=[];let completions=0,started,rejectAttempt;
 const entered=new Promise(resolve=>{started=resolve;});
 const reply={day:'one',week:'two',month:'three'};
 const provider=new EmbeddedProvider({resourceRoot:'controlled',platform:'win32',architecture:'x64',
  verifyBundle:async()=>({executable:'C:/controlled/llama-server.exe',model:'C:/controlled/model.gguf'}),
  spawnProcess:()=>{const child=new EventEmitter();child.kill=()=>child.emit('exit',0);children.push(child);return child;},
  fetchImpl:async url=>{
   if(url.endsWith('/v1/models'))return Response.json({data:[{id:'codepath-embedded'}]});
   if(url.endsWith('/apply-template'))return Response.json({prompt:'synthetic'});
   completions++;
   if(completions===1)return new Promise((_,reject)=>{rejectAttempt=reject;started();});
   return Response.json({content:JSON.stringify(reply),stop_type:'eos',truncated:false});
  },
 });providers.push(provider);
 const running=provider.respond({forecast:true},new AbortController().signal);
 const interrupted=expect(running).rejects.toThrow('Synthetic disconnected worker');
 await entered;
 children[0].emit(event,null,'SIGTERM');
 rejectAttempt(new TypeError('Synthetic disconnected worker'));
 await interrupted;
 expect(await provider.status()).toMatchObject({state:'model-idle',available:true,connectionVerified:false});
 expect(await provider.status()).toMatchObject({state:'model-idle'});expect(children).toHaveLength(1);expect(completions).toBe(1);
 expect(await provider.respond({forecast:true},new AbortController().signal)).toEqual(reply);
 children[0].emit(event==='exit'?'close':'exit',null);
 expect(await provider.status()).toMatchObject({state:'model-visible',connectionVerified:true});
 expect(children).toHaveLength(2);expect(completions).toBe(2);
});

it('waits for a stopping worker to exit before launching another', async () => {
 const children=[];
 const provider=new EmbeddedProvider({resourceRoot:'controlled',platform:'win32',architecture:'x64',
  verifyBundle:async()=>({executable:'C:/controlled/llama-server.exe',model:'C:/controlled/model.gguf'}),
  spawnProcess:()=>{
   const child=new EventEmitter();
   child.kill=()=>{if(child!==children[0])child.emit('exit',0);};
   children.push(child);
   return child;
  },fetchImpl:async()=>Response.json({data:[{id:'codepath-embedded'}]})});providers.push(provider);
 await provider.prepare();
 expect(provider.sleep()).toBe(true);
 const reload=provider.prepare();
 await Promise.resolve();
 expect(children).toHaveLength(1);
 children[0].emit('exit',0);
 await reload;
 expect(children).toHaveLength(2);
});


it('recovers from a slow intentional stop only when the former worker actually exits',async()=>{
 vi.useFakeTimers({toFake:['setTimeout','clearTimeout']});
 const children=[];let completions=0;
 const reply={day:'one',week:'two',month:'three'};
 const provider=new EmbeddedProvider({resourceRoot:'controlled',platform:'win32',architecture:'x64',
  verifyBundle:async()=>({executable:'C:/controlled/llama-server.exe',model:'C:/controlled/model.gguf'}),
  spawnProcess:()=>{
   const child=new EventEmitter();
   child.kill=()=>{if(child!==children[0])child.emit('exit',0);};
   children.push(child);return child;
  },
  fetchImpl:async url=>{
   if(url.endsWith('/v1/models'))return Response.json({data:[{id:'codepath-embedded'}]});
   if(url.endsWith('/apply-template'))return Response.json({prompt:'synthetic'});
   completions++;
   return Response.json({content:JSON.stringify(reply),stop_type:'eos',truncated:false});
  },
 });
 try{
  await provider.prepare();
  expect(provider.sleep()).toBe(true);
  await vi.advanceTimersByTimeAsync(5000);
  expect(await provider.status()).toMatchObject({state:'engine-failed',available:false});
  expect(provider.sleep()).toBe(true);
  expect(await provider.status()).toMatchObject({state:'engine-failed',available:false});
  await expect(provider.respond({forecast:true},new AbortController().signal)).rejects.toThrow('Previous owned model has not stopped');
  expect(children).toHaveLength(1);expect(completions).toBe(0);
  children[0].emit('exit',0);
  expect(await provider.status()).toMatchObject({state:'model-idle',available:true});
  expect(children).toHaveLength(1);expect(completions).toBe(0);
  expect(await provider.respond({forecast:true},new AbortController().signal)).toEqual(reply);
  expect(children).toHaveLength(2);expect(completions).toBe(1);
 }finally{provider.dispose();vi.useRealTimers();}
});

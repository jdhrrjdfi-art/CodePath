import { afterEach, expect, it, vi } from 'vitest';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { request as httpRequest } from 'node:http';
import { AiSetup } from './ai-setup.mjs';
import { createTutorServer } from './app.mjs';
import { listenForHttpTests } from './test-http.mjs';
const folders = [], servers = [], managers = [];
it('keeps the previous model stopped until a failed replacement is confirmed gone', async()=>{
 const previous={kind:'local',engine:'embedded',sleep:vi.fn(()=>true),whenStopped:vi.fn(),respond:vi.fn(async()=>({ok:true}))};
 let candidateExited=false;
 const candidate={dispose:vi.fn(),whenStopped:vi.fn(async()=>{
  if(!candidateExited)throw new Error('Candidate still running');
 })};
 const manager=new AiSetup({provider:previous,embeddedFactory:()=>candidate,checkConnection:async()=>{throw new Error('Candidate verification failed');}});
 const candidateId='qwen3-8b-q4km';
 manager.paths.set(candidateId,'synthetic-model-path');
 const signal=new AbortController().signal;
 await expect(manager.select({mode:'local',modelId:candidateId},false)).rejects.toThrow('Candidate still running');
 expect(previous.sleep).toHaveBeenCalledOnce();
 expect(candidate.dispose).toHaveBeenCalledOnce();
 expect(manager.modelId).toBe('qwen3-4b-q4km');
 expect(await manager.status()).toMatchObject({available:false,state:'engine-failed'});
 await expect(manager.respond({},signal)).rejects.toThrow('Candidate still running');
 await expect(manager.select({mode:'none'},false)).rejects.toThrow('Candidate still running');
 expect(previous.respond).not.toHaveBeenCalled();
 candidateExited=true;
 await expect(manager.respond({},signal)).resolves.toEqual({ok:true});
});
it('passes user-selected router/worker models through without losing price restrictions',async()=>{
 const {manager}=await fixture();
 await manager.select({mode:'api',provider:'openrouter',apiKey:'placeholder',model:'example/chosen-model'});
 expect(manager.current).toMatchObject({engine:'openrouter',model:'example/chosen-model',paidAllowed:false});
 await manager.select({mode:'api',provider:'openrouter',apiKey:'placeholder',model:'example/another-model',paidAllowed:true});
 expect(manager.current).toMatchObject({model:'example/another-model',paidAllowed:true});
 await manager.select({mode:'api',provider:'cloudflare',apiKey:'placeholder',accountId:'0'.repeat(32),model:'@cf/example/selected',freeConfirmed:true});
 expect(manager.current).toMatchObject({engine:'cloudflare',model:'@cf/example/selected'});
 const previous=manager.current;
 await expect(manager.select({mode:'api',provider:'cloudflare',apiKey:'placeholder',accountId:'0'.repeat(32),model:'bad model',freeConfirmed:true})).rejects.toThrow();
 expect(manager.current).toBe(previous);
});
it('reports provider quota without exposing credentials or replacing the working connection',async()=>{
 let reject=false;
 const {manager}=await fixture({checkConnection:async provider=>{if(reject)throw Object.assign(new Error('private provider diagnostic'),{code:'PROVIDER_QUOTA'});provider.verified=true;}});
 await manager.select({mode:'api',provider:'openrouter',apiKey:'placeholder'});const before=manager.current;reject=true;
 const server=createTutorServer({provider:manager,setupManager:manager});servers.push(server);await listenForHttpTests(server);
 const base='http://127.0.0.1:'+server.address().port,catalog=await (await fetch(base+'/api/tutor/setup')).json();
 const response=await fetch(base+'/api/tutor/setup/select',{method:'POST',headers:{Origin:'http://127.0.0.1:5173','Content-Type':'application/json','X-CodePath-Session':catalog.session},body:JSON.stringify({mode:'api',provider:'openrouter',apiKey:'placeholder'})});
 expect(response.status).toBe(429);expect(await response.json()).toEqual({code:'PROVIDER_QUOTA',error:'Квота провайдера сейчас недоступна, прежняя настройка сохранена'});expect(manager.current).toBe(before);
});
afterEach(async () => {
  for (const manager of managers.splice(0)) manager.dispose();
  for (const server of servers.splice(0)) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
  for (const folder of folders.splice(0)) {
    if (!folder.startsWith(path.join(tmpdir(), 'codepath-setup-'))) throw new Error('Unsafe fixture');
    await rm(folder, { recursive: true, force: true });
  }
});
async function fixture(extra = {}) {
  const root = await mkdtemp(path.join(tmpdir(), 'codepath-setup-')); folders.push(root);
  const settingsFile = path.join(root, 'settings.json');
  const manager = new AiSetup({ root, settingsFile, checkConnection: async provider => { provider.verified = true; }, ...extra }); managers.push(manager);
  return { root, settingsFile, manager };
}
it('lists a present package without hashing it and verifies it before reusing it', async () => {
  const prepare = vi.fn();
  const inspect = vi.fn(async () => ({ modelId: 'qwen3-4b-q4km' }));
  const verify = vi.fn(async () => ({ modelId: 'qwen3-4b-q4km' }));
  const { root, manager } = await fixture({ prepare, inspect, verify });
  const bundle = path.join(root, 'windows-qwen3-4b-q4km-vulkan');
  await mkdir(bundle); await writeFile(path.join(bundle, 'bundle.json'), '{}');
  expect((await manager.catalog()).models.map(model=>model.id)).toEqual(['qwen3-4b-q4km','qwen3-06b-q8','qwen3-1.7b-q4km','qwen3-1.7b-q8','qwen3-8b-q4km']);
  expect((await manager.catalog()).models[0].installed).toBe(true);
  expect(verify).not.toHaveBeenCalled();
  manager.startDownload('qwen3-4b-q4km'); await manager.download.promise;
  expect(manager.publicDownload().state).toBe('installed');
  expect(verify).toHaveBeenCalledOnce();
  expect(prepare).not.toHaveBeenCalled();
});
it('does not report a package installed while its download is being verified',async()=>{
 const {root,manager}=await fixture({inspect:async()=>({modelId:'qwen3-4b-q4km'})});
 const bundle=path.join(root,'windows-qwen3-4b-q4km');await mkdir(bundle);await writeFile(path.join(bundle,'bundle.json'),'{}');
 manager.download={modelId:'qwen3-4b-q4km',state:'verifying',percent:100,abort:new AbortController()};
 expect((await manager.catalog()).models[0].installed).toBe(false);
 manager.download.state='installed';expect((await manager.catalog()).models[0].installed).toBe(true);
});
it('does not report a package installed when final verification fails',async()=>{
 const prepare=vi.fn(async({output})=>{await mkdir(output,{recursive:true});await writeFile(path.join(output,'bundle.json'),'{}');throw new Error('Hash mismatch');});
 const {manager}=await fixture({prepare,inspect:async()=>({modelId:'qwen3-4b-q4km'})});
 manager.startDownload('qwen3-4b-q4km');await manager.download.promise;
 expect(manager.publicDownload().state).toBe('failed');expect((await manager.catalog()).models[0].installed).toBe(false);
});
it('removes only an unselected installed model inside the resource directory', async () => {
  const { root, manager } = await fixture();
  const other = path.join(root, 'windows-qwen3-8b-q4km');
  await mkdir(other); await writeFile(path.join(other, 'bundle.json'), '{}');
  manager.mode = 'local'; manager.modelId = 'qwen3-4b-q4km';
  manager.paths.set('qwen3-8b-q4km', other);
  await expect(manager.removeModel('qwen3-4b-q4km')).rejects.toThrow('Select another model first');
  await expect(manager.removeModel('qwen3-8b-q4km')).resolves.toEqual({ removed: true });
  expect(existsSync(other)).toBe(false);
  manager.paths.set('qwen3-8b-q4km', path.join(root, '..', 'outside'));
  await expect(manager.removeModel('qwen3-8b-q4km')).rejects.toThrow('outside the resource directory');
});
it('uses the pinned catalog size for an explicitly requested larger model without changing selection', async () => {
  const prepare = vi.fn(async options => {
    if (options.maxModelBytes !== 5027783488) throw new Error('Model exceeds download limit');
  });
  const { manager } = await fixture({ prepare });
  manager.startDownload('qwen3-8b-q4km');
  await manager.download.promise;
  expect(manager.publicDownload().state).toBe('installed');
  expect(prepare).toHaveBeenCalledOnce();
  expect(prepare.mock.calls[0][0]).toMatchObject({ modelId: 'qwen3-8b-q4km', maxModelBytes: 5027783488 });
  expect(manager.modelId).toBe('qwen3-4b-q4km');
  expect(() => manager.startDownload('arbitrary-model')).toThrow('Unknown model');
});
it.each([true, false])('prefers a verified CUDA installation and preserves Vulkan when CUDA verification fails (%s)', async validCuda => {
  const verify = vi.fn(async root => {
    if (!validCuda && root.endsWith('-cuda')) throw new Error('Unapproved CUDA artifact');
    return { modelId: 'qwen3-4b-q4km' };
  });
  const { root, manager } = await fixture({ verify });
  for (const suffix of ['-cuda', '-vulkan']) {
    const bundle = path.join(root, 'windows-qwen3-4b-q4km' + suffix);
    await mkdir(bundle); await writeFile(path.join(bundle, 'bundle.json'), '{}');
  }
  expect(await manager.locate('qwen3-4b-q4km')).toBe(path.join(root, 'windows-qwen3-4b-q4km' + (validCuda ? '-cuda' : '-vulkan')));
  expect(verify).toHaveBeenCalledTimes(validCuda ? 1 : 2);
});
it('reports actual downloader progress, aborts and allows explicit resume', async () => {
  const prepare = vi.fn(({ onProgress, signal }) => {
    onProgress(37);
    return new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(new Error('Aborted')), { once: true }));
  });
  const { manager } = await fixture({ prepare });
  expect(() => manager.startDownload('../../unknown')).toThrow();
  manager.startDownload('qwen3-06b-q8');
  await vi.waitFor(() => expect(manager.publicDownload().percent).toBe(37));
  expect(() => manager.startDownload('qwen3-1.7b-q8')).toThrow();
  await manager.pauseDownload();
  expect(manager.publicDownload().state).toBe('paused');
  manager.prepare = vi.fn(async ({ onProgress }) => onProgress(100));
  manager.startDownload('qwen3-06b-q8'); await manager.download.promise;
  expect(manager.publicDownload().state).toBe('installed');
});
it('keeps API keys only in memory, disables real inference and does not fallback on restart', async () => {
  const dispose = vi.fn();
  const { manager, settingsFile, root } = await fixture({ provider: { kind: 'local', engine: 'embedded', dispose } });
  await manager.select({ mode: 'api', provider: 'openrouter', apiKey: 'placeholder' });
  expect(manager.kind).toBe('cloud');
  const saved = await readFile(settingsFile, 'utf8');
  expect(saved).not.toContain('placeholder');
  expect(JSON.stringify(await manager.catalog())).not.toContain('placeholder');
  expect(dispose).toHaveBeenCalledOnce();
  const restarted = new AiSetup({ provider: { kind: 'local', dispose }, root, settingsFile }); managers.push(restarted);
  await restarted.restore();
  expect((await restarted.status()).available).toBe(false);
  await manager.select({ mode: 'none' });
  expect((await manager.status()).state).toBe('disabled');
  await expect(manager.respond({})).rejects.toThrow();
});
it('requires explicit cloud billing confirmation and rejects arbitrary provider endpoints', async () => {
  const { manager } = await fixture();
  await expect(manager.select({ mode: 'api', provider: 'openai', apiKey: 'placeholder', model: 'test' })).rejects.toThrow();
  await expect(manager.select({ mode: 'api', provider: 'http://127.0.0.1/secret', apiKey: 'placeholder' })).rejects.toThrow();
  await expect(manager.select({ mode: 'api', provider: 'cloudflare', apiKey: 'placeholder', accountId: 'a'.repeat(32) })).rejects.toThrow();
  await expect(manager.select({ mode: 'local', modelId: 'qwen3-06b-q8' })).rejects.toThrow();
});
for(const provider of ['google','anthropic'])it(provider+' requires an explicit model and charge confirmation, never persists the key',async()=>{
  const {manager,settingsFile}=await fixture();
  const input={mode:'api',provider,apiKey:'placeholder',model:'chosen-model'};
  await expect(manager.select(input)).rejects.toThrow();
  await expect(manager.select({...input,model:'',paidAllowed:true})).rejects.toThrow();
  await manager.select({...input,paidAllowed:true});
  expect(manager.engine).toBe(provider);
  expect(manager.current.model).toBe('chosen-model');
  expect(await readFile(settingsFile,'utf8')).not.toContain(input.apiKey);
  expect(JSON.stringify(await manager.catalog())).not.toContain(input.apiKey);
});
for(const engine of ['lmstudio','ollama','llamacpp'])it(engine+' selects only a visible loopback model and restores its settings without downloading',async()=>{
  const externalFactory=vi.fn(options=>({...options,kind:'local',status:async()=>({available:true}),respond:vi.fn()}));
  const {manager,settingsFile,root}=await fixture({externalFactory});
  const input={mode:'external',engine,endpoint:'http://127.0.0.1:11434',model:'chosen-model'};
  await manager.select(input);
  expect(manager.kind).toBe('local');expect(manager.engine).toBe(engine);
  const restarted=new AiSetup({root,settingsFile,externalFactory,checkConnection:async()=>{}});managers.push(restarted);
  await restarted.restore();
  expect(restarted.current.model).toBe(input.model);
  expect(restarted.mode).toBe('external');
  await expect(manager.select({...input,endpoint:'http://192.168.1.2:11434'})).rejects.toThrow();
  expect(manager.current.model).toBe(input.model);
});
it('never restores local keys, switches to an unavailable model or activates an unconfigured subscription',async()=>{
  const externalFactory=vi.fn(options=>({...options,kind:'local',status:async()=>({available:options.model==='available'})}));
  const {manager,settingsFile,root}=await fixture({externalFactory});
  const input={mode:'external',engine:'ollama',endpoint:'http://127.0.0.1:11434',model:'available',apiKey:'placeholder'};
  await manager.select(input);
  await expect(manager.select({...input,model:'missing'})).rejects.toThrow();
  expect(manager.current.model).toBe('available');
  expect(await readFile(settingsFile,'utf8')).not.toContain(input.apiKey);
  expect(JSON.stringify(await manager.catalog())).not.toContain(input.apiKey);
  const restarted=new AiSetup({root,settingsFile,externalFactory});managers.push(restarted);
  await restarted.restore();expect(restarted.current).toBeNull();
  expect((await restarted.catalog()).subscription).toMatchObject({configured:false,available:false});
  await expect(manager.select({mode:'subscription',admin:true,paid:true})).rejects.toThrow();
});
it('requires confirmation, model and a valid HTTPS base for a compatible provider',async()=>{
  const {manager}=await fixture();
  const input={mode:'api',provider:'compatible',apiKey:'placeholder',model:'chosen',apiBase:'https://api.example.com/v1'};
  await expect(manager.select(input)).rejects.toThrow();
  await expect(manager.select({...input,paidAllowed:true,apiBase:'http://127.0.0.1'})).rejects.toThrow();
  await manager.select({...input,paidAllowed:true});
  expect(manager.engine).toBe('compatible');
  expect(manager.current.endpoint).toBe(input.apiBase+'/chat/completions');
});
it('protects management routes even when AI is disabled and exposes current provider metadata', async () => {
  const { manager } = await fixture();
  const server = createTutorServer({ provider: manager, setupManager: manager }); servers.push(server);
  await listenForHttpTests(server);
  const base = 'http://127.0.0.1:' + server.address().port;
  const catalog = await (await fetch(base + '/api/tutor/setup')).json();
  const post = (body, overrides = {}) => fetch(base + '/api/tutor/setup/select', { method: 'POST', headers: {
    Origin: 'http://127.0.0.1:5173', 'Content-Type': 'application/json', 'X-CodePath-Session': catalog.session, ...overrides,
  }, body: JSON.stringify(body) });
  expect((await post({ mode: 'none' }, { Origin: 'http://evil.invalid' })).status).toBe(403);
  expect((await post({ mode: 'none' }, { 'X-CodePath-Session': '' })).status).toBe(403);
  const wrongHost = await new Promise((resolve, reject) => { const request = httpRequest(base + '/api/tutor/setup', { headers: { Host: 'evil.invalid' } }, response => { response.resume(); resolve(response.statusCode); }); request.on('error', reject); request.end(); });
  expect(wrongHost).toBe(403);
  expect((await post({ mode: 'api', provider: 'openrouter', apiKey: 'placeholder' })).status).toBe(200);
  const status = await (await fetch(base + '/api/tutor/status')).json();
  expect(status).toMatchObject({ available: true, providerKind: 'cloud', engine: 'openrouter' });
  expect(JSON.stringify(status)).not.toContain('placeholder');
  expect((await post({ mode: 'none' })).status).toBe(200);
  const stale = await fetch(base + '/api/tutor', { method: 'POST', headers: { Origin: 'http://127.0.0.1:5173', 'Content-Type': 'application/json', 'X-CodePath-Session': status.session }, body: '{}' });
  expect(stale.status).toBe(403);
  expect(await (await fetch(base + '/api/tutor/status')).json()).toMatchObject({ available: false, configured: false, session: null });
});

it('server selection uses the host model and verifies it before enabling access', async () => {
  const checkConnection = vi.fn();
  const modelId = 'qwen3-4b-q4km';
  const manager = new AiSetup({embeddedFactory:()=>({engine:'embedded',kind:'local'}),checkConnection});
  manager.catalog = async () => ({models:[{id:modelId,installed:true}]});
  manager.locate = vi.fn(async () => 'host-model');
  const selected = await manager.select({mode:'server',modelId:'other',endpoint:'ignored'},false);
  expect(selected).toMatchObject({mode:'local',modelId});
  expect(manager.locate).toHaveBeenCalledWith(modelId);
  expect(checkConnection).toHaveBeenCalledOnce();
  manager.catalog = async () => ({models:[]});
  await expect(manager.select({mode:'server'},false)).rejects.toThrow('Server model unavailable');
});

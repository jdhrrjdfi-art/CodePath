import { beforeEach,expect,it,vi } from 'vitest';
const {catalog,execute}=vi.hoisted(()=>({catalog:vi.fn(),execute:vi.fn()}));
vi.mock('../server-execution',()=>({executionCatalog:catalog,executeOnServer:execute}));
beforeEach(()=>{vi.resetModules();catalog.mockReset();execute.mockReset();catalog.mockResolvedValue({languages:[{id:'python',available:true}]});});
it('uses the actual server result for connected Python and forwards files and input',async()=>{
 execute.mockResolvedValue({status:'success',stdout:'2\n',stderr:'',exitCode:0});
 const {PythonSession}=await import('./session');const session=new PythonSession(),phase=vi.fn();
 const result=await session.run('print(2)',phase,{stdin:'x\n',files:{'utils/a.py':'value=2'},filename:'main.py'});
 expect(result).toMatchObject({backend:'server',status:'success',stdout:'2\n'});
 expect(execute.mock.calls[0][0]).toMatchObject({language:'python',entry:'main.py',stdin:'x\n',files:{'main.py':'print(2)','utils/a.py':'value=2'}});
 expect(phase.mock.calls.at(-1)).toEqual(['success']);
});
it('runs the async grading harness through CPython while leaving ordinary source unchanged',async()=>{
 execute.mockResolvedValue({status:'success',stdout:'{}\n',stderr:'',exitCode:0});
 const {PythonSession}=await import('./session');
 const session=new PythonSession();await session.run('await check()',()=>{},{internalAsync:true});
 const source=execute.mock.calls[0][0].files['main.py'];
 expect(source).toContain('asyncio');expect(source).toContain('PyCF_ALLOW_TOP_LEVEL_AWAIT');expect(source).toContain('"await check()"');
});
it('cancels a pending connection check without a stale phase overwriting the next run',async()=>{
 catalog.mockImplementation((signal:AbortSignal)=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true})));
 const {PythonSession}=await import('./session');const session=new PythonSession(),firstPhase=vi.fn();
 const first=session.run('print(1)',firstPhase);session.stop();
 expect((await first).status).toBe('stopped');expect(firstPhase.mock.calls.at(-1)).toEqual(['stopped']);
 catalog.mockResolvedValue({languages:[{id:'python',available:true}]});execute.mockResolvedValue({status:'success',stdout:'2\n',stderr:'',exitCode:0});
 const secondPhase=vi.fn();expect((await session.run('print(2)',secondPhase)).status).toBe('success');
 expect(secondPhase.mock.calls.at(-1)).toEqual(['success']);expect(execute).toHaveBeenCalledOnce();
});

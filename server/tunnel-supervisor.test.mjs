import {EventEmitter} from 'node:events';
import {expect,it,vi} from 'vitest';
import {superviseTunnel} from '../scripts/tunnel-supervisor.mjs';
import {openAccountsTunnel} from '../scripts/accounts-tunnel.mjs';
const child=()=>Object.assign(new EventEmitter(),{exitCode:null,kill:vi.fn()});
const pause=async()=>new Promise(resolve=>setImmediate(resolve));
it('reconnects a lost owned link without stopping other processes and stops reconnecting on shutdown',async()=>{
 const first=child(),second=child(),connect=vi.fn().mockResolvedValueOnce(first).mockResolvedValue(second),supervisor=superviseTunnel({connect,healthy:async()=>true,pause});
 expect(await supervisor.ready).toBe(true);first.exitCode=1;first.emit('exit',1);await vi.waitFor(()=>expect(connect).toHaveBeenCalledTimes(2));
 supervisor.kill();await supervisor.done;expect(first.kill).not.toHaveBeenCalled();expect(second.kill).toHaveBeenCalledTimes(1);expect(connect).toHaveBeenCalledTimes(2);
});
it('observes an existing link without owning it, then creates a link only after it becomes unavailable',async()=>{
 const owned=child(),connect=vi.fn().mockResolvedValueOnce(null).mockResolvedValue(owned),healthy=vi.fn(async()=>false),supervisor=superviseTunnel({connect,healthy,pause});
 await supervisor.ready;await vi.waitFor(()=>expect(connect).toHaveBeenCalledTimes(2));expect(owned.kill).not.toHaveBeenCalled();supervisor.kill();await supervisor.done;expect(owned.kill).toHaveBeenCalledTimes(1);
});
it('backs off boundedly after connection errors and can recover without model or application restarts',async()=>{
 const owned=child(),delays=[],connect=vi.fn().mockImplementation(async()=>{if(connect.mock.calls.length<8)throw Error('offline');return owned;});
 const supervisor=superviseTunnel({connect,healthy:async()=>true,pause:async ms=>{delays.push(ms);await pause();}});
 expect(await supervisor.ready).toBe(false);await vi.waitFor(()=>expect(connect).toHaveBeenCalledTimes(8));expect(delays).toEqual([1000,2000,4000,8000,16000,30000,30000]);supervisor.kill();await supervisor.done;
});
it.each([false,true])('opens missing execution/account forwards and preserves a healthy existing account link (%s)',async accountReady=>{
 const owned=child(),spawnProcess=vi.fn(()=>owned),accountProbe=vi.fn().mockResolvedValueOnce(accountReady).mockResolvedValue(true),workerProbe=vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
 expect(await openAccountsTunnel({spawnProcess,accountProbe,workerProbe,pause})).toBe(owned);
 const args=spawnProcess.mock.calls[0][1];expect(args).toContain('127.0.0.1:18789:127.0.0.1:8789');expect(args.includes('127.0.0.1:18788:127.0.0.1:8788')).toBe(!accountReady);expect(spawnProcess.mock.calls[0][2].windowsHide).toBe(true);expect(owned.kill).not.toHaveBeenCalled();
});
it('reuses healthy existing forwards without spawning and cancels an owned startup exactly once',async()=>{
 const spawnProcess=vi.fn();expect(await openAccountsTunnel({spawnProcess,accountProbe:async()=>true,workerProbe:async()=>true})).toBeNull();expect(spawnProcess).not.toHaveBeenCalled();
 const owned=child(),controller=new AbortController();
 await expect(openAccountsTunnel({spawnProcess:()=>owned,accountProbe:async()=>false,workerProbe:async()=>false,signal:controller.signal,pause:async()=>controller.abort()})).rejects.toThrow();expect(owned.kill).toHaveBeenCalledTimes(1);
});

import {afterEach,expect,it,vi} from 'vitest';
import {accountRequest} from './request';
afterEach(()=>vi.unstubAllGlobals());
it('reports an HTML/proxy reply as service unavailability without leaking parser text or retrying',async()=>{
 const fetch=vi.fn(async()=>new Response('<!doctype html><p>proxy page</p>',{status:502,headers:{'content-type':'text/html'}}));vi.stubGlobal('fetch',fetch);
 await expect(accountRequest('me')).rejects.toThrow('Сервис аккаунтов временно недоступен');
 expect(fetch).toHaveBeenCalledTimes(1);
});
it('retains a structured server error and does not turn it into a successful empty response',async()=>{
 vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify({error:'Выход временно недоступен'}),{status:503})));
 await expect(accountRequest('logout',{},'synthetic-csrf','synthetic-account')).rejects.toThrow('Выход временно недоступен');
});
it('preserves cancellation while reading the response body',async()=>{
 const controller=new AbortController();const reason=new Error('Profile reset cancelled');
 vi.stubGlobal('fetch',vi.fn(async()=>({json:async()=>{controller.abort(reason);throw new SyntaxError('Interrupted body');}})));
 await expect(accountRequest('me',undefined,undefined,undefined,controller.signal)).rejects.toBe(reason);
});

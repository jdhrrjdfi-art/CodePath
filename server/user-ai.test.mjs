import {it,expect,vi} from 'vitest';
import {sealAiKey,openAiKey,requestUserAi} from '../workers/user-ai.mjs';
it('encrypts each key with account-bound authentication',async()=>{
 const secret='CHANGEME'.repeat(5);const cipher=await sealAiKey(secret,'alice','fixture-key-value');expect(cipher).not.toContain('fixture-key-value');expect(await openAiKey(secret,'alice',cipher)).toBe('fixture-key-value');await expect(openAiKey(secret,'bob',cipher)).rejects.toThrow();
});
it('uses fixed provider endpoints without accepting an arbitrary URL',async()=>{
 const send=vi.fn(async()=>Response.json({choices:[{message:{content:'{"text":"ok"}'}}]}));
 await requestUserAi({provider:'openai',model:'model',key:'fixture-key-value',instructions:'test',context:{},send});
 expect(send.mock.calls[0][0]).toBe('https://api.openai.com/v1/chat/completions');
 await expect(requestUserAi({provider:'openai',model:'../bad',key:'fixture-key-value',instructions:'test',context:{},send})).rejects.toThrow();
 await expect(requestUserAi({provider:'custom',model:'model',key:'fixture-key-value',instructions:'test',context:{},send})).rejects.toThrow();
});

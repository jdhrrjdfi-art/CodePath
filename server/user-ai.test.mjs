import {it,expect,vi} from 'vitest';
import {portableState} from '../src/accounts/portable-state.js';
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

for(const [provider,host,header] of [
 ['openai','api.openai.com','Authorization'],['openrouter','openrouter.ai','Authorization'],
 ['google','generativelanguage.googleapis.com','x-goog-api-key'],['anthropic','api.anthropic.com','x-api-key'],
])it('keeps the selected '+provider+' request isolated and redacts rejected credentials',async()=>{
 const key=crypto.randomUUID()+crypto.randomUUID();
 const content='{"text":"ok"}';
 const result=provider==='google'?{candidates:[{content:{parts:[{text:content}]}}],usageMetadata:{promptTokenCount:100,candidatesTokenCount:20}}
  :provider==='anthropic'?{content:[{type:'text',text:content}],usage:{input_tokens:100,output_tokens:20}}
  :{choices:[{message:{content}}],usage:{prompt_tokens:100,completion_tokens:20}};
 const send=vi.fn(async()=>Response.json(result));
 const response=await requestUserAi({provider,model:'model',key,instructions:'Use the requested language',context:{language:'ruby',locale:'ru'},send});
 expect(response).toBe(content);expect(send).toHaveBeenCalledTimes(1);
 const [url,options]=send.mock.calls[0];
 expect(new URL(url).host).toBe(host);expect(url).not.toContain(key);
 expect(options.headers[header]).toBe(header==='Authorization'?'Bearer '+key:key);
 expect(options.body).toContain('ruby');expect(options.body).not.toContain(key);expect(options.redirect).toBe('manual');
 const accounted=await requestUserAi({provider,model:'model',key,instructions:'test',context:{},send,withUsage:true});
 expect(accounted.usage).toEqual({prompt_tokens:100,completion_tokens:20});
 const rejected=vi.fn(async()=>Response.json({error:{message:key}},{status:401}));
 await expect(requestUserAi({provider,model:'model',key,instructions:'test',context:{},send:rejected}))
  .rejects.toMatchObject({message:'AI provider rejected request',status:401});
 expect(rejected).toHaveBeenCalledTimes(1);
 const exported=portableState({settings:{theme:'light',fontSize:18,wordWrap:true,apiKey:key},
  aiSetup:{mode:'api',api:{provider,model:'model',key}},aiConsent:{enabled:true}});
 expect(JSON.stringify(exported)).not.toContain(key);
 expect(exported).not.toHaveProperty('aiSetup');
});

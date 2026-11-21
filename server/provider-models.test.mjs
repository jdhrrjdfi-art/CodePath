import {expect,it,vi} from 'vitest';
import {apiModelId} from '../src/ai/provider-models.mjs';
import {StructuredCloudProvider} from './cloud-adapters.mjs';
it.each(['',null,42,{},'name with spaces','x'.repeat(201)])('rejects malformed model IDs rather than silently substituting a default (%s)',value=>{
 expect(()=>apiModelId('openrouter',value)).toThrow();
});
it.each(['https://api.example.com/v1','https://api.example.com/v1/chat/completions/'])('accepts compatible API roots and complete completion addresses (%s)',async apiBase=>{
 const fetchImpl=vi.fn(async()=>Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({nonce:'synthetic'})}}]}));
 const provider=new StructuredCloudProvider({provider:'compatible',apiKey:'placeholder',model:'chosen-model',apiBase,fetchImpl});
 await provider.respond({intent:'connection-check',nonce:'synthetic'},new AbortController().signal);
 expect(fetchImpl.mock.calls[0][0]).toBe('https://api.example.com/v1/chat/completions');expect(JSON.parse(fetchImpl.mock.calls[0][1].body).model).toBe('chosen-model');
});

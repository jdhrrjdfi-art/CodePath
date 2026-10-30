import {expect,it,vi} from 'vitest';
import {structuredFetch} from './structured-request.mjs';
const schema={type:'object',properties:{nonce:{type:'string'}}};
const options=body=>({method:'POST',redirect:'error',headers:{Authorization:'Bearer synthetic'},signal:new AbortController().signal,body:JSON.stringify(body)});
const rejected=()=>Response.json({error:{param:'response_format',message:'json_schema is not supported by this model'}},{status:400});
it.each([
 ['chat',{messages:[{role:'system',content:'Teacher'}],response_format:{type:'json_schema',json_schema:{schema}}}],
 ['anthropic',{system:'Teacher',messages:[],output_config:{format:{type:'json_schema',schema}}}],
 ['responses',{instructions:'Teacher',text:{format:{type:'json_schema',schema}}}],
])('negotiates %s once and retains endpoint, cancellation and authentication',async(kind,body)=>{
 const fetch=vi.fn().mockResolvedValueOnce(rejected()).mockResolvedValue(Response.json({ok:true})),caps={},input=options(body);
 await structuredFetch(fetch,'https://example.com/api',input,caps);expect(fetch).toHaveBeenCalledTimes(2);
 const fallback=fetch.mock.calls[1];expect(fallback[0]).toBe('https://example.com/api');expect(fallback[1].headers).toEqual(input.headers);expect(fallback[1].signal).toBe(input.signal);
 const wire=JSON.parse(fallback[1].body);expect(JSON.stringify(wire)).toContain('Return only one JSON object');expect(wire.response_format?.type??wire.text?.format?.type??'json_object').toBe('json_object');expect(caps[kind]).toBe(kind==='anthropic'?2:1);
 await structuredFetch(fetch,'https://example.com/api',input,caps);expect(fetch).toHaveBeenCalledTimes(3);expect(fetch.mock.calls[2][1].body).toBe(fallback[1].body);
});
it.each([401,402,429,500,503])('does not retry HTTP%s',async status=>{
 const fetch=vi.fn().mockResolvedValue(Response.json({error:{message:'json_schema unsupported'}},{status}));
 await structuredFetch(fetch,'https://example.com',options({messages:[{role:'system',content:'Teacher'}],response_format:{type:'json_schema',json_schema:{schema}}}),{});expect(fetch).toHaveBeenCalledTimes(1);
});
it('does not hide unrelated validation errors or retry unbounded error bodies',async()=>{
 for(const response of [Response.json({error:{param:'model',message:'Invalid model'}},{status:400}),Response.json({error:{message:'json_schema unsupported '+'.'.repeat(9000)}},{status:400})]){
  const fetch=vi.fn().mockResolvedValue(response);const returned=await structuredFetch(fetch,'https://example.com',options({messages:[{role:'system',content:'Teacher'}],response_format:{type:'json_schema',json_schema:{schema}}}),{});expect(fetch).toHaveBeenCalledTimes(1);expect((await returned.json()).error.message).toBeTruthy();
 }
});
it('supports APIs rejecting both schema and JSON mode, caches prompt mode and never exceeds three requests',async()=>{
 const body={messages:[{role:'user',content:'Teach'}],response_format:{type:'json_schema',json_schema:{schema}}};
 const fetch=vi.fn().mockImplementation(async(_url,options)=>JSON.parse(options.body).response_format?rejected():Response.json({ok:true})),caps={};
 expect((await structuredFetch(fetch,'https://example.com',options(body),caps)).ok).toBe(true);
 expect(fetch).toHaveBeenCalledTimes(3);expect(caps.chat).toBe(2);
 const fallback=JSON.parse(fetch.mock.calls[2][1].body);expect(fallback.response_format).toBeUndefined();expect(fallback.messages[0].role).toBe('system');expect(fallback.messages[0].content).toContain(JSON.stringify(schema));
 await structuredFetch(fetch,'https://example.com',options(body),caps);expect(fetch).toHaveBeenCalledTimes(4);
 expect(body.messages).toHaveLength(1);
});
it('preserves cancellation between negotiated requests',async()=>{
 const controller=new AbortController(),fetch=vi.fn().mockImplementation(async()=>{controller.abort();return rejected();});
 await expect(structuredFetch(fetch,'https://example.com',{...options({messages:[],response_format:{type:'json_schema',json_schema:{schema}}}),signal:controller.signal},{})).rejects.toThrow();expect(fetch).toHaveBeenCalledTimes(1);
});
it('negotiates JSON-only APIs while preserving routing and free-price restrictions',async()=>{
 const body={model:'chosen-model',messages:[{role:'system',content:'Existing schema instructions'}],response_format:{type:'json_object'},provider:{allow_fallbacks:false,max_price:{prompt:0}},plugins:[]};
 const fetch=vi.fn().mockResolvedValueOnce(Response.json({error:{message:'response_format is not supported'}},{status:422})).mockResolvedValue(Response.json({ok:true}));
 await structuredFetch(fetch,'https://example.com',options(body),{});
 expect(fetch).toHaveBeenCalledTimes(2);const next=JSON.parse(fetch.mock.calls[1][1].body);expect(next).toEqual({...body,response_format:undefined});expect(body.response_format.type).toBe('json_object');
});
it('retains a direct JSON schema used by the Cloudflare adapter',async()=>{
 const body={messages:[{role:'system',content:'Teacher'}],response_format:{type:'json_schema',json_schema:schema}};
 const fetch=vi.fn().mockResolvedValueOnce(rejected()).mockResolvedValue(Response.json({ok:true}));
 await structuredFetch(fetch,'https://example.com',options(body),{});expect(JSON.parse(fetch.mock.calls[1][1].body).messages[0].content).toContain(JSON.stringify(schema));
});

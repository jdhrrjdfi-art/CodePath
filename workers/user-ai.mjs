const enc=new TextEncoder();
const encode=bytes=>btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/u,'');
const decode=value=>Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/').padEnd(Math.ceil(value.length/4)*4,'=')),c=>c.charCodeAt(0));
async function encryptionKey(secret){if(typeof secret!=='string'||secret.length<32)throw new Error('AI encryption unavailable');return crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',enc.encode(secret)),{name:'AES-GCM'},false,['encrypt','decrypt']);}
export async function sealAiKey(secret,userId,value){const iv=crypto.getRandomValues(new Uint8Array(12));const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(userId)},await encryptionKey(secret),enc.encode(value));return encode(iv)+'.'+encode(new Uint8Array(data));}
export async function openAiKey(secret,userId,sealed){const [iv,data]=sealed.split('.');return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(iv),additionalData:enc.encode(userId)},await encryptionKey(secret),decode(data)));}
export async function requestUserAi({provider,model,key,instructions,context,maxTokens=500,send=fetch,signal,timeoutMs=30000,withUsage=false}){
 const safeModel=/^[A-Za-z0-9._:/-]{1,120}$/u.test(model);if(!safeModel||model.includes('..'))throw new Error('Invalid model');
 let url,headers={'Content-Type':'application/json'},body;
 if(provider==='openai'||provider==='openrouter'){
  url=provider==='openai'?'https://api.openai.com/v1/chat/completions':'https://openrouter.ai/api/v1/chat/completions';headers.Authorization='Bearer '+key;
  body={model,messages:[{role:'system',content:instructions},{role:'user',content:JSON.stringify(context)}],max_tokens:maxTokens,temperature:0.3,response_format:{type:'json_object'}};
 }else if(provider==='google'){
  url='https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(model)+':generateContent';headers['x-goog-api-key']=key;
  body={systemInstruction:{parts:[{text:instructions}]},contents:[{role:'user',parts:[{text:JSON.stringify(context)}]}],generationConfig:{maxOutputTokens:maxTokens,temperature:0.3,responseMimeType:'application/json'}};
 }else if(provider==='anthropic'){
  url='https://api.anthropic.com/v1/messages';headers['x-api-key']=key;headers['anthropic-version']='2023-06-01';
  body={model,system:instructions,messages:[{role:'user',content:JSON.stringify(context)}],max_tokens:maxTokens,temperature:0.3};
 }else throw new Error('Unsupported provider');
 const response=await send(url,{method:'POST',headers,body:JSON.stringify(body),redirect:'manual',signal:signal?AbortSignal.any([signal,AbortSignal.timeout(timeoutMs)]):AbortSignal.timeout(timeoutMs)});
 if(!response.ok){const e=new Error('AI provider rejected request');e.status=response.status;throw e;}
 const result=await response.json();const content=provider==='google'?result.candidates?.[0]?.content?.parts?.find(x=>typeof x.text==='string')?.text:provider==='anthropic'?result.content?.find(x=>x.type==='text')?.text:result.choices?.[0]?.message?.content;
 if(typeof content!=='string'||content.length>50000)throw new Error('Invalid provider response');
 if(!withUsage)return content;
 const usage=result.usage??result.usageMetadata??{};
 return {response:content,usage:{prompt_tokens:usage.prompt_tokens??usage.input_tokens??usage.promptTokenCount,
   completion_tokens:usage.completion_tokens??usage.output_tokens??usage.candidatesTokenCount}};

}

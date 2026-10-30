// Negotiate only an explicitly rejected output format, never quota, network,
// authentication or content-validation failures. Capabilities belong to one
// provider/model instance and disappear when that connection changes.
async function rejectedFormat(response){
 if(![400,422].includes(response.status)||!response.headers.get('content-type')?.includes('application/json'))return false;
 // Inspect a copy: callers still need the original error body for diagnostics.
 const reader=response.clone().body?.getReader();if(!reader)return false;
 const chunks=[];let size=0;
 try{
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>8192){void reader.cancel().catch(()=>{});return false;}chunks.push(value);}
  const payload=JSON.parse(Buffer.concat(chunks).toString('utf8')),error=payload.error;
  if(!error||typeof error.message!=='string')return false;
  const diagnostic=[error.param,error.code,error.message].filter(value=>typeof value==='string').join(' ');
  return /response_format|json_schema|structured.?output|output_config|text\.format/i.test(diagnostic)&&/unsupported|not supported|does(?: not|n't) support|unknown (?:parameter|field)|unrecognized (?:parameter|field)|supported values/i.test(diagnostic);
 }catch{return false;}finally{reader.releaseLock();}
}
function looseBody(body,kind,promptOnly=false){
 const next=structuredClone(body);
 const schema=kind==='chat'?(body.response_format.json_schema?.schema??body.response_format.json_schema):kind==='anthropic'?body.output_config.format.schema:body.text.format.schema;
 // Providers already sending JSON mode include their schema in instructions.
 const guidance=schema?'\nReturn only one JSON object matching this schema, without Markdown or extra text:\n'+JSON.stringify(schema):'';
 if(kind==='chat'){
  if(promptOnly)delete next.response_format;else next.response_format={type:'json_object'};
  const system=next.messages.find(message=>message.role==='system');
  if(system)system.content+=guidance;else if(guidance)next.messages.unshift({role:'system',content:guidance.trim()});
 }else if(kind==='anthropic'){delete next.output_config;next.system+=guidance;}
 else{next.text={...next.text};if(promptOnly)delete next.text.format;else next.text.format={type:'json_object'};next.instructions=(next.instructions??'')+guidance;}
 return next;
}
export async function structuredFetch(fetchImpl,endpoint,options,capabilities){
 const body=JSON.parse(options.body);
 const kind=['json_schema','json_object'].includes(body.response_format?.type)?'chat':body.output_config?.format?.type==='json_schema'?'anthropic':body.text?.format?.type==='json_schema'?'responses':null;
 if(!kind)return fetchImpl(endpoint,options);
 // At most three requests: strict schema, JSON mode, schema in instructions.
 // Only explicit protocol rejection permits another request. All returned
 // material still goes through the same independent schema/runtime checks.
 const initialLevel=body.response_format?.type==='json_object'?1:0;
 let level=Math.max(initialLevel,capabilities[kind]===true?1:capabilities[kind]??0);
 for(;level<=2;level++){
  options.signal?.throwIfAborted();
  const response=await fetchImpl(endpoint,level===initialLevel?options:{...options,body:JSON.stringify(looseBody(body,kind,level===2))});
  if(level===2||!await rejectedFormat(response))return response;
  if(kind==='anthropic')level=1;
  capabilities[kind]=level+1;
 }
}

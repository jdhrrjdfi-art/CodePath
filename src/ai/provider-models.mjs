// Public defaults, not an allow-list. Model availability is checked by the
// selected provider using the user's explicit connection settings.
/** @type {Record<string,string|undefined>} */
export const defaultApiModels={openrouter:'google/gemma-4-31b-it:free',cloudflare:'@cf/qwen/qwen3.8-27b'};
export function apiModelId(provider,value){
 const model=value===undefined?defaultApiModels[provider]:typeof value==='string'?value.trim():null;
 if(typeof model!=='string'||!model||model.length>200||!/^[@A-Za-z0-9][A-Za-z0-9._:/-]*$/.test(model))throw new Error('Choose a valid model ID');
 return model;
}

// Editable suggestions for the connection form only.
/** @type {Record<string,string|undefined>} */
export const suggestedApiModels={...defaultApiModels,openai:'gpt-4.1-mini',google:'gemini-2.5-flash',anthropic:'claude-sonnet-4-6'};

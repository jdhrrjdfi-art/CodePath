// Identify the destination locally. Never test a credential against multiple services.
export function apiProvider(key: string, model: string) {
  const token = key.trim();
  if (/^sk-or-v1-[\w-]+$/.test(token)) return 'openrouter';
  if (/^sk-ant-[\w-]+$/.test(token)) return 'anthropic';
  if (/^AIza[\w-]+$/.test(token)) return 'google';
  if (/^sk-(?:proj-|svcacct-)[\w-]+$/.test(token)) return 'openai';
  if (/^sk-[a-zA-Z0-9]+$/.test(token) && /^(?:gpt-|o[134](?:-|$)|chatgpt-)/.test(model.trim())) return 'openai';
  return null;
}

export interface DeviceReply { id: string; state: 'preparing' | 'loading' | 'generating' | 'complete' | 'error' | 'cancelled'; text?: string; error?: string; tokens?: number; durationMs?: number }
interface DeviceChannel { postMessage(message: string): void; onmessage: ((event: MessageEvent<string>) => void) | null }
declare global { interface Window { CodePathDeviceAssistant?: DeviceChannel } }
let current: { id: string; receive: (reply: DeviceReply) => void } | null = null;
export function hasDeviceAssistant() { return Boolean(window.CodePathDeviceAssistant); }
export function askDeviceAssistant(question: string, context: string, consent: boolean, receive: (reply: DeviceReply) => void) {
  const channel = window.CodePathDeviceAssistant;
  if (!channel || !consent) throw new Error('Встроенный помощник недоступен или нет согласия.');
  if (current) throw new Error('Дождись завершения предыдущего запроса.');
  if (!question.trim() || question.length > 600 || context.length > 1800) throw new Error('Сократи вопрос или контекст.');
  const id = crypto.randomUUID();
  current = { id, receive };
  channel.onmessage = event => {
    let reply: DeviceReply;
    try { reply = JSON.parse(event.data); } catch { return; }
    if (reply.id !== current?.id || !['preparing','loading','generating','complete','error','cancelled'].includes(reply.state)) return;
    if (reply.state === 'complete' && (typeof reply.text !== 'string' || reply.text.length > 8000)) return;
    const callback = current.receive;
    if (['complete','error','cancelled'].includes(reply.state)) current = null;
    callback(reply);
  };
  try { channel.postMessage(JSON.stringify({ id, action: 'ask', question, context, consent: true })); }
  catch (error) { current = null; throw error; }
  return () => {
    if (current?.id !== id) return;
    current = null;
    channel.postMessage(JSON.stringify({ id, action: 'cancel' }));
  };
}

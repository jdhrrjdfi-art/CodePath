export interface DeviceReply { id: string; state: 'preparing' | 'loading' | 'generating' | 'complete' | 'error' | 'cancelled'; text?: string; error?: string; progress?: number; tokens?: number; durationMs?: number }
interface DeviceChannel { postMessage(message: string): void; onmessage: ((event: MessageEvent<string>) => void) | null }
declare global { interface Window { CodePathDeviceAssistant?: DeviceChannel } }
type NativeReply = Omit<DeviceReply, 'state'> & { state: DeviceReply['state'] | 'catalog' | 'selected' | 'removed' | 'paused' | 'preparing-download' | 'downloading' | 'verifying' | 'installed' | 'failed' | 'saved'; payload?: unknown };
const pending = new Map<string, (reply: NativeReply) => void>();
const activeAsks = new Set<string>();
function markAsk(id: string, active: boolean) {
  if (active) activeAsks.add(id); else activeAsks.delete(id);
  document.documentElement.toggleAttribute("data-device-generating", activeAsks.size > 0);
}
let listenerInstalled = false;
function prepareListener(channel: DeviceChannel) {
  if (listenerInstalled) return;
  listenerInstalled = true;
  channel.onmessage = event => {
    let reply: NativeReply;
    try { reply = JSON.parse(event.data); } catch { return; }
    if (typeof reply.id !== 'string' || typeof reply.state !== 'string') return;
    const callback = pending.get(reply.id);
    if (!callback) return;
    if (['complete','error','cancelled','catalog','selected','removed','paused','installed','failed','saved'].includes(reply.state)) {
      pending.delete(reply.id);
      if (activeAsks.has(reply.id)) markAsk(reply.id, false);
    }
    callback(reply);
  };
}
export function hasDeviceAssistant() { return Boolean(window.CodePathDeviceAssistant); }
export function askDeviceAssistant(question: string, context: string, consent: boolean, receive: (reply: DeviceReply) => void, options?: { lesson?: boolean; tasksOnly?: boolean; timeoutMs?: number }) {
  const channel = window.CodePathDeviceAssistant;
  if (!channel || !consent) throw new Error('Встроенный помощник недоступен или нет согласия.');
  if ([...pending.keys()].some(id => id.startsWith('ask-'))) throw new Error('Дождись завершения предыдущего запроса.');
  if (!question.trim() || question.length > 600 || context.length > 1800) throw new Error('Сократи вопрос или контекст.');
  const id = 'ask-' + crypto.randomUUID();
  const timeoutMs = options?.lesson ? Math.max(1000, Math.min(options.timeoutMs ?? 180000, 600000)) : undefined;
  let timeout: number | undefined;
  prepareListener(channel);
  pending.set(id, reply => {
    if (['complete','error','cancelled'].includes(reply.state) && timeout !== undefined) window.clearTimeout(timeout);
    if (['preparing','loading','generating','complete','error','cancelled'].includes(reply.state)) receive(reply as DeviceReply);
  });
  markAsk(id, true);
  try { channel.postMessage(JSON.stringify({ id, action: 'ask', question, context, consent: true, ...(options?.lesson ? { lesson: true, ...(options.tasksOnly ? { tasksOnly: true } : {}) } : {}) })); }
  catch (error) { pending.delete(id); markAsk(id, false); throw error; }
  if (timeoutMs !== undefined && pending.has(id)) timeout = window.setTimeout(() => {
    if (!pending.delete(id)) return;
    markAsk(id, false);
    try { channel.postMessage(JSON.stringify({ id, action: 'cancel' })); } catch { /* The request is already timed out locally. */ }
    receive({ id, state: 'error', error: 'Время ожидания ответа истекло. Попробуй ещё раз.' });
  }, timeoutMs);
  return () => {
    if (!pending.has(id)) return;
    if (timeout !== undefined) window.clearTimeout(timeout);
    pending.delete(id);
    markAsk(id, false);
    channel.postMessage(JSON.stringify({ id, action: 'cancel' }));
  };
}

export function requestDeviceModel(action: 'catalog' | 'download' | 'pause' | 'select' | 'remove', modelId: string | undefined, receive: (reply: NativeReply) => void) {
  const channel = window.CodePathDeviceAssistant;
  if (!channel) throw new Error('В этой сборке нет загрузчика локальных моделей.');
  const id = 'model-' + crypto.randomUUID();
  prepareListener(channel);
  pending.set(id, receive);
  try { channel.postMessage(JSON.stringify({ id, action, ...(modelId ? { modelId } : {}) })); }
  catch (error) { pending.delete(id); throw error; }
  return (pauseDownload = true) => { pending.delete(id); if (pauseDownload && action === 'download') channel.postMessage(JSON.stringify({ id, action: 'pause' })); };
}

export function requestDeviceModelOnce(action: 'catalog' | 'select' | 'remove', modelId?: string): Promise<NativeReply> {
  return new Promise((resolve, reject) => {
    try {
      requestDeviceModel(action, modelId, reply => {
        if (reply.state === 'error') reject(new Error((reply.payload as { error?: string } | undefined)?.error || 'Не удалось выполнить действие с моделью'));
        else if (reply.state === 'catalog' || reply.state === 'selected' || reply.state === 'removed') resolve(reply);
      });
    } catch (error) { reject(error); }
  });
}

export function saveDeviceJson(name: string, json: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const channel = window.CodePathDeviceAssistant;
    if (!channel) { reject(new Error('Сохранение файлов недоступно в этой сборке')); return; }
    if (new Blob([json]).size > 2_000_000) { reject(new Error('Файл истории слишком большой')); return; }
    const id = 'file-' + crypto.randomUUID();
    prepareListener(channel);
    pending.set(id, reply => {
      if (reply.state === 'saved' || reply.state === 'cancelled') resolve();
      else if (reply.state === 'error') reject(new Error(reply.error || 'Не удалось сохранить файл'));
    });
    try { channel.postMessage(JSON.stringify({ id, action: 'save-json', name, json })); }
    catch (error) { pending.delete(id); reject(error); }
  });
}

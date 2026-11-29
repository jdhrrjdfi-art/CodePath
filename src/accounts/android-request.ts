type AccountBridge = {
  postMessage: (message: string) => void;
  onmessage: ((event: MessageEvent<string>) => void) | null;
};
type Reply = { id: string; status: number; body: Record<string, unknown> };
const pending = new Map<string, { resolve: (reply: Reply) => void; reject: (error: unknown) => void }>();
let connected: AccountBridge | undefined;

export function androidAccounts() {
  if (typeof window === 'undefined') return undefined;
  return (window as Window & { CodePathAccounts?: AccountBridge }).CodePathAccounts;
}

export function androidAccountRequest(path: string, body?: unknown, csrf?: string, accountId?: string, signal?: AbortSignal) {
  const bridge = androidAccounts();
  if (!bridge) return Promise.reject(new Error('Сервис аккаунтов недоступен'));
  if (connected !== bridge) {
    connected = bridge;
    bridge.onmessage = event => {
      try {
        const reply = JSON.parse(event.data) as Reply;
        pending.get(reply.id)?.resolve(reply);
      } catch { /* Invalid messages expire with the request timeout. */ }
    };
  }
  return new Promise<Reply>((resolve, reject) => {
    if (signal?.aborted) { reject(signal.reason); return; }
    const id = crypto.randomUUID();
    const finish = () => {
      window.clearTimeout(timer);
      pending.delete(id);
      signal?.removeEventListener('abort', abort);
    };
    const abort = () => { finish(); reject(signal?.reason); };
    const timer = window.setTimeout(() => {
      finish();
      reject(new Error('Сервис аккаунтов временно недоступен, попробуй позже'));
    }, 45000);
    pending.set(id, {
      resolve: reply => { finish(); resolve(reply); },
      reject: error => { finish(); reject(error); },
    });
    signal?.addEventListener('abort', abort, { once: true });
    try {
      bridge.postMessage(JSON.stringify({
        id, path, method: body === undefined ? 'GET' : 'POST',
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        'X-CodePath-Csrf': csrf ?? '',
        'X-CodePath-Account-Id': accountId ?? '',
      }));
    } catch (error) { pending.get(id)?.reject(error); }
  });
}

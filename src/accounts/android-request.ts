type AccountBridge = {
  postMessage: (message: string) => void;
  onmessage: ((event: MessageEvent<string>) => void) | null;
};
type Reply = { beforeSend?: boolean; id: string; status: number; body: Record<string, unknown> };
const pending = new Map<string, { resolve: (reply: Reply) => void; reject: (error: unknown) => void }>();
const connected = new WeakSet<AccountBridge>();

// Keep network failures distinct from invalid credentials and model availability.
export function serviceFailure(body: Record<string,unknown>, status:number) {
  const en=document.documentElement.lang==='en';
  const detail=typeof body.phase==='string' && ['start','dns','tcp','tls','http1','h2','body'].includes(body.phase)
    ? ' · '+body.phase.toUpperCase() : '';
  return describe()+detail;
  function describe() {
  switch(body.connection){
    case 'dns': return en?'Cannot resolve cpdth.pages.dev':'Не удалось найти сервер cpdth.pages.dev';
    case 'tls': return en?'Cannot establish a secure connection':'Не удалось установить защищённое соединение';
    case 'timeout': return en?'CodePath timed out':'Сервер CodePath не ответил вовремя';
    case 'response': return en?'Unexpected server response':'Сервер вернул неожиданный ответ';
    case 'network':
      if(!navigator.onLine) return en?'You are offline':'Нет подключения к интернету';
      return en?'Cannot connect to cpdth.pages.dev':'Нет соединения с cpdth.pages.dev';
    default: return (en?'CodePath service error':'Ошибка сервиса CodePath')+' (HTTP '+status+')';
  }
  }
}

export function androidSignIn() {
  if (typeof window === 'undefined') return undefined;
  return (window as Window & { CodePathSignIn?: AccountBridge }).CodePathSignIn;
}

export function androidAccounts() {
  if (typeof window === 'undefined') return undefined;
  return (window as Window & { CodePathAccounts?: AccountBridge }).CodePathAccounts;
}

export function androidAccountRequest(path: string, body?: unknown, csrf?: string, accountId?: string, signal?: AbortSignal) {
  const bridge = androidAccounts();
  if (!bridge) return Promise.reject(new Error('Сервис аккаунтов недоступен'));
  const read = (retry:boolean) => send(bridge, { retry,
    path, method: body === undefined ? 'GET' : 'POST',
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    'X-CodePath-Csrf': csrf ?? '',
    'X-CodePath-Account-Id': accountId ?? '',
  }, signal);
  return retryRead(read, body === undefined && (path==='config'||path==='me'),signal, path==='email/start' && body!==undefined);
}

// Android can resume before the system has restored its network route.
// Retry only side-effect-free reads. Never repeat a login code or a model request.
async function retryRead(read:(retry:boolean)=>Promise<Reply>, safe:boolean, signal?:AbortSignal|null, retryUnsent=false) {
  const started=performance.now();
  let result=await read(false);
  if (!safe) {
    // Only the native transport can assert that no HTTP headers left the device.
    // Never retry a server response, ambiguous disconnect or a cancelled request.
    if (!retryUnsent || result.beforeSend!==true || result.status!==503 ||
        !['dns','network','timeout'].includes(String(result.body.connection)) || signal?.aborted) return result;
    await new Promise(resolve=>setTimeout(resolve,350));
    if (signal?.aborted) throw signal.reason;
    return read(true);
  }
  // Android's online event can precede DNS/network validation by seconds.
  // Bound the retry window to leave time for the final native call.
  for (const delay of [300,900,1800]) {
    if (![502,503,504].includes(result.status) || signal?.aborted ||
        result.body.connection==='tls' || result.body.connection==='response' ||
        performance.now()-started+delay>6300) break;
    if (delay>300 && !result.body.connection) break;
    await new Promise(resolve=>setTimeout(resolve,delay));
    if (signal?.aborted) throw signal.reason;
    result=await read(true);
  }
  return result;
}

export function androidTutor() {
  if (typeof window === 'undefined') return undefined;
  return (window as Window & { CodePathTutor?: AccountBridge }).CodePathTutor;
}

export async function androidTutorRequest(bridge: AccountBridge, path: string, init: RequestInit) {
  const headers = new Headers(init.headers);
  const reply = await retryRead(retry=>send(bridge, { retry,
    path, method: init.method ?? 'GET',
    ...(typeof init.body === 'string' ? { body: init.body } : {}),
    'X-CodePath-Session': headers.get('X-CodePath-Session') ?? '',
    'X-CodePath-Request-Id': headers.get('X-CodePath-Request-Id') ?? '',
    'X-CodePath-Job-Owner': headers.get('X-CodePath-Job-Owner') ?? '',
  }, init.signal, true), (init.method ?? 'GET')==='GET' && path.startsWith('/api/tutor/status'),init.signal, path==='/api/tutor' && init.method==='POST');
  if (reply.body.connection) throw new Error(serviceFailure(reply.body,reply.status));
  return Response.json(reply.body, { status: reply.status });
}

function send(bridge: AccountBridge, message: Record<string,string|boolean>, signal?: AbortSignal | null, tutor = false) {
  if (!connected.has(bridge)) {
    connected.add(bridge);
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
      reject(new Error(tutor ? 'Наставник недоступен' : 'Сервис аккаунтов временно недоступен, попробуй позже'));
    }, tutor ? 110000 : 45000);
    pending.set(id, {
      resolve: reply => { finish(); resolve(reply); },
      reject: error => { finish(); reject(error); },
    });
    signal?.addEventListener('abort', abort, { once: true });
    try {
      bridge.postMessage(JSON.stringify({ id, ...message }));
    } catch (error) { pending.get(id)?.reject(error); }
  });
}

// Android can report an unvalidated network long after HTTPS starts working.
// Retry discovery once on a cold start, then only on resume or reconnection.
export function onServiceRecovery(retry:()=>void, cold:boolean) {
  const resume=()=>{if (!document.hidden) retry();};
  const timer=cold ? window.setTimeout(resume,4000) : undefined;
  window.addEventListener('online',resume);
  document.addEventListener('visibilitychange',resume);
  return ()=>{
    window.clearTimeout(timer);
    window.removeEventListener('online',resume);
    document.removeEventListener('visibilitychange',resume);
  };
}

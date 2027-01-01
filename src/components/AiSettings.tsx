import { androidTutor, serviceFailure } from '../accounts/android-request';
import { fetchTutor, previewServer } from '../ai/tutor-fetch';
import { useCallback, useEffect, useState } from 'react';
import { Check, Cloud, KeyRound } from 'lucide-react';
import { isAndroidPreview, isAndroidSharedServer } from '../platform/environment';
import { useGeneration } from '../state/generation-context';
import { loadProfile } from '../storage/database';
import { useLearning } from '../state/learning-context';
import { useAccounts } from '../accounts/account-context';
import { accountRequest } from '../accounts/request';
import type { AiSetupChoice } from '../domain/preferences';
import { apiProvider } from '../ai/api-provider';
import { suggestedApiModels } from '../ai/provider-models.mjs';
import { t } from '../i18n/locale';
import { Button } from './ui';
import { AiSetup } from './AiSetup';
import './ai-setup.css';

type Props = { onboarding?: boolean; onConnectionChange?: (choice?: AiSetupChoice) => void };
type Provider = NonNullable<ReturnType<typeof apiProvider>>;
type SavedApi = { provider: Provider; model: string; active: boolean };
type Status = {
  available: boolean; session?: string; engine?: string; model?: string;
  service?: { routes: { cooldownUntil: number }[] }; serverNow?: number;
  setupMode?: string; modelId?: AiSetupChoice['modelId']; budgetApplies?: boolean;
};
const serverChoice: AiSetupChoice = {
  mode: 'api', modelId: 'qwen3-4b-q4km',
  api: { provider: 'cloudflare', model: 'auto', apiBase: '', accountId: '' },
};
const providers = { openrouter: 'OpenRouter', openai: 'OpenAI', google: 'Google Gemini', anthropic: 'Anthropic' };

function isServerPool(status: Status) {
  return status.budgetApplies !== false && status.engine === 'cloudflare' && status.model === 'auto';
}

async function checkServer(signal: AbortSignal, personal = false): Promise<Status> {
  const response = await fetchTutor(previewServer && !personal ? '/api/server-tutor/status?model=auto&routes=1' : '/api/tutor/status?model=auto&routes=1', { signal, cache: 'no-store' });
  if (!response.ok) {
    const body=await response.json().catch(()=>({}));
    throw new Error(androidTutor()?serviceFailure(body,response.status):'');
  }
  const status: Status = await response.json();
  if (status.available !== true || typeof status.session !== 'string' || !status.session) throw new Error();
  if (status.service && !status.service.routes.some(route => route.cooldownUntil <= (status.serverNow ?? Date.now()))) {
    throw new Error(document.documentElement.lang==='en'?'All models are busy. Try again shortly.':'Все модели сейчас заняты. Повтори через минуту.');
  }
  return status;
}

// Development uses the existing loopback tutor. Keys live only in that process.
async function previewSelect(input: Record<string, unknown>) {
  const response = await fetch('/api/tutor/setup', { cache: 'no-store' });
  if (!response.ok) throw new Error();
  const { session } = await response.json();
  const selected = await fetch('/api/tutor/setup/select', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CodePath-Session': session },
    body: JSON.stringify({ ...input, preview: true }),
  });
  if (selected.status === 429) throw new Error('Квота провайдера исчерпана');
  if (!selected.ok) throw new Error();
}

export function AiSettings({ onboarding = false, onConnectionChange }: Props = {}) {
  const { profile, saveAiSetup } = useLearning();
  const generation = useGeneration();
  const account = useAccounts();
  const [choice, setChoice] = useState(profile.aiSetup ?? profile.aiSetupDemo);
  const beforeDisable = async () => {
    const previous = profile.aiSetup ?? choice;
    // Legacy profiles can grant consent before saving a setup choice.
    await saveAiSetup(previous ? { ...previous, mode: 'none' } : { mode: 'none', modelId: serverChoice.modelId });
    const saved = await loadProfile();
    if (saved?.aiSetup?.mode !== 'none' || saved.aiConsent?.enabled) throw new Error('Permission revocation not saved');
    await generation.stopForModeChange();
  };
  const ready = useCallback((value: boolean) => {
    if (value && choice) void saveAiSetup(choice);
    if (onboarding) onConnectionChange?.(value ? choice : undefined);
  }, [choice, saveAiSetup, onboarding, onConnectionChange]);
  const installed = isAndroidPreview() && !isAndroidSharedServer();
  const localPicker = installed ? <AiSetup canDisable={!onboarding && !!profile.aiConsent?.enabled && profile.aiSetup?.mode !== 'api'}
    beforeDisable={beforeDisable} value={choice?.mode === 'local' ? choice : undefined} onChange={setChoice} onReady={ready}/> : null;
  if (installed && !androidTutor()) return <section className={'settings-section' + (onboarding ? ' onboarding-ai-settings' : '')} id="ai-settings">
    {!onboarding && <h2>{t('Настройки ИИ')}</h2>}
    {localPicker}
  </section>;
  return <WebAiSettings key={account.user?.id} onboarding={onboarding} onConnectionChange={onConnectionChange}
    beforeDisable={beforeDisable} localPicker={localPicker} />;
}

function WebAiSettings({ onboarding, onConnectionChange, beforeDisable, localPicker }: Props & {
  beforeDisable: () => Promise<void>; localPicker: React.ReactNode;
}) {
  const { profile, saveAiSetup } = useLearning();
  const { user } = useAccounts();
  const preview = previewServer;
  const enabled = profile.aiConsent?.enabled === true && profile.aiSetup?.mode !== 'none';
  const [device, setDevice] = useState(!!localPicker && profile.aiSetup?.mode === 'local');
  const [api, setApi] = useState(!!(enabled && profile.aiSetup?.api && profile.aiSetup.api.provider !== 'cloudflare'));
  const [model, setModel] = useState('');
  const [key, setKey] = useState('');
  const [saved, setSaved] = useState<SavedApi | null>(null);
  const [status, setStatus] = useState<Status | null>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [connectionError,setConnectionError]=useState('');
  const [revision, refresh] = useState(0);
  const auth = useCallback(async () => {
    const result = await accountRequest<{ user: { id: string } | null; csrf: string | null }>('me');
    if (!user || result.user?.id !== user.id || !result.csrf) throw new Error();
    return { id: result.user.id, csrf: result.csrf };
  }, [user?.id]);

  useEffect(() => {
    setKey(''); setSaved(null); setModel(''); setError('');
    if (preview || !user) return;
    let live = true;
    void auth().then(a => accountRequest<SavedApi & { configured: boolean }>('ai/config', {}, a.csrf, a.id))
      .then(data => {
        if (!live || !data.configured || !data.model || !Object.hasOwn(providers, data.provider)) return;
        setSaved(data); setModel(data.model);
      }).catch(() => {});
    return () => { live = false; };
  }, [user?.id, auth, preview]);

  useEffect(() => {
    if (device) return;
    const controller = new AbortController();
    setStatus(undefined);
    setConnectionError('');
    const timeout = window.setTimeout(() => {
      controller.abort();
      setConnectionError(document.documentElement.lang==='en'?'CodePath timed out':'Сервер CodePath не ответил вовремя');
      setStatus(null);
    }, 11000);
    void checkServer(controller.signal, api).then(result => {
      if (!controller.signal.aborted) setStatus(result);
    }).catch(reason => {
      if (!controller.signal.aborted) {
        if (reason instanceof Error && !(reason instanceof TypeError)) setConnectionError(reason.message);
        setStatus(null);
      }
    }).finally(() => clearTimeout(timeout));
    return () => { clearTimeout(timeout); controller.abort(); };
  }, [revision, user?.id, api, device]);

  useEffect(()=>{
    if (device || status!==null || !androidTutor()) return;
    const retry=()=>{if (!document.hidden && navigator.onLine) refresh(value=>value+1);};
    window.addEventListener('online',retry);
    document.addEventListener('visibilitychange',retry);
    return ()=>{
      window.removeEventListener('online',retry);
      document.removeEventListener('visibilitychange',retry);
    };
  },[device,status]);

  useEffect(() => {
    if (!localPicker || device || status !== null) return;
    const retry = () => { if (document.visibilityState === 'visible' && navigator.onLine) refresh(n => n+1); };
    window.addEventListener('online',retry);
    document.addEventListener('visibilitychange',retry);
    return () => {window.removeEventListener('online',retry);document.removeEventListener('visibilitychange',retry);};
  }, [device, status, localPicker]);

  const reuse = !key.trim() && saved?.model === model.trim();
  const provider = reuse ? saved?.provider : apiProvider(key, model);
  const service = status && isServerPool(status);
  const configured = enabled && profile.aiSetup?.api?.provider === 'cloudflare';
  const personal = enabled && reuse && saved?.active && profile.aiSetup?.api?.provider === provider &&
    status?.engine === provider && (preview ? status?.setupMode === 'api' : status?.model === model.trim());
  const connected = api ? personal && !error : service && !saved?.active && (configured || (onboarding && !profile.aiSetup));
  useEffect(() => {
    if (device) return;
    if (!connected || busy) return onConnectionChange?.(undefined);
    if (profile.aiSetup) return onConnectionChange?.(profile.aiSetup);
    onConnectionChange?.(serverChoice);
  }, [device, connected, busy, profile.aiSetup, onConnectionChange]);

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setError('');
    try { await action(); }
    catch (problem) {
      const message = problem instanceof Error ? problem.message : '';
      if (message === 'Ключ отклонён провайдером') setError(t('Ключ отклонён провайдером'));
      else if (message === 'Квота провайдера исчерпана') setError(t('Квота провайдера исчерпана'));
      else if (androidTutor() && / · (DNS|TCP|TLS|H2|HTTP1|BODY|START)$/.test(message)) setError(message);
      else setError(t('Не удалось применить настройку - проверь поля и подключение'));
    }
    finally { setBusy(false); }
  }
  async function selectServer() {
    setApi(false); setError(''); setKey('');
    if (connected && !api) return;
    if (status === undefined && !api) return;
    await run(async () => {
      if (!preview && user && status?.budgetApplies === false) {
        const a = await auth();
        await accountRequest('ai/select', { action: 'builtin' }, a.csrf, a.id);
      }
      const current = await checkServer(AbortSignal.timeout(10000));
      if (!isServerPool(current)) throw new Error();
      setStatus(current);
      if (saved) setSaved(preview ? null : { ...saved, active: false });
      await saveAiSetup(serverChoice, false);
    });
  }
  async function connectApi() {
    if (!provider || !model.trim() || (!preview && !user)) return;
    await run(async () => {
      if (preview) {
        await previewSelect({ mode: 'api', provider, apiKey: key.trim(), model: model.trim(), paidAllowed: true });
      } else {
        const a = await auth();
        await accountRequest('ai/select', reuse ? { action: 'use' } :
          { action: 'connect', provider, model: model.trim(), key: key.trim() }, a.csrf, a.id);
      }
      setKey('');
      const current = await checkServer(AbortSignal.timeout(10000), true);
      if (current.engine !== provider || (!preview && current.model !== model.trim())) throw new Error();
      setStatus(current);
      setSaved({ provider, model: model.trim(), active: true });
      await saveAiSetup({ mode: 'api', modelId: 'qwen3-4b-q4km', api: { provider, model: model.trim(), apiBase: '', accountId: '' } }, false);
    });
  }

  return <section className={'settings-section' + (onboarding ? ' onboarding-ai-settings' : '')} id="ai-settings">
    {!onboarding && <h2>{t('Настройки ИИ')}</h2>}
    <div className="ai-setup ai-settings-layout">
      {localPicker ? <div className="glass-speed native-ai-modes" role="group" aria-label={t('Режим ИИ')}>
        <button type="button" disabled={busy} aria-pressed={!device && !api} onClick={() => {
          setDevice(false); setApi(false); setError(''); setKey('');
        }}>{t('На сервере')}</button>
        <button type="button" disabled={busy} aria-pressed={!device && api} onClick={() => {
          setDevice(false); setApi(true); setError('');
        }}>{t('Через API')}</button>
        <button type="button" disabled={busy} aria-pressed={device} onClick={() => {
          setDevice(true); setKey(''); setError('');
        }}>{t('На устройстве')}</button>
      </div> : <div className="ai-setup-options" role="radiogroup" aria-label={t('Режим ИИ')}>
        <button className="ai-setup-option" type="button" role="radio" aria-checked={!api} disabled={busy} onClick={() => void selectServer()}>
          <Cloud size={26}/><strong>{t('На сервере')}</strong>
          <span>{t('CodePath сам выберет доступную модель. Ключ не нужен.')}</span>
        </button>
        <button className="ai-setup-option" type="button" role="radio" aria-checked={api} disabled={busy} onClick={() => { setApi(true); setError(''); }}>
          <KeyRound size={26}/><strong>{t('Через API')}</strong><span>{t('Свой ключ и модель')}</span>
        </button>
      </div>}
      {device ? localPicker : <section className={api ? 'ai-setup-detail ai-settings-controls' : 'ai-settings-controls'} data-private>
        {api && <div className="ai-settings-fields">
          <label>{t('API-ключ')}<input type="password" value={key} maxLength={512} disabled={busy} autoComplete="off" onChange={event => { setKey(event.target.value); setError(''); }}/></label>
          <label>{t('Модель')}<input value={model} maxLength={120} disabled={busy} onChange={event => { setModel(event.target.value); setError(''); }} placeholder={provider ? suggestedApiModels[provider] ?? "model-id" : "model-id"}/></label>
          {provider && <strong>{providers[provider]}</strong>}
          {key.trim() && !provider && <p role="status" className="ai-settings-help">{t('Не удалось распознать ключ. Проверь ключ и название модели.')}</p>}
          <p className="ai-settings-help">{preview ? t('Ключ действует до перезапуска сервера. Запросы могут быть платными.') : t('Ключ хранится зашифрованным в аккаунте. Запросы выполняются по условиям провайдера и могут быть платными.')}</p>
          {!preview && !user && <p className="ai-settings-help">{t('Войди в аккаунт для подключения API')}</p>}
          {!preview && saved && <Button className="ai-settings-remove" type="button" variant="secondary" disabled={busy} onClick={() => void run(async () => {
            const a = await auth();
            await accountRequest('ai/select', { action: 'remove' }, a.csrf, a.id);
            setSaved(null); setKey(''); refresh(n => n + 1);
            // Removing a dormant personal key must not revoke the independent built-in tutor.
            if (profile.aiSetup?.mode === 'api' && profile.aiSetup.api?.provider === saved.provider) {
              await saveAiSetup({ mode: 'none', modelId: 'qwen3-4b-q4km' }, false);
            }
          })}>{t('Удалить сохранённый ключ')}</Button>}
        </div>}
        <div className="ai-settings-actions">
          {busy || (!api && status === undefined) ? <span role="status">{t('Проверяем подключение…')}</span>
            : connected ? <span className="ai-ready" role="status"><Check size={17}/>{t('Подключено')}</span>
            : api ? <Button type="button" disabled={(!preview && !user) || !provider || !model.trim()} onClick={() => void connectApi()}>{t('Подключить')}</Button>
            : status === null ? <div className="ai-connection-error" role="status">
              <p>{connectionError || t('Не удалось связаться с ИИ. Проверь интернет или выбери другой способ подключения')}</p>
              <Button type="button" variant="secondary" onClick={() => refresh(n => n + 1)}>{t('Проверить снова')}</Button>
            </div> : <Button type="button" onClick={() => void selectServer()}>{t('Подключить')}</Button>}
          {!onboarding && enabled && <Button type="button" variant="secondary" disabled={busy} onClick={() => void run(beforeDisable)}>{t('Отключить ИИ')}</Button>}
          {error && <p role="alert" className="ai-connection-error">{error}</p>}
        </div>
      </section>}
    </div>
  </section>;
}

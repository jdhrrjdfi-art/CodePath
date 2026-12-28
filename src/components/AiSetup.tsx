import { useCallback, useEffect, useRef, useState } from 'react';
import { BrainCircuit, Cloud, Download, Pause, Server } from 'lucide-react';
import type { AiSetupChoice } from '../domain/preferences';
import { dateLocale, t } from '../i18n/locale';
import { Button, ProgressBar } from './ui';
import './ai-setup.css';
import { isAndroidPreview, isAndroidSharedServer } from '../platform/environment';
import {suggestedApiModels as defaultApiModels} from '../ai/provider-models.mjs';
import { hasDeviceAssistant, requestDeviceModel, requestDeviceModelOnce } from '../ai/android-assistant';

interface Catalog {
  serverSelection?: boolean; session: string; mode: string; modelId: string; engine: string | null;
  models: { id: AiSetupChoice['modelId']; title: string; bytes: number; installed: boolean; corrupt?: boolean; source: string; license: string; family?: string; quality?: string; eligible?: boolean; selected?: boolean; downloadState?: string; downloadedBytes?: number }[];
  download: { modelId: string; state: string; percent: number; downloadedBytes?: number; totalBytes?: number } | null;
}
function formatTransferBytes(value: number) {
  if (!Number.isFinite(value) || value < 0) return null;
  const unit = value >= 1e9 ? 1e9 : value >= 1e6 ? 1e6 : 1e3;
  return `${(value / unit).toFixed(1)} ${unit === 1e9 ? 'GB' : unit === 1e6 ? 'MB' : 'KB'}`;
}
export function AiSetup({ value, onChange, onReady, beforeDisable, canDisable = false }: {
  canDisable?: boolean;
  beforeDisable?: () => Promise<void>;
  value?: AiSetupChoice; onChange: (value: AiSetupChoice) => void; onReady: (ready: boolean) => void;
}) {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const sharedServer = isAndroidSharedServer();
  const nativeOffline = isAndroidPreview() && !sharedServer;
  const nativeModels = nativeOffline && hasDeviceAssistant();
  const [error, setError] = useState('');
  const [catalogError, setCatalogError] = useState('');
  const [catalogChecking, setCatalogChecking] = useState(false);
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  const [working, setWorking] = useState(false);
  const [pausing, setPausing] = useState(false);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [saved, setSaved] = useState(false);
  const [removePending, setRemovePending] = useState<string | null>(null);
  const [provider, setProvider] = useState<NonNullable<AiSetupChoice['api']>['provider']>(value?.api?.provider??'openrouter');
  const [apiKey, setApiKey] = useState('');
  const [accountId, setAccountId] = useState(value?.api?.accountId??'');
  const [apiModel, setApiModel] = useState(value?.api?.model?.trim()||defaultApiModels[value?.api?.provider??'openrouter']||'');
  const [apiBase,setApiBase]=useState(value?.api?.apiBase??'');
  const [externalEngine,setExternalEngine]=useState<NonNullable<AiSetupChoice['external']>['engine']>(value?.external?.engine??'lmstudio');
  const [externalEndpoint,setExternalEndpoint]=useState(value?.external?.endpoint??'http://127.0.0.1:1234');
  const [externalModel,setExternalModel]=useState(value?.external?.model??'');
  const [confirmed, setConfirmed] = useState(false);

  const alive = useRef(true);
  const catalogRead = useRef(0);
  const activeDownload = useRef<(() => void) | null>(null);
  const transferSample = useRef<{ id: string; time: number; bytes: number } | null>(null);
  const [transferSpeed, setTransferSpeed] = useState<number | null>(null);
  const mode = value?.mode;
  const modelId = (nativeOffline ? value?.modelId : undefined) ?? (catalog?.modelId ? catalog.modelId as AiSetupChoice['modelId'] : undefined) ?? 'qwen3-4b-q4km';
  const refresh = useCallback(async (signal?: AbortSignal, reportConnection = false) => {
    if (nativeOffline) {
      if (!nativeModels) return null;
      const response = await requestDeviceModelOnce('catalog');
      const payload = response.payload as { models?: Catalog['models']; selectedModelId?: string; downloadModelId?: string | null; downloadActive?: boolean; downloadError?: string };
      const models = (payload.models ?? []).filter(item => item.eligible || item.installed || item.corrupt);
      const progressModel = models.find(item => item.id === payload.downloadModelId)
        ?? models.find(item => item.id === payload.selectedModelId && item.downloadState === 'paused')
        ?? models.find(item => item.downloadState === 'paused');
      const data: Catalog = { session: 'device', mode: 'local', modelId: payload.selectedModelId ?? '', engine: 'llama.cpp', models, download: progressModel ? { modelId: progressModel.id, state: progressModel.downloadState ?? 'paused', percent: Math.min(Math.floor((progressModel.downloadedBytes ?? 0) * 100 / Math.max(progressModel.bytes, 1)), 99), downloadedBytes: progressModel.downloadedBytes ?? 0, totalBytes: progressModel.bytes } : null };
      if (alive.current) { setCatalog(data); if (payload.downloadError) setError(payload.downloadError); }
      return data;
    }
    // An old background probe can return after an explicit model selection.
    const revision = ++catalogRead.current;
    const current = () => alive.current && !signal?.aborted && revision === catalogRead.current;
    // A half-open connection must not hold the read-only poller's slot forever.
    const timeout = AbortSignal.timeout(10000);
    const deadline = signal ? AbortSignal.any([signal, timeout]) : timeout;
    try {
      const response = await fetch('/api/tutor/setup', { signal: deadline, cache: 'no-store' });
      if (!response.ok) throw new Error();
      const data = await response.json() as Catalog;
      deadline.throwIfAborted();
      if (!Array.isArray(data.models) || typeof data.session !== 'string') throw new Error();
      if (current()) { setCatalog(data); setCatalogError(''); }
      return data;
    } catch (problem) {
      if (reportConnection && current()) setCatalogError('Не удалось связаться с ИИ. Проверь интернет или выбери другой способ подключения');
      throw problem;
    }
  }, [nativeOffline, nativeModels]);
  useEffect(() => {
    alive.current = true;
    if (nativeOffline) {
      const abort = new AbortController();
      void refresh(abort.signal).catch(() => { if (alive.current) setError(t('Не удалось прочитать каталог моделей на устройстве')); });
      return () => { alive.current = false; abort.abort(); };
    }
    const abort = new AbortController(); let timer: ReturnType<typeof setTimeout>; let inFlight = false;
    async function poll() {
      if (document.visibilityState !== 'visible' || inFlight || abort.signal.aborted) return;
      inFlight = true;
      setCatalogChecking(true);
      let delay = 12000;
      try {
        const data = await refresh(abort.signal, true);
        if (data?.download && ['downloading', 'verifying'].includes(data.download.state)) delay = 1000;
      } catch { /* The latest read reports its own connection failure. */ }
      finally {
        inFlight = false;
        if (!abort.signal.aborted && alive.current) setCatalogChecking(false);
      }
      if (!abort.signal.aborted) timer = setTimeout(poll, delay);
    }
    const resume = () => { clearTimeout(timer); if (document.visibilityState === 'visible') void poll(); };
    void poll();
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('online', resume);
    return () => {
      alive.current = false; abort.abort(); clearTimeout(timer);
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('online', resume);
    };
  }, [refresh, nativeOffline, catalogAttempt]);
  useEffect(() => onReady(saved), [saved, onReady]);
  const transferId = catalog?.download?.modelId;
  const transferState = catalog?.download?.state;
  const transferPercent = catalog?.download?.percent ?? 0;
  const transferredBytes = catalog?.download?.downloadedBytes ?? 0;
  const totalBytes = catalog?.download?.totalBytes ?? catalog?.models.find(item => item.id === transferId)?.bytes ?? 0;
  useEffect(() => {
    if (!nativeOffline || !transferId || !['downloading', 'verifying'].includes(transferState ?? '')) return;
    if (activeDownload.current) return; // The original screen already receives native events.
    const timer = setInterval(() => { if (document.visibilityState === 'visible') void refresh().catch(() => {}); }, 3500);
    return () => clearInterval(timer);
  }, [nativeOffline, transferId, transferState, refresh]);
  useEffect(() => {
    if (!transferId || transferState !== 'downloading') {
      transferSample.current = null;
      setRemaining(null);
      setTransferSpeed(null);
      return;
    }
    const now = performance.now();
    const previous = transferSample.current;
    if (!previous || previous.id !== transferId || transferredBytes < previous.bytes) {
      transferSample.current = { id: transferId, time: now, bytes: transferredBytes };
      setRemaining(null);
    } else if (transferredBytes > previous.bytes && now - previous.time >= 1500) {
      const elapsed = (now - previous.time) / 1000;
      const measured = (transferredBytes - previous.bytes) / elapsed;
      const speed = transferSpeed === null ? measured : transferSpeed * .65 + measured * .35;
      setTransferSpeed(speed);
      if (speed > 0 && totalBytes >= transferredBytes) setRemaining(Math.ceil((totalBytes - transferredBytes) / speed));
      transferSample.current = { id: transferId, time: now, bytes: transferredBytes };
    }
  }, [transferId, transferState, transferPercent, transferredBytes, totalBytes, transferSpeed]);
  function choose(next: AiSetupChoice) { setSaved(false); setError(''); setApiKey(''); setRemovePending(null); onChange(next); }
  async function action(endpoint: string, body: Record<string, unknown>, onSelected?:()=>void) {
    if (endpoint === 'pause') setPausing(true);
    setWorking(true); setSaved(false); setError('');
    try {
      if(endpoint==='select'&&body.mode==='none')await beforeDisable?.();
      if (nativeOffline && endpoint === 'select' && body.mode === 'none') return;
      if (nativeOffline && nativeModels) {
        const selectedId = typeof body.modelId === 'string' ? body.modelId : undefined;
        if (endpoint === 'download' || endpoint === 'pause') {
          const terminal = await new Promise<'installed' | 'paused'>((resolve, reject) => {
            const release = requestDeviceModel(endpoint, selectedId, reply => {
              if (reply.state === 'error' || reply.state === 'failed') { reject(new Error((reply.payload as { error?: string } | undefined)?.error || 'Не удалось загрузить модель')); return; }
              const payload = reply.payload as { modelId?: string; downloadedBytes?: number; totalBytes?: number } | undefined;
              if (['downloading', 'verifying', 'preparing-download'].includes(reply.state)) {
                const percent = payload?.totalBytes ? Math.floor((payload.downloadedBytes ?? 0) * 100 / payload.totalBytes) : 0;
                setCatalog(current => current ? { ...current, download: { modelId: payload?.modelId ?? selectedId ?? '', state: reply.state === 'preparing-download' ? 'downloading' : reply.state, percent: Math.min(percent, 99), downloadedBytes: payload?.downloadedBytes ?? 0, totalBytes: payload?.totalBytes } } : current);
              }
              if (reply.state === 'installed' || reply.state === 'paused') resolve(reply.state);
            });
            if (endpoint === 'download') activeDownload.current = () => { release(false); resolve('paused'); };
          });
          if (endpoint === 'pause') activeDownload.current?.();
          activeDownload.current = null;
          if (terminal === 'installed' && selectedId) {
            await requestDeviceModelOnce('select', selectedId);
            onChange({ mode: 'local', modelId: selectedId as AiSetupChoice['modelId'] });
            onSelected?.();
            setSaved(true);
          }
          await refresh();
          return;
        }
        if (endpoint === 'select' && body.mode === 'local' && selectedId) {
          await requestDeviceModelOnce('select', selectedId);
          onSelected?.(); setSaved(true); await refresh(); return;
        }
        if (endpoint === 'remove' && selectedId) {
          if (canDisable && (catalog?.modelId === selectedId || model?.selected)) await beforeDisable?.();
          await requestDeviceModelOnce('remove', selectedId);
          setRemovePending(null); await refresh(); return;
        }
      }
      const data = await refresh();
      if (!data) return;
      // Older local servers accept only the installed model ID from their catalog.
      let payload = body;
      if (body.mode === 'server' && !data.serverSelection) {
        const installed = data.models.find(m=>m.installed && m.id===data.modelId) ?? data.models.find(m=>m.installed);
        if (!installed) throw new Error();
        payload = {mode:'local',modelId:installed.id};
      }
      const response = await fetch('/api/tutor/setup/' + endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CodePath-Session': data.session }, body: JSON.stringify(payload) });
      if (response.status === 409) throw Object.assign(new Error(),{code:'BUSY'});
      if (!response.ok) throw Object.assign(new Error(),{code:response.status===429?'PROVIDER_QUOTA':undefined});
      if (body.mode === 'server') {
        const selected = await response.json();
        if (selected.mode !== 'local' || !data.models.some(m => m.id === selected.modelId)) throw new Error();
        onSelected = () => onChange({mode:'local',modelId:selected.modelId});
      }
      if (endpoint === 'select' && alive.current) { onSelected?.(); setSaved(true); setApiKey(''); await refresh().catch(()=>{}); }
      else await refresh();
      if (endpoint === 'remove') setRemovePending(null);
    } catch (problem) {
      if (endpoint === 'download') { activeDownload.current = null; void refresh().catch(()=>{}); }
      if (!alive.current) return;
      const code = (problem as {code?:string}|null)?.code;
      if (nativeOffline && problem instanceof Error) setError(problem.message);
      else if (body.mode === 'none') setError(t('Не удалось подтвердить отключение ИИ на сервере, проверь соединение'));
      else if (code === 'PROVIDER_QUOTA') setError(t('Квота провайдера сейчас недоступна, прежняя настройка сохранена'));
      else if (code === 'BUSY') setError(t('Дождись завершения текущего запроса'));
      else if (body.mode === 'server') setError(t('Модель CodePath не ответила. Повтори подключение или выбери API.'));
      else if (body.mode === 'api') setError(t('Проверь ключ, доступ к модели и соединение с провайдером.'));
      else setError(t('Не удалось применить настройку - проверь поля и подключение'));
    }
    finally { if (alive.current) { setWorking(false); if (endpoint === 'pause') setPausing(false); } }
  }
  const model = catalog?.models.find(item => item.id === modelId);
  function connectApi() {
    void action('select',{mode:'api',provider,apiKey:apiKey.trim(),accountId:accountId.trim(),apiBase:apiBase.trim(),model:apiModel.trim(),freeConfirmed:provider==='cloudflare'&&confirmed,paidAllowed:provider!=='cloudflare'&&confirmed},()=>onChange({mode:'api',modelId,api:{provider,model:apiModel.trim(),apiBase,accountId}}));
  }
  const selectedModel = catalog?.models.find(item => item.id === modelId);
  const download = selectedModel?.family ? { modelId: selectedModel.id, state: selectedModel.installed ? 'installed' : catalog?.download?.modelId === modelId ? catalog.download.state : 'not-installed', percent: catalog?.download?.modelId === modelId ? catalog.download.percent : 0, downloadedBytes: catalog?.download?.modelId === modelId ? catalog.download.downloadedBytes : selectedModel.downloadedBytes, totalBytes: selectedModel.bytes } : catalog?.download?.modelId === modelId ? catalog.download : null;
  const downloading = download?.state === 'downloading' || download?.state === 'verifying';
  const transferModel = catalog?.models.find(item => item.id === transferId);
  const estimate = remaining !== null && Number.isFinite(remaining)
    ? new Intl.NumberFormat(dateLocale(), { style: 'unit', unit: remaining >= 60 ? 'minute' : 'second', unitDisplay: 'short' }).format(remaining >= 60 ? Math.ceil(remaining / 60) : remaining)
    : null;
  const visiblePercent = download?.state === 'installed' ? 100 : Math.min(download?.percent ?? 0,99);
  const modelFamilies = Object.entries((catalog?.models ?? []).reduce<Record<string, Catalog['models']>>((groups, item) => {
    const family = item.family ?? (item.id.startsWith('qwen3-') ? 'Qwen3' : item.id.split('-')[0]);
    (groups[family] ??= []).push(item);
    return groups;
  }, {})).map(([name, entries]) => ({ name, entries: entries.sort((left, right) => left.bytes - right.bytes) }));
  if (nativeOffline) {
    const nativeChoices = [...(catalog?.models ?? [])].sort((left, right) => left.bytes - right.bytes);
    const removable = model?.installed || model?.corrupt;
    const transferring = transferState === 'downloading' || transferState === 'verifying';
    return <div className="ai-setup native-model-picker">
      {nativeChoices.length > 0 && <div className="native-model-options" role="group" aria-label={t('Локальные модели')}>
        {nativeChoices.map(item => <button key={item.id} type="button" className="ai-setup-model"
          aria-pressed={modelId === item.id && (item.selected === true || item.id === transferId || removePending === item.id)}
          disabled={working || transferring}
          onClick={() => {
            const next: AiSetupChoice = { mode: 'local', modelId: item.id };
            choose(next);
            if (item.installed) void action('select', { ...next }, () => onChange(next));
            else if (!item.corrupt) void action('download', { modelId: item.id });
          }}>
          <strong>{item.title.split(' · ')[0]} <span>{item.title.split(' · ')[1]}</span></strong>
          <small>{(item.bytes / 1e9).toFixed(2)} GB</small>
        </button>)}
      </div>}
      {!nativeModels ? <p role="status">{t('Локальная модель недоступна')}</p>
        : !catalog && !error ? <p role="status">{t('Проверяем установленные модели')}</p>
        : catalog && !nativeChoices.length ? <p role="status">{t('Нет моделей, подходящих по памяти')}</p> : null}
      {transferModel && (transferring || transferState === 'paused') && <div className="native-model-transfer">
        <div><strong>{transferPercent}%</strong>{estimate && transferState === 'downloading' && <span>{estimate}</span>}</div>
        <ProgressBar label={t('Загрузка модели')} value={transferPercent} />
        <p className="download-transfer-details">{formatTransferBytes(transferredBytes) ?? '—'} / {formatTransferBytes(totalBytes) ?? '—'}{transferSpeed ? ` · ${(transferSpeed / 1e6).toFixed(1)} MB/s` : ` · ${t('Определяем время загрузки…')}`}</p>
        {transferState === 'downloading' && <Button variant="secondary" disabled={pausing} onClick={() => void action('pause', { modelId: transferModel.id })}><Pause size={17}/>{t('Пауза')}</Button>}
        {transferState === 'paused' && <Button variant="secondary" disabled={working} onClick={() => void action('download', { modelId: transferModel.id })}>{t('Продолжить загрузку')}</Button>}
      </div>}
      {!transferring && (canDisable || removable) && (
        removePending === modelId && removable ?
          <div className="native-model-actions" role="group" aria-label={t('Подтвердить удаление')}>
            <p role="alert"><strong>{model.title}</strong> · {t('Удалить файлы этой модели с устройства?')}</p>
            <Button type="button" variant="secondary" disabled={working} onClick={() => setRemovePending(null)}>{t('Отмена')}</Button>
            <Button type="button" variant="secondary" className="native-delete" disabled={working}
              onClick={() => void action('remove', { modelId })}>{t('Подтвердить удаление')}</Button>
          </div> :
          <div className="native-model-actions">
            {canDisable && <Button type="button" variant="secondary" disabled={working}
              onClick={() => void action('select', { mode: 'none', modelId })}>{t('Отключить ИИ')}</Button>}
            {removable && <Button type="button" variant="secondary" className="native-delete" disabled={working}
              onClick={() => setRemovePending(modelId)}>{t('Удалить модель')}</Button>}
          </div>
      )}
      {error && <p role="alert">{t(error)}</p>}
    </div>;
  }
  function connectServer() {
    const next = {mode:'local' as const, modelId};
    choose(next);
    void action('select',{mode:'server'});
  }
  const options = [
    nativeOffline
      ? { id:'local' as const, Icon:BrainCircuit, title:t('На этом устройстве'), detail:t('Скачать модель один раз и заниматься без интернета') }
      : { id:'local' as const, Icon:Server, title:t('На сервере CodePath'), detail:t('Без ключа и установки') },
    { id: 'external' as const, Icon: Server, title: t('Локальный сервер'), detail: t('Подключить локальную модель через сервер на этом устройстве') },
    { id: 'api' as const, Icon: Cloud, title: t('Через API'), detail: t('Ответы облачной модели по интернету') },
  ];
  return <div className={nativeOffline ? "ai-setup" : "ai-setup compact-ai"}>
    <div className="ai-setup-options" role="radiogroup" aria-label={t('Режим ИИ')}>
      {options.map(({ id, Icon, title, detail }) => <button disabled={working || nativeOffline && id === 'local' && !nativeModels} key={id} type="button" className="ai-setup-option" data-motion-item role="radio" aria-checked={mode === id} onClick={() => { if (id === 'local' && !nativeOffline) {
        if (!saved || mode !== 'local') connectServer();
      } else if (id === 'external' && mode !== id) {
        choose({ mode: id, modelId, external: { engine: externalEngine, endpoint: externalEndpoint, model: externalModel } });
      } else if (mode !== id) choose({ mode: id, modelId }); }}><Icon size={26} aria-hidden="true" /><strong>{title}</strong><span>{detail}</span></button>)}
    </div>
    {nativeOffline && !nativeModels && <p role="status">{t('В этой Android-сборке пока нет локального движка. Подготовленные уроки и настоящий Python работают без него.')}</p>}
    {nativeModels && mode === 'local' && catalog && !catalog.models.length && <p role="status">{t('На этом телефоне пока нет модели, подходящей по памяти. Каталог скрывает варианты без достаточных ресурсов.')}</p>}
    {mode === 'local' && !nativeOffline && !working && (saved
      ? <p role="status">{t('Подключение проверено')}</p>
      : <Button type="button" onClick={connectServer}>{t(error?'Проверить снова':'Подключить')}</Button>)}
    {mode === 'local' && nativeOffline && <section className="ai-setup-detail" aria-label={t('Выбор модели')}>
      <h2>{t('Выбери модель')}</h2><p>{t('Размер файла - не расход оперативной памяти')}</p>
      {!catalog && <p role="status">{t('Проверяем установленные модели')}</p>}
      <div className="ai-model-families">
      {modelFamilies.map(family => <details className="ai-model-family" key={family.name}>
        <summary><strong>{family.name}</strong><span>{family.entries.length}</span></summary>
        <div className="ai-setup-models" role="radiogroup" aria-label={t('Локальная модель') + ' ' + family.name}>
          {family.entries.map(item => <button disabled={(working && !downloading) || Boolean(catalog?.download && ['downloading', 'verifying'].includes(catalog.download.state) && catalog.download.modelId !== item.id)} className="ai-setup-model" data-motion-item key={item.id} type="button" role="radio" aria-checked={modelId === item.id} onClick={() => {
            if (nativeOffline) {
              if (modelId !== item.id) choose({ mode: 'local', modelId: item.id });
              if (item.installed) void action('select', { mode: 'local', modelId: item.id });
              else if (!item.corrupt && !['downloading', 'verifying'].includes(catalog?.download?.state ?? '')) void action('download', { modelId: item.id });
              return;
            }
            if (modelId !== item.id) choose({ mode: 'local', modelId: item.id });
            if (item.installed) void action('select', { mode: 'local', modelId: item.id });
          }}><strong>{item.title.replaceAll('-', ' ')}</strong><span>{(item.bytes / 1e9).toFixed(2)} GB</span><small>{item.corrupt ? t('Файл модели не прошёл проверку') : item.installed ? item.selected ? t('Подключена к этому приложению') : t('Файл готов на устройстве') : nativeOffline ? t('Нажми, чтобы скачать') : t('Не установлена')}</small></button>)}
        </div>
      </details>)}
      </div>
      {model && <div className="ai-setup-download">
        <div className="ai-setup-download-heading"><strong>{model.installed ? t(sharedServer ? 'Файлы модели на сервере' : 'Файлы модели на устройстве') : download?.state === 'verifying' ? t('Проверяем целостность файла') : t('Загрузка модели')}</strong>{!model.installed && <span>{visiblePercent}%</span>}</div>
        {selectedModel?.corrupt && <p role="alert">{t('Файл модели повреждён. Удали его и загрузи заново.')}</p>}
        {!model.installed && !selectedModel?.corrupt && <ProgressBar label={t('Загрузка модели')} value={visiblePercent} />}
        {download?.state === 'failed' && <p role="alert">{t('Загрузка прервана - можно повторить, сохранённые части будут проверены')}</p>}
        {download?.state === 'paused' && <p role="status">{t('Загрузка приостановлена')}</p>}
        {!model.installed && !selectedModel?.corrupt && !downloading && <Button type="button" variant="secondary" disabled={working || transferState === 'downloading' || transferState === 'verifying'} onClick={() => void action('download', { modelId })}><Download size={18} />{download?.state === 'paused' ? t('Продолжить загрузку') : t(nativeModels ? 'Скачать модель на телефон' : 'Скачать модель')}</Button>}
        {model.installed && catalog?.mode === 'local' && catalog.modelId === modelId && <p className="ai-setup-note">{t('Удаление модели отключит её в этом приложении')}</p>}
        {(model.installed || selectedModel?.corrupt) && (removePending === modelId ? <div className="ai-setup-remove-confirm"><p>{t('Удалить файлы этой модели с устройства?')}</p><Button type="button" variant="secondary" disabled={working} onClick={() => setRemovePending(null)}>{t('Отмена')}</Button><Button type="button" variant="secondary" disabled={working} onClick={() => void action('remove', { modelId })}>{t('Удалить модель')}</Button></div> : <Button type="button" variant="secondary" disabled={working} onClick={() => setRemovePending(modelId)}>{t('Удалить модель')}</Button>)}
      </div>}
      {transferState === 'downloading' && transferModel && <div className="ai-setup-download-actions">
        <span>{formatTransferBytes(transferredBytes) ?? '—'} / {formatTransferBytes(totalBytes) ?? '—'}{transferSpeed ? ` · ${(transferSpeed / 1e6).toFixed(1)} MB/s` : ''} · {estimate ? t('Осталось примерно') + ' ' + estimate : t('Определяем время загрузки…')}</span>
        <Button type="button" variant="secondary" disabled={pausing} onClick={() => void action('pause', { modelId: transferModel.id })}><Pause size={18} />{t('Пауза')}</Button>
      </div>}
    </section>}
    {mode === 'external' && <section className="ai-setup-detail" data-private>
      <h2>{t('Локальный сервер')}</h2>
      <label>{t('Приложение')}<select aria-label={t('Приложение')} value={externalEngine} disabled={working} onChange={event=>{
        const engine=event.target.value as typeof externalEngine;setExternalEngine(engine);
        setExternalEndpoint('http://127.0.0.1:'+(engine==='ollama'?'11434':engine==='llamacpp'?'8080':'1234'));
        setExternalModel('');setApiKey('');setSaved(false);
      }}><option value="lmstudio">LM Studio</option><option value="ollama">Ollama</option><option value="llamacpp">llama.cpp</option></select></label>
      <label>{t('Адрес локального сервера')}<input value={externalEndpoint} autoComplete="off" disabled={working} onChange={event=>{setExternalEndpoint(event.target.value);setSaved(false);}}/></label>
      <label>{t('ID модели')}<input value={externalModel} autoComplete="off" disabled={working} onChange={event=>{setExternalModel(event.target.value);setSaved(false);}}/></label>
      <label>{t('Ключ локального сервера, если нужен')}<input type="password" value={apiKey} autoComplete="off" disabled={working} onChange={event=>{setApiKey(event.target.value);setSaved(false);}}/></label>
      <p>{t('Запусти сервер и загрузи выбранную модель. CodePath проверит её доступность перед подключением.')}</p>
      <Button disabled={working||saved||!externalEndpoint.trim()||!externalModel.trim()} onClick={()=>{
        void action('select',{mode:'external',engine:externalEngine,endpoint:externalEndpoint,model:externalModel,apiKey},()=>onChange({mode:'external',modelId,external:{engine:externalEngine,endpoint:externalEndpoint,model:externalModel}}));
      }}>{t(saved?'Выбрано':'Подключить')}</Button>
    </section>}
    {mode === 'api' && <section className="ai-setup-detail api-grid" data-private>

      <label>{t('Провайдер')}<select aria-label={t('Провайдер')} value={provider} disabled={working} onChange={event => { setProvider(event.target.value as typeof provider); setApiKey(''); setError(''); setApiModel(defaultApiModels[event.target.value]??''); setConfirmed(false); setSaved(false); }}><option value="openrouter">OpenRouter</option><option value="cloudflare">Cloudflare Workers AI</option><option value="openai">OpenAI</option><option value="google">Google Gemini</option><option value="anthropic">Anthropic Claude</option><option value="compatible">OpenAI-compatible</option></select></label>
      {provider === 'compatible' && <label>{t('Адрес API')}<input type="url" value={apiBase} placeholder="https://api.example.com/v1" autoComplete="off" disabled={working} onChange={event=>{setApiBase(event.target.value);setSaved(false);}}/></label>}
      <label>{t('API-ключ')}<input type="password" name="codepath-provider-secret" value={apiKey} maxLength={512} autoComplete="new-password" spellCheck={false} disabled={working} onChange={event => { setApiKey(event.target.value); setError(''); setSaved(false); }} /></label>
      {provider === 'cloudflare' && <label>Account ID<input value={accountId} autoComplete="off" disabled={working} onChange={event => { setAccountId(event.target.value); setSaved(false); }} /></label>}
      <details className="model-choice" open={provider==='compatible'||undefined}><summary>{t('Модель')} · {apiModel || t('ID модели')}</summary>
      <label>{t('ID модели')}<input value={apiModel} autoComplete="off" disabled={working} onChange={event => { setApiModel(event.target.value); setConfirmed(false); setSaved(false); }} /></label></details>
      <label className="ai-setup-confirm"><input type="checkbox" checked={confirmed} onChange={event => { setConfirmed(event.target.checked); setSaved(false); }} />{provider === 'cloudflare' ? t('Аккаунт на Workers Free, без платных AI credits') : t('Разрешаю запросы по тарифу моего API-провайдера')}</label>
      {provider==='openrouter'&&!confirmed&&<p className="api-note">{t('Без разрешения оплаты используются только маршруты с нулевой ценой')}</p>}
      <p className="api-note">{t('Ключ остаётся в памяти сервера до перезапуска')}</p>
      <Button type="button" disabled={working || saved || !apiKey.trim() || !apiModel.trim() || (provider !== 'openrouter' && !confirmed) || (provider === 'cloudflare' && !accountId.trim()) || (provider === 'compatible' && !apiBase.trim())} onClick={connectApi}>{t(working?'Подключаем…':saved?'Подключено':'Подключить')}</Button>

    </section>}

    {canDisable && <Button type="button" variant="secondary" disabled={working} onClick={() => void action('select', { mode: 'none', modelId })}>{t('Отключить ИИ')}</Button>}
    {working && mode !== 'api' && <p role="status">{t('Применяем настройку')}</p>}
    {catalogError && <div className="ai-connection-error">
      <p role="alert">{t(catalogError)}</p>
      <Button type="button" variant="secondary" disabled={catalogChecking || working} onClick={() => setCatalogAttempt(attempt => attempt + 1)}>{t(catalogChecking ? 'Проверяю…' : 'Проверить снова')}</Button>
    </div>}
    {error && <p role="alert">{error}</p>}
  </div>;
}

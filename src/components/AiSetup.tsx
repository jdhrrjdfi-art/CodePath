import { useCallback, useEffect, useRef, useState } from 'react';
import { BrainCircuit, Cloud, Download, Check, Pause, ShieldCheck } from 'lucide-react';
import type { AiSetupChoice } from '../domain/preferences';
import { t } from '../i18n/locale';
import { Button } from './ui';
import './ai-setup.css';

interface Catalog {
  session: string; mode: string; modelId: string; engine: string | null;
  models: { id: AiSetupChoice['modelId']; title: string; bytes: number; installed: boolean; source: string; license: string }[];
  download: { modelId: string; state: string; percent: number } | null;
}
export function AiSetup({ value, onChange, onReady }: {
  value?: AiSetupChoice; onChange: (value: AiSetupChoice) => void; onReady: (ready: boolean) => void;
}) {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);
  const [saved, setSaved] = useState(false);
  const [provider, setProvider] = useState('openrouter');
  const [apiKey, setApiKey] = useState('');
  const [accountId, setAccountId] = useState('');
  const [apiModel, setApiModel] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const alive = useRef(true);
  const mode = value?.mode;
  const modelId = value?.modelId ?? 'qwen3-4b-q4km';
  const refresh = useCallback(async (signal?: AbortSignal) => {
    const response = await fetch('/api/tutor/setup', { signal, cache: 'no-store' });
    if (!response.ok) throw new Error();
    const data = await response.json() as Catalog;
    if (!Array.isArray(data.models) || typeof data.session !== 'string') throw new Error();
    if (alive.current) setCatalog(data);
    return data;
  }, []);
  useEffect(() => {
    alive.current = true;
    const abort = new AbortController(); let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try { await refresh(abort.signal); } catch { if (!abort.signal.aborted && alive.current) setError(t('Сервер настройки недоступен - проверь запуск приложения')); }
      if (!abort.signal.aborted) timer = setTimeout(poll, 2000);
    }
    void poll();
    return () => { alive.current = false; abort.abort(); clearTimeout(timer); };
  }, [refresh]);
  useEffect(() => onReady(saved), [saved, onReady]);
  function choose(next: AiSetupChoice) { setSaved(false); setError(''); setApiKey(''); onChange(next); }
  async function action(endpoint: string, body: Record<string, unknown>) {
    setWorking(true); setError('');
    try {
      const data = catalog ?? await refresh();
      const response = await fetch('/api/tutor/setup/' + endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CodePath-Session': data.session }, body: JSON.stringify(body) });
      if (!response.ok) throw new Error();
      if (endpoint === 'select' && alive.current) { setSaved(true); setApiKey(''); }
      await refresh();
    } catch { if (alive.current) setError(t('Не удалось применить настройку - проверь поля и подключение')); }
    finally { if (alive.current) setWorking(false); }
  }
  const model = catalog?.models.find(item => item.id === modelId);
  const download = catalog?.download?.modelId === modelId ? catalog.download : null;
  const downloading = download?.state === 'downloading' || download?.state === 'verifying';
  const options = [
    { id: 'local' as const, Icon: BrainCircuit, title: t('На этом устройстве'), detail: t('Скачать модель один раз и заниматься без интернета') },
    { id: 'api' as const, Icon: Cloud, title: t('Через API'), detail: t('Ответы облачной модели по интернету') },
    { id: 'none' as const, Icon: ShieldCheck, title: t('Пока без ИИ'), detail: t('Уроки, редактор и обычные проверки') },
  ];
  return <div className="ai-setup">
    <div className="ai-setup-options" role="radiogroup" aria-label={t('Режим ИИ')}>
      {options.map(({ id, Icon, title, detail }) => <button disabled={working} key={id} type="button" className="ai-setup-option" role="radio" aria-checked={mode === id} onClick={() => { if (mode !== id) choose({ mode: id, modelId }); }}><Icon size={26} aria-hidden="true" /><strong>{title}</strong><span>{detail}</span><span className="ai-setup-choice" aria-hidden="true">{mode === id && <Check size={16} />}</span></button>)}
    </div>
    {mode === 'local' && <section className="ai-setup-detail" aria-label={t('Выбор модели')}>
      <h2>{t('Выбери модель')}</h2><p>{t('Размер файла - не расход оперативной памяти')}</p>
      {!catalog && <p role="status">{t('Проверяем установленные модели')}</p>}
      <div className="ai-setup-models" role="radiogroup" aria-label={t('Локальная модель')}>
        {catalog?.models.map(item => <button disabled={working} className="ai-setup-model" key={item.id} type="button" role="radio" aria-checked={modelId === item.id} onClick={() => { if (modelId !== item.id) choose({ mode: 'local', modelId: item.id }); }}><strong>{item.title.replaceAll('-', ' · ')}</strong><span>{(item.bytes / 1e9).toFixed(2)} GB</span><small>{item.installed ? t('Модель уже загружена') : t('Качество ещё не проверено')}</small>{modelId === item.id && <Check size={18} aria-hidden="true" />}</button>)}
      </div>
      {model && <div className="ai-setup-download">
        <div className="ai-setup-download-heading"><strong>{model.installed ? t('Модель уже загружена') : download?.state === 'verifying' ? t('Проверяем целостность файла') : t('Загрузка модели')}</strong><span>{model.installed ? '100%' : `${download?.percent ?? 0}%`}</span></div>
        <progress aria-label={t('Загрузка модели')} value={model.installed ? 100 : download?.percent ?? 0} max={100} />
        {download?.state === 'failed' && <p role="alert">{t('Загрузка прервана - можно повторить, сохранённые части будут проверены')}</p>}
        {download?.state === 'paused' && <p role="status">{t('Загрузка приостановлена')}</p>}
        {!model.installed && <Button type="button" variant="secondary" disabled={working || Boolean(catalog?.download && ['downloading', 'verifying'].includes(catalog.download.state) && !downloading)} onClick={() => void action(downloading ? 'pause' : 'download', { modelId })}>{downloading ? <Pause size={18} /> : <Download size={18} />}{downloading ? t('Пауза') : download?.state === 'paused' ? t('Продолжить загрузку') : t('Скачать модель')}</Button>}
        {model.installed && <Button type="button" disabled={working || saved} onClick={() => void action('select', { mode: 'local', modelId })}>{saved ? <Check size={18} /> : <BrainCircuit size={18} />}{saved ? t('Выбрано') : t('Использовать модель')}</Button>}
        <p className="ai-setup-note"><a href={model.source} target="_blank" rel="noreferrer">{t('Источник модели')}</a> · {model.license}</p>
      </div>}
    </section>}
    {mode === 'api' && <section className="ai-setup-detail" data-private>
      <h2>{t('Подключение API')}</h2>
      <label>{t('Провайдер')}<select value={provider} disabled={working} onChange={event => { setProvider(event.target.value); setApiKey(''); setConfirmed(false); setSaved(false); }}><option value="openrouter">OpenRouter · free</option><option value="cloudflare">Cloudflare Workers AI</option><option value="openai">OpenAI</option></select></label>
      <label>{t('API-ключ')}<input type="password" value={apiKey} maxLength={512} autoComplete="off" spellCheck={false} disabled={working} onChange={event => { setApiKey(event.target.value); setSaved(false); }} /></label>
      {provider === 'cloudflare' && <label>Account ID<input value={accountId} autoComplete="off" disabled={working} onChange={event => { setAccountId(event.target.value); setSaved(false); }} /></label>}
      {provider === 'openai' ? <label>{t('ID модели')}<input value={apiModel} autoComplete="off" disabled={working} onChange={event => { setApiModel(event.target.value); setSaved(false); }} placeholder="gpt-4.1-mini" /></label> : <p>{provider === 'openrouter' ? 'Gemma 4 31B · :free' : 'Qwen3 30B A3B'}</p>}
      {provider !== 'openrouter' && <label className="ai-setup-confirm"><input type="checkbox" checked={confirmed} onChange={event => { setConfirmed(event.target.checked); setSaved(false); }} />{provider === 'cloudflare' ? t('Аккаунт на Workers Free, без платных AI credits') : t('Разрешаю запросы по тарифу моего API-провайдера')}</label>}
      <p>{t('Ключ хранится в памяти сервера до закрытия приложения')}</p>
      <Button type="button" disabled={working || saved || !apiKey.trim() || (provider !== 'openrouter' && !confirmed) || (provider === 'cloudflare' && !accountId.trim()) || (provider === 'openai' && !apiModel.trim())} onClick={() => void action('select', { mode: 'api', provider, apiKey, accountId, model: apiModel, freeConfirmed: provider === 'cloudflare' && confirmed, paidAllowed: provider === 'openai' && confirmed })}>{saved ? t('Параметры сохранены') : t('Подключить')}</Button>
      {saved && <p role="status">{t('Ключ и доступность модели будут проверены при первом вопросе')}</p>}
    </section>}
    {mode === 'none' && <section className="ai-setup-detail"><h2>{t('Можно начать без ИИ')}</h2><p>{t('Модель можно будет подключить позже в настройках')}</p><Button type="button" disabled={working || saved} onClick={() => void action('select', { mode: 'none' })}>{saved ? t('ИИ отключён') : t('Продолжить без ИИ')}</Button></section>}
    {working && <p role="status">{t('Применяем настройку')}</p>}
    {error && <p role="alert">{error}</p>}
  </div>;
}

import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ArrowUpFromLine, ChevronDown, Download, GitBranch, RotateCw } from 'lucide-react';
import { t, useInterfaceLanguage } from '../i18n/locale';
import { isAndroidPreview } from '../platform/environment';
import { ProgressBar } from './ui';
import { androidReleaseNotes } from '../../package.json';

type State = 'idle' | 'checking' | 'current' | 'available' | 'downloading' | 'verifying' | 'ready' | 'permission' | 'installer' | 'error' | 'unconfigured' | 'authorization' | 'authorizing' | 'token-required' | 'token-invalid' | 'github-unavailable' | 'github-retry' | 'invite-required';
type Bridge = { postMessage: (command: string) => void; onmessage: ((event: MessageEvent<string>) => void) | null };
function ReleaseNotes({ notes, placement }: { notes: readonly string[]; placement: 'upcoming' | 'installed' }) {
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  return <div className="android-release-notes" data-release-notes={placement} data-expanded={open || undefined}>
    <button type="button" className="android-release-notes-toggle" aria-controls={bodyId}
      aria-expanded={open} onClick={() => setOpen(previous => !previous)}>
      <span>{t('Подробнее')}</span>
      <ChevronDown size={18} aria-hidden="true" />
    </button>
    <div id={bodyId} className="android-release-notes-body" aria-hidden={!open}>
      <div className="android-release-notes-content">
        <ul className="android-release-note-list">{notes.map((note, index) => <li key={index}>{note}</li>)}</ul>
      </div>
    </div>
  </div>;
}

const Updates = createContext({ status: 'idle' as State, version: '', githubConfigured: false, check: () => {}, install: () => {}, authorize: () => {} });

export function AndroidUpdateProvider({ children }: { children: ReactNode }) {
  const bridge = (window as Window & { CodePathUpdates?: Bridge }).CodePathUpdates;
  const [status, setStatus] = useState<State>('idle');
  const locale = useInterfaceLanguage();
  const [version, setVersion] = useState('');
  const [notes, setNotes] = useState<Partial<Record<'ru' | 'en', string[]>>>({});
  const [githubConfigured, setGithubConfigured] = useState(false);
  const [progress, setProgress] = useState(0);
  const [installFailed, setInstallFailed] = useState(false);
  const lastCheck = useRef(0);
  useEffect(() => {
    if (!bridge) return;
    bridge.onmessage = event => {
      const result = JSON.parse(event.data) as { status: State; version?: string; github?: boolean; progress?: number; notes?: Partial<Record<'ru' | 'en', unknown>> };
      if (result.github !== undefined) setGithubConfigured(result.github);
      else if (['authorization', 'github-unavailable', 'github-retry', 'invite-required'].includes(result.status)) setGithubConfigured(true);
      if (typeof result.progress === 'number') setProgress(Math.max(0, Math.min(100, result.progress)));
      if (result.version) {
        setVersion(result.version);
        const clean = (value: unknown) => Array.isArray(value) ? value.filter((line): line is string => typeof line === "string" && line.length > 0 && line.length <= 240).slice(0, 12) : [];
        setNotes({ ru: clean(result.notes?.ru), en: clean(result.notes?.en) });
      }
      if (result.status === 'error' && result.version) setInstallFailed(true);
      if (result.status === 'current') setVersion('');
      setStatus(result.status);
    };
    lastCheck.current = Date.now();
    bridge.postMessage('check');
    return () => { bridge.onmessage = null; };
  }, [bridge]);
  useEffect(() => {
    if (!bridge || !['current', 'available', 'error', 'installer'].includes(status)) return;
    function onResume() {
      if (document.hidden || status !== 'installer' && Date.now() - lastCheck.current < 30000) return;
      lastCheck.current = Date.now();
      bridge?.postMessage('check');
    }
    document.addEventListener('visibilitychange', onResume);
    return () => document.removeEventListener('visibilitychange', onResume);
  }, [bridge, status]);
  function check() {
    lastCheck.current = Date.now();
    setInstallFailed(false);
    setStatus(bridge ? 'checking' : 'unconfigured');
    bridge?.postMessage('check');
  }
  function authorize() {
    setStatus('authorizing');
    bridge?.postMessage('authorize');
  }
  function install() {
    setProgress(status === 'ready' ? 100 : 0);
    setInstallFailed(true);
    setStatus(status === 'ready' ? 'verifying' : 'downloading');
    bridge?.postMessage('install');
  }
  const receiving = status === 'downloading' || status === 'verifying';
  useEffect(() => {
    if (!bridge || !receiving) return;
    const poll = () => { if (!document.hidden) bridge.postMessage('transfer'); };
    const timer = window.setInterval(poll, 1250);
    document.addEventListener('visibilitychange', poll);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', poll);
    };
  }, [bridge, receiving]);
  const releaseNotes = notes[locale]?.length ? notes[locale] : notes.ru?.length ? notes.ru : notes.en;
  const visible = version && (status === 'ready' || status === 'available' || status === 'checking' || receiving || status === 'permission' || status === 'installer' || status === 'error' && installFailed);
  return <Updates.Provider value={{status, version, githubConfigured, check, install, authorize}}>
    {children}
    {visible && <aside key={version} className="android-update-banner" aria-label={t('Обновление CodePath')} data-status={status}>
      <span className="android-update-emblem" aria-hidden="true"><ArrowUpFromLine size={22} /></span>
      <div className="android-update-copy" role="status"><strong>{t(status === 'verifying' ? 'Проверяем файл…' : status === 'downloading' ? 'Загрузка…' : status === 'ready' ? 'Обновление скачано' : 'Доступна новая версия')}</strong><small>{version}</small></div>
      {receiving ? <output className="android-update-percent" aria-label={t("Загрузка обновления")}>{progress}%</output>
        : <button type="button" className="button button-primary" disabled={status === 'checking' || status === 'installer'} onClick={install}>
          <Download size={17} aria-hidden="true" />{t(status === 'ready' ? 'Перезапустить' : 'Обновить')}
        </button>}
      {status === 'available' && !!releaseNotes?.length && <ReleaseNotes placement="upcoming" notes={releaseNotes} />}
      {receiving && <ProgressBar className="android-update-progress" label={t('Обновление CodePath')} value={progress} />}
      {status === 'permission' && <small role="status">{t('Разреши установку для CodePath и нажми «Обновить» снова')}</small>}
      {status === 'installer' && <small role="status">{t('Подтверди установку')}</small>}
      {status === 'error' && <small role="status">{t('Не удалось подготовить обновление')}</small>}
    </aside>}
  </Updates.Provider>;
}

export function AndroidGithubProviderNotice() {
  const { status, githubConfigured } = useContext(Updates);
  if (!isAndroidPreview() || !githubConfigured) return null;
  const message = status === 'authorizing' ? 'Подтверди доступ на GitHub…'
    : status === 'github-unavailable' ? 'GitHub не подключён'
    : status === 'github-retry' ? 'Не удалось войти через GitHub. Попробуй ещё раз'
    : status === 'invite-required' ? 'Прими приглашение в закрытый репозиторий и войди снова' : '';
  return message ? <p className="github-update-notice" role="status">{t(message)}</p> : null;
}

export function AndroidUpdateSettings() {
  const locale = useInterfaceLanguage();
  const { status, version, check, install, authorize, githubConfigured } = useContext(Updates);
  if (!isAndroidPreview()) return null;
  const message = status === 'current' ? t('Установлена последняя версия')
    : status === 'checking' ? t('Проверяем обновления…')
    : status === 'authorization' ? t('Для закрытых обновлений войди в GitHub')
    : status === 'token-required' ? t('Подключи доступ к закрытым обновлениям')
    : status === 'token-invalid' ? t('GitHub не подключён')
    : status === 'unconfigured' ? t('Канал обновлений пока не подключён')
    : status === 'error' ? t('Не удалось проверить обновления')
    : version ? t('Доступна новая версия') + ' · ' + version : '';
  return <div className="update-settings">
    <button type="button" className="button button-secondary" disabled={['checking', 'downloading', 'verifying', 'authorizing', 'installer'].includes(status)} onClick={check}>
      <RotateCw size={17} aria-hidden="true" />{t('Проверить обновления')}
    </button>
    {status === 'ready' && <button type="button" className="button button-primary" onClick={install}>
      <RotateCw size={17} aria-hidden="true" />{t('Перезапустить')}
    </button>}
    {githubConfigured && ['authorization','github-unavailable','github-retry','invite-required'].includes(status) &&
      <button type="button" className="button button-secondary" onClick={authorize}>{t('Подключить GitHub для обновлений')}</button>}
    {message && <p role="status">{message}</p>}
    <AndroidGithubProviderNotice />
    <ReleaseNotes placement="installed" notes={androidReleaseNotes[locale]} />
  </div>;
}

export function AndroidTesterAccess() {
  const { status, authorize } = useContext(Updates);
  if (!isAndroidPreview() || !['authorization', 'github-unavailable', 'github-retry', 'invite-required', 'authorizing'].includes(status)) return null;
  return <div className="tester-update-access">
    <button type="button" className="button button-secondary" onClick={() => authorize()} disabled={status === 'authorizing'}>
      <GitBranch size={17} aria-hidden="true" />{t('Войти через GitHub')}
    </button>
    <p role="status">{t(status === 'github-unavailable' ? 'GitHub не подключён'
      : status === 'github-retry' ? 'Не удалось войти через GitHub. Попробуй ещё раз'
      : status === 'invite-required' ? 'Прими приглашение в закрытый репозиторий и войди снова'
      : status === 'authorizing' ? 'Подтверди доступ на GitHub…' : 'Для закрытых обновлений')}</p>
  </div>;
}

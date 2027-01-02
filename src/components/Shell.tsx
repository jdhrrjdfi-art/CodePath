import { isAndroidPreview } from '../platform/environment';
import {nextToolbarTheme, rememberPaletteOrigin} from '../appearance/palette-transition';
import { fetchTutor, usesDeviceTutor } from '../ai/tutor-fetch';
import { DockSnow } from './DockSnow';
import { appearanceSettings } from '../appearance/settings';
import { MobileNavigation } from './MobileNavigation';
import { LanguageSwitch } from './LanguageSwitch';
import { t } from "../i18n/locale";
import { HomeGlyph, PathGlyph, CodeGlyph, StatsGlyph, SettingsGlyph } from './NavigationGlyph';
import { Gauge, Moon, ShieldCheck, Sun } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useSelectionMotion, useSurfaceMotion } from '../appearance/motion';
import type { Page } from '../domain/types';
import { useLearning } from '../state/learning-context';
import { Logo } from './ui';
import { displayName } from '../../package.json';
import { pageHref } from '../learning/navigation';
import {useAccounts} from '../accounts/account-context';
import { ProPromotion } from './ProPromotion';
import { GoogleAccountPanel } from './GoogleAccountPanel';
import { formatBudgetCountdown, remainingBudgetSeconds, shouldSyncBudgetAtZero } from '../ai/budget-countdown';

export const navigation = [
  { id: 'home', get label() { return t("Главная"); }, get mobileLabel() { return t("Главная"); }, icon: HomeGlyph },
  { id: 'learn', get label() { return t("Мой путь"); }, get mobileLabel() { return t("Путь"); }, icon: PathGlyph },
  { id: 'playground', get label() { return t("Песочница"); }, get mobileLabel() { return t("Код"); }, icon: CodeGlyph },
  { id: 'progress', get label() { return t("Прогресс"); }, get mobileLabel() { return t("Прогресс"); }, icon: StatsGlyph },
] as const;

export function Shell({ page, routeKey, children }: { page: Page; routeKey: string; children: ReactNode }) {
  const { profile, updateSettings, recordActiveLearning, storageError } = useLearning();
  const [systemDark, setSystemDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches);
  const dark = profile.settings.theme === 'system' ? systemDark : profile.settings.theme === 'dark';
  useEffect(() => {
    if (profile.settings.theme !== 'system') return;
    const media = matchMedia('(prefers-color-scheme: dark)');
    const refresh = () => setSystemDark(media.matches);
    refresh();
    media.addEventListener('change', refresh);
    return () => media.removeEventListener('change', refresh);
  }, [profile.settings.theme]);
  const account=useAccounts();
  const [hourly,setHourly]=useState<{used:number;limit:number;resetAt:number|null}|null>(null);
  const [budgetApplies,setBudgetApplies]=useState<boolean|null>(null);
  const [clockNow,setClockNow]=useState(()=>Date.now());
  const [serverClock,setServerClock]=useState<{at:number;received:number}|null>(null);
  const statusRefresh=useRef<()=>void>(()=>{});
  const zeroSyncedReset=useRef<number|null>(null);
  useEffect(()=>{
    if(page!=='learn'&&page!=='playground')return;
    let lastActivity=0;
    const mark=()=>{if(document.visibilityState==='visible')lastActivity=Date.now();};
    for(const name of ['pointerdown','keydown','wheel'])window.addEventListener(name,mark,{passive:true});
    const timer=window.setInterval(()=>{if(document.visibilityState==='visible'&&Date.now()-lastActivity<=15000)recordActiveLearning(15);},15000);
    return()=>{window.clearInterval(timer);for(const name of ['pointerdown','keydown','wheel'])window.removeEventListener(name,mark);};
  },[page,recordActiveLearning]);
  const ownModel=profile.aiSetup?.mode==='local'||profile.aiSetup?.mode==='external'||(profile.aiSetup?.mode==='api'&&profile.aiSetup.api?.provider!=='cloudflare')||budgetApplies===false;
  useEffect(()=>{const controller=new AbortController();let sequence=0;setHourly(null);setBudgetApplies(null);const refresh=()=>{if(document.visibilityState==='hidden'||usesDeviceTutor(profile.aiSetup?.mode))return;const request=++sequence;fetchTutor('/api/tutor/status',{signal:controller.signal,cache:'no-store'}).then(response=>response.ok?response.json():null).then(value=>{if(!controller.signal.aborted&&request===sequence){const nextHourly=value?.hourly&&Number.isFinite(value.hourly.used)&&Number.isFinite(value.hourly.limit)?value.hourly:null;setHourly(nextHourly);setBudgetApplies(typeof value?.budgetApplies==='boolean'?value.budgetApplies:null);if(Number.isFinite(value?.serverNow)){setServerClock({at:value.serverNow,received:Date.now()});if(nextHourly?.resetAt!==zeroSyncedReset.current)zeroSyncedReset.current=null;}}}).catch(()=>{});};statusRefresh.current=refresh;refresh();const tick=()=>setClockNow(Date.now());const onResume=()=>{if(document.visibilityState==='visible'){tick();refresh();}};const secondTimer=window.setInterval(tick,1000);const syncTimer=window.setInterval(refresh,60000);window.addEventListener('focus',onResume);document.addEventListener('visibilitychange',onResume);return()=>{controller.abort();statusRefresh.current=()=>{};window.clearInterval(secondTimer);window.clearInterval(syncTimer);window.removeEventListener('focus',onResume);document.removeEventListener('visibilitychange',onResume);};},[account.user?.id,profile.aiSetup?.mode,profile.aiSetup?.modelId,profile.aiSetup?.api?.provider,profile.aiSetup?.api?.model]);
  const remaining=hourly?Math.max(0,Math.min(100,Math.round((hourly.limit-hourly.used)/hourly.limit*100))):null;
  const resetSeconds=hourly?.resetAt&&serverClock?remainingBudgetSeconds(hourly.resetAt,{serverNow:serverClock.at,clientNow:serverClock.received},clockNow):null;
  const resetCountdown=resetSeconds===null?null:formatBudgetCountdown(resetSeconds);
  useEffect(()=>{if(shouldSyncBudgetAtZero(hourly?.resetAt,resetSeconds,zeroSyncedReset.current)){zeroSyncedReset.current=hourly!.resetAt!;statusRefresh.current();}},[hourly?.resetAt,resetSeconds]);
  const noModel=!profile.aiSetup||profile.aiSetup.mode==='none';
  const main = useRef<HTMLElement>(null);
  const android = isAndroidPreview();
  const positions = useRef(new Map<string, number>());
  const previousRoute = useRef(routeKey);
  useLayoutEffect(() => {
    if (previousRoute.current === routeKey) return;
    previousRoute.current = routeKey;
    if (android && main.current) {
      const panel = main.current;
      panel.scrollTo({top: positions.current.get(routeKey) ?? 0, left: 0, behavior: 'instant'});
      // Transforming a page widens WebView's visual viewport, shifting the dock.
      // Keep the scroll container stationary, including during interrupted taps.
      if (document.documentElement.dataset.motion === 'on' && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        panel.firstElementChild?.animate([{opacity: .72}, {opacity: 1}], {duration: 150, easing:'ease-out'});
      }
    }
    // The dock follows <main> in the tab order. Keyboard users would otherwise
    // jump past the new page when they press Tab after activating its link.
    const active = document.activeElement;
    if (active instanceof HTMLAnchorElement && active.matches('.mobile-nav a:focus-visible') && active.hash === routeKey) {
      main.current?.focus({preventScroll: true});
    }
  }, [routeKey, android]);
  const nav = useRef<HTMLElement>(null);
  useSelectionMotion(nav, page);
  useSurfaceMotion(main, routeKey, 'page', !android);
  return <div className="app-shell">
    <a href="#main" className="skip-link" onClick={(event) => { event.preventDefault(); document.getElementById('main')?.focus(); }}>{t("К содержимому")}</a>
    <aside className="sidebar">
      <div className={'brand-with-pro'+(account.user?.tier==='pro'?' is-pro':'')}><a href="#/" className="brand-link brand-home-link" aria-label={(account.user?.tier==='pro'?'CodePath Pro':displayName) + t(" — главная")} onClick={() => { if (page === "home") window.scrollTo({ top: 0, behavior: document.documentElement.dataset.motion === "on" ? "smooth" : "instant" }); }}><Logo accentPath />{account.user?.tier==='pro'&&<span className="pro-badge" aria-hidden="true">Pro</span>}</a></div>
      <nav ref={nav} className="animated-navigation" aria-label={t("Основная навигация")}><span className="navigation-indicator" aria-hidden="true"/>{navigation.map(({ id, label, icon: Icon }) => <a key={id} href={pageHref(id)} className={`nav-item ${page === id ? 'active' : ''}`} aria-current={page === id ? 'page' : undefined}><Icon size={23} /><span>{label}</span></a>)}</nav>
      <ProPromotion/>
      <div className="sidebar-hour-limit" aria-label={t('Лимит ИИ')}><div className="sidebar-limit-heading"><span><Gauge size={15}/>{t('Лимит ИИ')}</span><strong>{noModel?'—':ownModel?'':remaining===null?'—':`${remaining}%`}</strong></div>{!noModel&&(ownModel?<p>{t('Лимит CodePath не расходуется')}</p>:remaining!==null?<><div className="sidebar-limit-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={remaining} aria-label={t('Остаток часового бюджета')}><span style={{width:`${remaining}%`}}/></div><div className="sidebar-limit-reset"><span>{t('До обновления')}</span><span>{resetCountdown??'—'}</span></div></>:<p>{t('Данные о лимите загружаются')}</p>)}</div>
    </aside>
    <div className="app-main">
      <header className="topbar"><div className="topbar-actions"><div className="topbar-account-profile"><GoogleAccountPanel profileAccess /></div><LanguageSwitch /><button data-palette-control className="icon-button" onClick={event => {
        rememberPaletteOrigin(event.currentTarget,event);
        updateSettings({ theme: nextToolbarTheme(dark) });
      }} aria-label={dark ? t("Включить светлую тему") : t("Включить тёмную тему")}>{dark ? <Sun size={18} /> : <Moon size={18} />}</button><a className="icon-button topbar-settings" href="#/settings" aria-label={t("Настройки")} title={t("Настройки")} aria-current={page === 'settings' ? 'page' : undefined}><SettingsGlyph size={19} /></a></div></header>
      {storageError && <div className="storage-error" role="alert"><ShieldCheck size={18} />{storageError}</div>}
      <main ref={main} id="main" onScroll={android ? event => {
        if (routeKey === '#/settings' || navigation.some(tab => pageHref(tab.id) === routeKey)) {
          positions.current.set(routeKey, event.currentTarget.scrollTop);
        }
      } : undefined} data-page={page} tabIndex={-1} className={page === 'learn' || page === 'playground' ? 'workspace-main' : 'page-main'}>{children}</main>
      <MobileNavigation tabs={navigation} page={page} />
      {appearanceSettings(profile.settings.appearance).snow && <DockSnow />}
    </div>
  </div>;
}

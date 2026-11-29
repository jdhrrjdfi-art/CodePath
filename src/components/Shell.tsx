import { MobileNavigation } from './MobileNavigation';
import { LanguageSwitch } from './LanguageSwitch';
import { GoogleAccountPanel } from './GoogleAccountPanel';
import { t } from "../i18n/locale";
import { ArrowUpRight, BookOpen, ChartNoAxesCombined, ChevronRight, CodeXml, Gauge, House, Leaf, Moon, Settings, ShieldCheck, Sun } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useSelectionMotion, useSurfaceMotion } from '../appearance/motion';
import type { Page } from '../domain/types';
import { useLearning } from '../state/learning-context';
import { Logo } from './ui';
import { displayName } from '../../package.json';
import { pageHref } from '../learning/navigation';
import {useAccounts} from '../accounts/account-context';
import { ProPromotion } from './ProPromotion';

export const navigation = [
  { id: 'home', get label() { return t("Главная"); }, get mobileLabel() { return t("Главная"); }, icon: House },
  { id: 'learn', get label() { return t("Мой путь"); }, get mobileLabel() { return t("Путь"); }, icon: BookOpen },
  { id: 'playground', get label() { return t("Песочница"); }, get mobileLabel() { return t("Код"); }, icon: CodeXml },
  { id: 'progress', get label() { return t("Прогресс"); }, get mobileLabel() { return t("Прогресс"); }, icon: ChartNoAxesCombined },
] as const;

export function Shell({ page, routeKey, children }: { page: Page; routeKey: string; children: ReactNode }) {
  const { profile, updateSettings, recordActiveLearning, storageError } = useLearning();
  const account=useAccounts();
  const [hourly,setHourly]=useState<{used:number;limit:number;resetAt:number|null}|null>(null);
  const [budgetApplies,setBudgetApplies]=useState<boolean|null>(null);
  const [now,setNow]=useState(performance.now());
  const [serverClock,setServerClock]=useState<{at:number;received:number}|null>(null);
  useEffect(()=>{
    if(page!=='learn'&&page!=='playground')return;
    let lastActivity=0;
    const mark=()=>{if(document.visibilityState==='visible')lastActivity=Date.now();};
    for(const name of ['pointerdown','keydown','wheel'])window.addEventListener(name,mark,{passive:true});
    const timer=window.setInterval(()=>{if(document.visibilityState==='visible'&&Date.now()-lastActivity<=15000)recordActiveLearning(15);},15000);
    return()=>{window.clearInterval(timer);for(const name of ['pointerdown','keydown','wheel'])window.removeEventListener(name,mark);};
  },[page,recordActiveLearning]);
  const ownModel=profile.aiSetup?.mode==='local'||profile.aiSetup?.mode==='external'||(profile.aiSetup?.mode==='api'&&profile.aiSetup.api?.provider!=='cloudflare')||budgetApplies===false;
  useEffect(()=>{const controller=new AbortController();const refresh=()=>{if(document.visibilityState==='hidden')return;fetch('/api/tutor/status',{signal:controller.signal,cache:'no-store'}).then(response=>response.ok?response.json():null).then(value=>{if(!controller.signal.aborted){setHourly(value?.hourly&&Number.isFinite(value.hourly.used)&&Number.isFinite(value.hourly.limit)?value.hourly:null);setBudgetApplies(typeof value?.budgetApplies==='boolean'?value.budgetApplies:null);if(Number.isFinite(value?.serverNow))setServerClock({at:value.serverNow,received:performance.now()});}}).catch(()=>{});};refresh();window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);const timer=window.setInterval(()=>{setNow(performance.now());refresh();},60000);return()=>{controller.abort();window.clearInterval(timer);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};},[account.user?.id,routeKey]);
  const remaining=hourly?Math.max(0,Math.min(100,Math.round((hourly.limit-hourly.used)/hourly.limit*100))):null;
  const resetMinutes=hourly?.resetAt&&serverClock?Math.max(0,Math.ceil((hourly.resetAt-serverClock.at-(now-serverClock.received))/60000)):null;
  const noModel=!profile.aiSetup||profile.aiSetup.mode==='none';
  const main = useRef<HTMLElement>(null);
  const nav = useRef<HTMLElement>(null);
  useSelectionMotion(nav, page);
  useSurfaceMotion(main, routeKey, 'page');
  return <div className="app-shell">
    <a href="#main" className="skip-link" onClick={(event) => { event.preventDefault(); document.getElementById('main')?.focus(); }}>{t("К содержимому")}</a>
    <aside className="sidebar">
      <div className={'brand-with-pro'+(account.user?.tier==='pro'?' is-pro':'')}><a href="#/" className="brand-link brand-home-link" aria-label={(account.user?.tier==='pro'?'CodePath Pro':displayName) + t(" — главная")} onClick={() => { if (page === "home") window.scrollTo({ top: 0, behavior: document.documentElement.dataset.motion === "on" ? "smooth" : "instant" }); }}><Logo accentPath />{account.user?.tier==='pro'&&<span className="pro-badge" aria-hidden="true">Pro</span>}</a></div>
      <p className="nav-caption">{t("ПРОСТРАНСТВО")}</p>
      <nav ref={nav} className="animated-navigation" aria-label={t("Основная навигация")}><span className="navigation-indicator" aria-hidden="true"/>{navigation.map(({ id, label, icon: Icon }) => <a key={id} href={pageHref(id)} className={`nav-item ${page === id ? 'active' : ''}`} aria-current={page === id ? 'page' : undefined}><Icon size={19} /><span>{label}</span></a>)}</nav>
      <div className="sidebar-hour-limit" aria-label="Часовой лимит ИИ"><div className="sidebar-limit-heading"><span><Gauge size={15}/>Лимит ИИ</span><strong>{noModel?'—':ownModel?'':remaining===null?'—':`${remaining}%`}</strong></div>{!noModel&&(ownModel?<p>Лимит CodePath не расходуется</p>:remaining!==null?<><div className="sidebar-limit-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={remaining} aria-label="Остаток часового бюджета"><span style={{width:`${remaining}%`}}/></div><div className="sidebar-limit-reset"><span>До обновления</span><span>{resetMinutes===null?'—':`${resetMinutes} мин`}</span></div></>:<p>Данные о лимите загружаются</p>)}</div>
      <GoogleAccountPanel />
      <div className="sidebar-bottom">
        {page==='home'?<ProPromotion/>:<div className="sidebar-note"><Leaf size={20} /><p>{t(page === "playground" ? "Мой путь" : "Песочница")}</p><span>{t(page === "playground" ? "Выбери тему и продолжай учиться" : "Пиши код и проверяй результат")}</span><a href={pageHref(page === "playground" ? "learn" : "playground")}>{t(page === "playground" ? "Открыть мой путь" : "Открыть песочницу")}<ArrowUpRight size={14} /></a></div>}
        {account.user?.admin&&<button type="button" className="button button-secondary account-directory-link" onClick={account.openDirectory}><ShieldCheck size={18}/>{t('Аккаунты')}</button>}
        <div className="profile-chip"><GoogleAccountPanel profileAccess /><a className="icon-button profile-settings" href="#/settings" aria-label={t("Настройки")} title={t("Настройки")} aria-current={page === 'settings' ? 'page' : undefined}><Settings size={19} /></a></div>
      </div>
    </aside>
    <div className="app-main">
      <header className="topbar"><div className="breadcrumb"><a className="mobile-brand brand-home-link" href="#/" aria-label={displayName + t(" — главная")} onClick={() => { if (page === "home") window.scrollTo({ top: 0, behavior: document.documentElement.dataset.motion === "on" ? "smooth" : "instant" }); }}><Logo compact accentPath /></a><span className="desktop-crumb">{t("Пространство")}</span><ChevronRight size={14} /><span>{navigation.find((item) => item.id === page)?.label ?? (page === 'settings' ? t("Настройки") : '')}</span></div><div className="topbar-actions"><button data-palette-control className="icon-button" onClick={() => updateSettings({ theme: profile.settings.theme === 'dark' ? 'light' : 'dark' })} aria-label={profile.settings.theme === 'dark' ? t("Включить светлую тему") : t("Включить тёмную тему")}>{profile.settings.theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button><LanguageSwitch /><a className="icon-button mobile-profile-settings" href="#/settings" aria-label={t("Настройки")} title={t("Настройки")} aria-current={page === 'settings' ? 'page' : undefined}><Settings size={19} /></a></div></header>
      {storageError && <div className="storage-error" role="alert"><ShieldCheck size={18} />{storageError}</div>}
      <main ref={main} id="main" data-page={page} tabIndex={-1} className={page === 'learn' || page === 'playground' ? 'workspace-main' : 'page-main'}>{children}</main>
      {account.user?.admin && <div className="mobile-account-access"><button type="button" className="button button-secondary account-directory-link" onClick={account.openDirectory}><ShieldCheck size={18}/>{t('Аккаунты')}</button></div>}
      <MobileNavigation tabs={navigation} page={page} />
    </div>
  </div>;
}

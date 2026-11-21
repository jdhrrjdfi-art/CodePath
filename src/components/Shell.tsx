import { MobileNavigation } from './MobileNavigation';
import { LanguageSwitch } from './LanguageSwitch';
import { GoogleAccountPanel } from './GoogleAccountPanel';
import { t } from "../i18n/locale";
import { ArrowUpRight, BookOpen, ChartNoAxesCombined, ChevronRight, CodeXml, House, Leaf, Moon, Settings, ShieldCheck, Sun } from 'lucide-react';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { useSurfaceMotion } from '../appearance/motion';
import type { Page } from '../domain/types';
import { useLearning } from '../state/learning-context';
import { Logo } from './ui';
import { displayName } from '../../package.json';
import { pageHref } from '../learning/navigation';
import {useAccounts} from '../accounts/account-context';

export const navigation = [
  { id: 'home', get label() { return t("Главная"); }, get mobileLabel() { return t("Главная"); }, icon: House },
  { id: 'learn', get label() { return t("Мой путь"); }, get mobileLabel() { return t("Путь"); }, icon: BookOpen },
  { id: 'playground', get label() { return t("Песочница"); }, get mobileLabel() { return t("Код"); }, icon: CodeXml },
  { id: 'progress', get label() { return t("Прогресс"); }, get mobileLabel() { return t("Прогресс"); }, icon: ChartNoAxesCombined },
] as const;

export function Shell({ page, routeKey, children }: { page: Page; routeKey: string; children: ReactNode }) {
  const { profile, updateSettings, storageError } = useLearning();
  const account=useAccounts();
  const main = useRef<HTMLElement>(null);
  const previousPage = useRef(page);
  useSurfaceMotion(main, routeKey, 'page', previousPage.current === page);
  useLayoutEffect(()=>{
    if(previousPage.current===page)return;
    previousPage.current=page;
    const element=main.current;
    if(!element||document.documentElement.dataset.motion!=='on'||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const animation=element.animate([{opacity:.78},{opacity:1}],{duration:270,easing:'ease-out'});
    animation.id='codepath-tab-content';
    return ()=>animation.cancel();
  },[page]);
  return <div className="app-shell">
    <a href="#main" className="skip-link" onClick={(event) => { event.preventDefault(); document.getElementById('main')?.focus(); }}>{t("К содержимому")}</a>
    <aside className="sidebar">
      <a href="#/" className="brand-link brand-home-link" aria-label={displayName + t(" — главная")} onClick={() => { if (page === "home") window.scrollTo({ top: 0, behavior: document.documentElement.dataset.motion === "on" ? "smooth" : "instant" }); }}><Logo /></a>
      <p className="nav-caption">{t("ПРОСТРАНСТВО")}</p>
      <nav aria-label={t("Основная навигация")}>{navigation.map(({ id, label, icon: Icon }) => <a key={id} href={pageHref(id)} className={`nav-item ${page === id ? 'active' : ''}`} aria-current={page === id ? 'page' : undefined}><Icon size={19} /><span>{label}</span>{page === id && <span className="nav-active-dot" />}</a>)}</nav>
      <GoogleAccountPanel />
      <div className="sidebar-bottom">
        <div className="sidebar-note"><Leaf size={20} /><p>{t("Большие идеи")}<br />{t("начинаются с малого.")}</p><span>{t("Одна строка кода за раз.")}</span><a href="#/playground">{t("Попробовать своё ")}<ArrowUpRight size={14} /></a></div>
        {account.user?.admin&&<button type="button" className="button button-secondary account-directory-link" onClick={account.openDirectory}><ShieldCheck size={18}/>{t('Аккаунты')}</button>}
        <div className="profile-chip"><GoogleAccountPanel profileAccess /><a className="icon-button profile-settings" href="#/settings" aria-label={t("Настройки")} title={t("Настройки")} aria-current={page === 'settings' ? 'page' : undefined}><Settings size={19} /></a></div>
      </div>
    </aside>
    <div className="app-main">
      <header className="topbar"><div className="breadcrumb"><a className="mobile-brand brand-home-link" href="#/" aria-label={displayName + t(" — главная")} onClick={() => { if (page === "home") window.scrollTo({ top: 0, behavior: document.documentElement.dataset.motion === "on" ? "smooth" : "instant" }); }}><Logo compact /></a><span className="desktop-crumb">{t("Пространство")}</span><ChevronRight size={14} /><span>{navigation.find((item) => item.id === page)?.label ?? (page === 'settings' ? t("Настройки") : '')}</span></div><div className="topbar-actions"><span className="local-status"><i />{t("Всё начинается с практики")}</span><button className="icon-button" onClick={() => updateSettings({ theme: profile.settings.theme === 'dark' ? 'light' : 'dark' })} aria-label={profile.settings.theme === 'dark' ? t("Включить светлую тему") : t("Включить тёмную тему")}>{profile.settings.theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button><LanguageSwitch /><a className="icon-button mobile-profile-settings" href="#/settings" aria-label={t("Настройки")} title={t("Настройки")} aria-current={page === 'settings' ? 'page' : undefined}><Settings size={19} /></a></div></header>
      {storageError && <div className="storage-error" role="alert"><ShieldCheck size={18} />{storageError}</div>}
      <main ref={main} id="main" data-page={page} tabIndex={-1} className={page === 'learn' || page === 'playground' ? 'workspace-main' : 'page-main'}>{children}</main>
      {account.user?.admin && <div className="mobile-account-access"><button type="button" className="button button-secondary account-directory-link" onClick={account.openDirectory}><ShieldCheck size={18}/>{t('Аккаунты')}</button></div>}
      <MobileNavigation tabs={navigation} page={page} />
    </div>
  </div>;
}

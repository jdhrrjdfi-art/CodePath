import { ArrowUpRight, BookOpen, ChartNoAxesCombined, ChevronRight, CodeXml, House, Leaf, Moon, Settings, ShieldCheck, Sun } from 'lucide-react';
import { useRef, type ReactNode } from 'react';
import { useSurfaceMotion } from '../appearance/motion';
import type { Page } from '../domain/types';
import { useLearning } from '../state/learning-context';
import { Logo } from './ui';
import { describeInterest } from '../content/interests';
import { displayName } from '../../package.json';
import { pageHref } from '../learning/navigation';
import { chosenInterests } from '../content/supplementary-courses';

export const navigation = [
  { id: 'home', label: 'Главная', icon: House },
  { id: 'learn', label: 'Мой путь', icon: BookOpen },
  { id: 'playground', label: 'Песочница', icon: CodeXml },
  { id: 'progress', label: 'Прогресс', icon: ChartNoAxesCombined },
] as const;

export function Shell({ page, routeKey, children }: { page: Page; routeKey: string; children: ReactNode }) {
  const { profile, updateSettings, storageError } = useLearning();
  const interests = chosenInterests(profile.learningPreferences?.interests ?? []);
  const main = useRef<HTMLElement>(null);
  useSurfaceMotion(main, routeKey, 'page');
  return <div className="app-shell">
    <a href="#main" className="skip-link" onClick={(event) => { event.preventDefault(); document.getElementById('main')?.focus(); }}>К содержимому</a>
    <aside className="sidebar">
      <a href="#/" className="brand-link" aria-label={displayName + ' — главная'}><Logo /></a>
      <div className="workspace-label"><BookOpen size={18} aria-hidden="true" /><div>Твои интересы<small>{interests.length ? interests.map(interest => describeInterest(interest).title).join(' · ') : 'Выбор остаётся за тобой'}</small></div></div>
      <p className="nav-caption">ПРОСТРАНСТВО</p>
      <nav aria-label="Основная навигация">{navigation.map(({ id, label, icon: Icon }) => <a key={id} href={pageHref(id)} className={`nav-item ${page === id ? 'active' : ''}`} aria-current={page === id ? 'page' : undefined}><Icon size={19} /><span>{label}</span>{page === id && <span className="nav-active-dot" />}</a>)}</nav>
      <div className="sidebar-bottom">
        <div className="sidebar-note"><Leaf size={20} /><p>Большие идеи<br />начинаются с малого.</p><span>Одна строка кода за раз.</span><a href="#/playground">Попробовать своё <ArrowUpRight size={14} /></a></div>
        <div className="profile-chip"><span className="user-avatar">Р</span><div>Разработчик<small>Локальный профиль</small></div><a className="icon-button profile-settings" href="#/settings" aria-label="Настройки" title="Настройки" aria-current={page === 'settings' ? 'page' : undefined}><Settings size={19} /></a></div>
      </div>
    </aside>
    <div className="app-main">
      <header className="topbar"><div className="breadcrumb"><span className="mobile-brand"><Logo compact /></span><span className="desktop-crumb">Пространство</span><ChevronRight size={14} /><span>{navigation.find((item) => item.id === page)?.label ?? (page === 'settings' ? 'Настройки' : '')}</span></div><div className="topbar-actions"><span className="local-status"><i />Всё начинается с практики</span><button className="icon-button" onClick={() => updateSettings({ theme: profile.settings.theme === 'dark' ? 'light' : 'dark' })} aria-label={profile.settings.theme === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему'}>{profile.settings.theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button><a className="icon-button mobile-profile-settings" href="#/settings" aria-label="Настройки" title="Настройки" aria-current={page === 'settings' ? 'page' : undefined}><Settings size={19} /></a></div></header>
      {storageError && <div className="storage-error" role="alert"><ShieldCheck size={18} />{storageError}</div>}
      <main ref={main} id="main" data-page={page} tabIndex={-1} className={page === 'learn' || page === 'playground' ? 'workspace-main' : 'page-main'}>{children}</main>
      <nav className="mobile-nav" aria-label="Мобильная навигация">{navigation.map(({ id, label, icon: Icon }) => <a key={id} href={pageHref(id)} aria-current={page === id ? 'page' : undefined}><Icon size={20} /><span>{label}</span></a>)}</nav>
    </div>
  </div>;
}

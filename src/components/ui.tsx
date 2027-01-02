import { t } from "../i18n/locale";
import { ArrowUpRight, Check, CodeXml } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Children, useLayoutEffect, useRef } from 'react';
import { surfaceMotion } from '../appearance/motion';
import { displayName } from '../../package.json';

export function Button({ children, variant = 'primary', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost'; children: ReactNode }) {
  return <button className={`button button-${variant} ${className}`} {...props}>{Children.map(children,child=>typeof child==='string'?<span className="button-label">{child}</span>:child)}</button>;
}
export function Logo({ compact = false, accentPath = false }: { compact?: boolean; accentPath?: boolean }) {
  return <span className={`brand${accentPath ? ' brand-accent-path' : ''}`} role="img" aria-label={displayName}>
    <span className="brand-symbol"><svg className="codepath-emblem" viewBox="0 0 56 56" width="34" height="34" fill="none" aria-hidden="true" focusable="false">
      <path d="M24 21h-7a9 9 0 0 0 0 18h7" stroke="var(--emblem-text, var(--text))" strokeWidth="5.5" strokeLinecap="round" />
      <path d="M30 46V21h8a9 9 0 0 1 0 18h-8" stroke={accentPath ? 'var(--accent)' : 'var(--emblem-ink, var(--accent))'} strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M8 20c1-9 8-14 15-13l3 6c-6 0-8 3-9 7Z" fill="#e63b50" />
      <path d="M8 20h13" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
      <circle cx="27" cy="13" r="3" fill="#fff" />
      <path d="M11 46h6m-3-3v6M47 13h6m-3-3v6" stroke="#edf8ff" strokeWidth="1.5" strokeLinecap="round" />
    </svg></span>
    {!compact && <span className="brand-wordmark" aria-hidden="true"><span>Code</span><span className="brand-path">Path</span></span>}
  </span>;
}
export function TopicIcon({ topic, size = 'normal' }: { topic: string; size?: 'normal' | 'large' }) {
  return <span className={`topic-icon topic-${topic.toLowerCase()} topic-${size}`}>{topic === 'JavaScript' ? 'JS' : topic === 'CSS' ? '#' : <CodeXml size={size === 'large' ? 26 : 19} />}</span>;
}
export function ProgressBar({ value, label, className = '' }: { value: number; label: string; className?: string }) {
  const percent = Math.max(0, Math.min(value, 100));
  const fill = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => surfaceMotion(fill.current, 'progress'), []);
  return <div className={'progress-track ' + className} role="progressbar" aria-label={label}
    aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
    <span ref={fill} style={{ scale: percent / 100 + ' 1' }} />
  </div>;
}
export function ActivityIndicator({ size = 18, state = 'pending' }: {
  size?: number; state?: 'idle' | 'pending' | 'complete' | 'error' | 'stopped';
}) {
  return <svg className="activity-indicator" data-state={state} aria-hidden="true"
    width={size} height={size} viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" fill="none">
    <circle cx="12" cy="12" r="9" opacity=".2" />
    <circle cx="12" cy="12" r="9" pathLength="100" />
    {state === 'complete' && <path d="m7.7 12 2.8 2.8 5.8-6" pathLength="1" />}
    {state === 'error' && <path d="M12 7.8v5.1m0 3v.1" />}
    {state === 'stopped' && <rect x="9" y="9" width="6" height="6" rx=".8" />}
  </svg>;
}

export function RuntimeState({ phase, label }: { phase: string; label: string }) {
  const state = phase === 'idle' ? 'idle' : phase === 'loading' || phase === 'running' ? 'pending'
    : phase === 'ready' || phase === 'success' ? 'complete' : phase === 'stopped' ? 'stopped' : 'error';
  return <span className={'runtime-state state-' + phase} role="status">
    <ActivityIndicator state={state} size={16} /><span key={phase}>{label}</span>
  </span>;
}
export function Loading({ text }: { text?: string }) {
  return <div className="loading-state" role="status" aria-label={text ?? t("Загрузка…")}>
    <ActivityIndicator size={36} />{text && <span>{text}</span>}
  </div>;
}
export function SectionTitle({ eyebrow, title, children }: { eyebrow?: string; title: string; children?: ReactNode }) {
  return <div className="section-heading"><div>{eyebrow && <p className="eyebrow">{eyebrow}</p>}<h2>{title}</h2></div>{children}</div>;
}
export function TextLink({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return <button className="text-link" onClick={onClick}>{children}<ArrowUpRight size={15} /></button>;
}
export function Checkmark({ done }: { done: boolean }) {
  return <span className={`checkmark ${done ? 'done' : ''}`}>{done && <Check size={13} />}</span>;
}

import { t } from "../i18n/locale";
import { ArrowUpRight, Check, CodeXml, LoaderCircle } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { useRef } from 'react';
import { useSurfaceMotion } from '../appearance/motion';
import { displayName } from '../../package.json';

export function Button({ children, variant = 'primary', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost'; children: ReactNode }) {
  return <button className={`button button-${variant} ${className}`} {...props}>{children}</button>;
}
export function Logo({ compact = false }: { compact?: boolean }) {
  return <span className="brand" role="img" aria-label={displayName}><span className="brand-symbol"><svg viewBox="0 0 56 56" width="34" height="34" fill="none" aria-hidden="true" focusable="false"><path d="M24 15h-7a10 10 0 0 0 0 20h7" stroke="currentColor" strokeWidth="5.5" strokeLinecap="round" /><path d="M30 44V15h8a10 10 0 0 1 0 20h-8" stroke="var(--accent)" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" /></svg></span>{!compact && <span className="brand-wordmark" aria-hidden="true"><span>Code</span><span className="brand-path">Path</span></span>}</span>;
}
export function TopicIcon({ topic, size = 'normal' }: { topic: string; size?: 'normal' | 'large' }) {
  return <span className={`topic-icon topic-${topic.toLowerCase()} topic-${size}`}>{topic === 'JavaScript' ? 'JS' : topic === 'CSS' ? '#' : <CodeXml size={size === 'large' ? 26 : 19} />}</span>;
}
export function ProgressBar({ value, label }: { value: number; label: string }) {
  const bar = useRef<HTMLSpanElement>(null);
  useSurfaceMotion(bar, value, 'progress');
  return <div className="progress-track" role="progressbar" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}><span ref={bar} style={{ width: `${value}%` }} /></div>;
}
export function Loading({ text = t("Готовим ваше пространство…") }: { text?: string }) {
  return <div className="loading-state" role="status"><LoaderCircle className="spin" size={24} /><span>{text}</span></div>;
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

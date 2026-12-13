import { useEffect, useRef } from 'react';
import { t } from '../i18n/locale';
import './startup-experience.css';

export function StartupExperience({ phase, minimal = false }: { phase: 'opening' | 'leaving'; minimal?: boolean }) {
  const intro = useRef<HTMLDivElement>(null);
  useEffect(() => { intro.current?.focus({ preventScroll: true }); }, []);
  return <div ref={intro} tabIndex={-1} className="startup-experience" data-phase={phase} data-motion-level={minimal ? 'minimal' : 'full'} role="dialog" aria-modal="true" aria-labelledby="startup-title">
    <div className="startup-glow startup-glow-near" aria-hidden="true" />
    <div className="startup-glow startup-glow-far" aria-hidden="true" />
    <div className="startup-arc" aria-hidden="true" />
    <div className="startup-particles" aria-hidden="true"><i/><i/><i/><i/></div>
    <div className="startup-light-sweep" aria-hidden="true" />
    <div className="startup-core">
      <span className="startup-mark"><svg className="codepath-emblem" viewBox="0 0 80 80" role="img" aria-label="CodePath"><path d="M36 31h-7a9 9 0 0 0 0 18h7" fill="none" stroke="currentColor" strokeWidth="5.5" strokeLinecap="round"/><path d="M42 56V31h8a9 9 0 0 1 0 18h-8" fill="none" stroke="var(--accent-original)" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round"/></svg></span>
      <h1 id="startup-title" className="startup-title">{t('Добро пожаловать в CodePath')}</h1>
    </div>
  </div>;
}

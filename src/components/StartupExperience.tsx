import { useEffect, useRef } from 'react';
import { t } from '../i18n/locale';
import { Logo } from './ui';
import './startup-experience.css';

export function StartupExperience({ phase, minimal = false }: { phase: 'opening' | 'leaving'; minimal?: boolean }) {
  const intro = useRef<HTMLDivElement>(null);
  useEffect(() => { intro.current?.focus({ preventScroll: true }); }, []);
  return <div ref={intro} tabIndex={-1} className="startup-experience" data-phase={phase} data-motion-level={minimal ? 'minimal' : 'full'} role="dialog" aria-modal="true" aria-labelledby="startup-title">
    <div className="startup-glow startup-glow-near" aria-hidden="true" />
    <div className="startup-glow startup-glow-far" aria-hidden="true" />
    <div className="startup-light-sweep" aria-hidden="true" />
    <div className="startup-core">
      <span className="startup-mark"><Logo compact /></span>
      <h1 id="startup-title" className="startup-title">{t('Добро пожаловать в CodePath')}</h1>
    </div>
  </div>;
}

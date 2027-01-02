import { useLayoutEffect, useRef, type CSSProperties } from 'react';
import { t } from '../i18n/locale';
import { startCodeIntro } from '../appearance/startup-code';
import { Logo } from './ui';
import './startup-experience.css';

type Props = { phase: 'opening' | 'leaving'; minimal: boolean; duration: number };

export function StartupExperience({ phase, minimal, duration }: Props) {
  const intro = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    intro.current?.focus({ preventScroll: true });
    if (!minimal && canvas.current) return startCodeIntro(canvas.current, duration);
  }, [minimal, duration]);

  return <div ref={intro} tabIndex={-1} className="startup-experience" data-phase={phase}
    data-motion-level={minimal ? 'minimal' : 'full'} role="dialog" aria-modal="true"
    aria-label={t('Добро пожаловать в CodePath')} style={{ '--intro-duration': duration + 'ms' } as CSSProperties}>
    {!minimal && <canvas ref={canvas} className="startup-code" aria-hidden="true" />}
    <div className="startup-fallback" aria-hidden="true"><Logo /></div>
    {!minimal && <p className="startup-motto">{t('Всё начинается с одной строки.')}</p>}
  </div>;
}

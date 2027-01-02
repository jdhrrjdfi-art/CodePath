import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { codeSamples, drawCodeLine, mono } from '../appearance/startup-code';
import { t } from '../i18n/locale';
import { mountWelcomeMark } from '../appearance/welcome-mark';
import { Button, Logo } from './ui';

// One extra period below the viewport keeps the upward scroll seamless.
// Only resize repaints the text. Motion is composited by CSS.
function WelcomeBackdrop() {
  const layer = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const canvas = layer.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    const paint = () => {
      const { clientWidth: width, clientHeight: height } = canvas;
      if (!width || !height) return;
      const ratio = Math.min(1.5, devicePixelRatio, Math.sqrt(4_000_000 / (width * height)));
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.scale(canvas.width / width, canvas.height / height);
      const period = parseFloat(getComputedStyle(canvas).getPropertyValue('--code-period'));
      const size = period / 60;
      const pitch = size * 25;
      context.font = size + 'px ' + mono;
      context.textBaseline = 'middle';
      for (let col = 0; col * pitch < width; col++) {
        const offset = (col * 139) % period;
        for (let y = -offset; y < height; y += period) {
          let row = 0;
          for (let block = 0; block < 5; block++) {
            const lines = codeSamples[(col * 5 + block * 3) % codeSamples.length];
            if (row + lines.length > 35) break;
            context.globalAlpha = .54 + ((col + block * 2) % 4) * .15;
            for (const [i, code] of lines.entries()) {
              drawCodeLine(context, code, i + 1, y + (row++ + .5) * period / 36, size);
            }
            row += 2;
          }
        }
        context.translate(pitch, 0);
      }
    };
    const observer = new ResizeObserver(paint);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  return <div className="welcome-space" aria-hidden="true">
    <span className="welcome-drift"><canvas ref={layer} /></span>
    <span className="welcome-shade" />
    <span className="welcome-ambient" />
  </div>;
}

const script = codeSamples.flat().map(line => line.trim()).filter(Boolean).join(' ');
const rows = Array.from({ length: 24 }, (_, i) => script.slice(i * 39, i * 39 + 122));

// The same paths as the two strokes of the CP mark, enlarged to hold a live code texture.
export function CodeMonogram() {
  const id = useId();
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => mountWelcomeMark(ref.current!), []);
  return <div className="welcome-monogram" aria-hidden="true">
    <canvas ref={ref} data-palette-frame />
    <svg viewBox="0 0 480 350" focusable="false">
      <defs>
        <linearGradient id={id + '-ink'} gradientUnits="userSpaceOnUse" x1="0" x2="480">
          <stop offset=".48" stopColor="var(--text)"/>
          <stop offset=".49" stopColor="var(--accent)"/>
        </linearGradient>
        <path id={id + '-letters'} d="M205 50H135a90 90 0 0 0 0 180H205 M265 300V50h80a90 90 0 0 1 0 180h-80"
          strokeWidth="55" strokeLinecap="round" strokeLinejoin="round" fill="none"/>
        <mask id={id + '-mask'}><use href={'#' + id + '-letters'} stroke="white"/></mask>
        <g id={id + '-code'}>{rows.map((row, i) =>
          <text key={i} x={-(i % 3) * 32} y={(i+1)*12} opacity={.67 + (i * 3 % 5)*.08}>{row}</text>
        )}</g>
      </defs>
      <use href={'#' + id + '-letters'} stroke={'url(#' + id + '-ink)'} opacity=".08"/>
      <g mask={'url(#' + id + '-mask)'} fill={'url(#' + id + '-ink)'}>
        <rect width="480" height="350" opacity=".26"/>
        <g>
          <use href={'#' + id + '-code'}/>
          <use href={'#' + id + '-code'} y="288"/>
        </g>
      </g>
    </svg>
  </div>;
}

export function WelcomeScene({ controls, onBegin, children }: { controls: ReactNode; onBegin: () => void; children?: ReactNode }) {
  const title = t('С чего начнём?').split(' ');
  const split = Math.ceil(title.length / 2);
  return <div className={'setup-screen onboarding-scene ' + (children ? 'onboarding-steps' : 'onboarding-welcome')}>
    <WelcomeBackdrop />
    <header className="setup-header">
      <Logo accentPath />
      {controls}
    </header>
    {children || <main className="onboarding-welcome-main">
      <div className="welcome-copy">
        <h1>{title.slice(0, split).join(' ')} <span>{title.slice(split).join(' ')}</span></h1>
        <p className="onboarding-welcome-phrase">{t('Выбери, что хочешь изучить. CodePath подберёт для тебя уроки и задания.')}</p>
        <Button type="button" onClick={onBegin}>{t('Начать настройку')}<ArrowRight size={20}/></Button>
      </div>
      <CodeMonogram />
    </main>}
  </div>;
}

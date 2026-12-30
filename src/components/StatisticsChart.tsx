import { useLayoutEffect, useRef } from 'react';
import { motionEnabled, surfaceMotion } from '../appearance/motion';
import { motionTiming } from '../appearance/motion-presets';
import { t } from '../i18n/locale';

export function ActivityBar({ index, ratio }: { index: number; ratio: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const initialIndex = useRef(index);
  // The entry is a one-off transform. Subsequent values transition the
  // independent scale property, including a change during the entrance.
  useLayoutEffect(() => surfaceMotion(ref.current, 'chart-bar', Math.min(initialIndex.current * 24, 144)), []);
  return <span className="bar-track"><span ref={ref} className="statistics-bar"
    style={{ scale: '1 ' + Math.min(1, Math.max(.05, ratio || 0)) }} /></span>;
}

type Bucket = { label: string; passed: number; attempts: number };
type Point = { x: number; y: number };
const coords = (points: Point[]) => points.map(({ x, y }) => x + ',' + y).join(' ');

function at(points: Point[], x: number) {
  const right = points.findIndex(point => point.x >= x);
  if (right <= 0) return points[right === 0 ? 0 : points.length - 1].y;
  const a = points[right - 1], b = points[right];
  return a.y + (b.y - a.y) * (x - a.x) / (b.x - a.x);
}

// Keep every bend of both lines while the number of date buckets changes.
// These small SVG updates run only for a data change, never during reading.
export function AnswerCurve({ buckets }: { buckets: Bucket[] }) {
  const plot = useRef<SVGGElement>(null);
  const current = useRef<Point[]>([]);
  const points = buckets.map(({ passed, attempts }, i) => ({
    x: 8 + i * 84 / (buckets.length - 1), y: 90 - passed / attempts * 80,
  }));
  const target = coords(points);
  useLayoutEffect(() => {
    const group = plot.current, start = current.current;
    if (!group || !start.length || !motionEnabled() || coords(start) === target) {
      group?.querySelectorAll('path[transform]').forEach(dot => dot.removeAttribute('transform'));
      current.current = points;
      return;
    }
    const fill = group.querySelector('polygon')!, line = group.querySelector('polyline')!;
    const dots = group.querySelectorAll('path');
    const knots = Array.from(new Set([...start, ...points].map(p => p.x))).sort((a, b) => a - b);
    const from = knots.map(x => at(start, x)), to = knots.map(x => at(points, x));
    const indices = points.map(p => knots.indexOf(p.x));
    const root = document.documentElement.dataset;
    const timing = motionTiming(root.motionLevel, root.motionStyle, root.motionSpeed);
    const duration = timing.duration * (timing.preset === 'airy' ? 1.8 : 1.5);
    const began = performance.now();
    let frame = 0;
    function draw(time: number) {
      const progress = motionEnabled() ? Math.min(1, Math.max(0, time - began) / duration) : 1;
      // Data never overshoots the measured range, even with spring selected.
      const blend = 1 - Math.pow(1 - progress, timing.preset === 'spring' ? 4 : 3);
      const curve = knots.map((x, i) => ({ x, y: from[i] + (to[i] - from[i]) * blend }));
      current.current = progress === 1 ? points : curve;
      const vertices = progress === 1 ? target : coords(curve);
      line.setAttribute('points', vertices);
      fill.setAttribute('points', '8,90 ' + vertices + ' 92,90');
      dots.forEach((dot, i) => {
        if (progress === 1) dot.removeAttribute('transform');
        else dot.setAttribute('transform', 'translate(0 ' + (curve[indices[i]].y - points[i].y) + ')');
      });
      if (progress < 1) frame = requestAnimationFrame(draw);
    }
    draw(began);
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return <div className="statistics-line">
    <div className="statistics-line-axis" aria-hidden="true"><span>100%</span><span>50%</span><span>0%</span></div>
    <div className="statistics-line-plot">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img"
        aria-label={t('Доля верных ответов по датам:') + ' ' + buckets[0].label + ' · ' + buckets.at(-1)!.label}>
        {[10, 50, 90].map(y => <line key={y} x1="8" x2="92" y1={y} y2={y} stroke="var(--border)" strokeDasharray="1 2" />)}
        <g ref={plot}>
          <polygon points={'8,90 ' + target + ' 92,90'} fill="var(--accent-soft)" />
          <polyline strokeLinejoin="round" points={target} fill="none" stroke="var(--accent)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
          {buckets.map((item, i) => <path key={i} d={`M${points[i].x} ${points[i].y}h.001`}
            stroke="var(--accent)" strokeLinecap="round" strokeWidth="8" vectorEffect="non-scaling-stroke">
            <title>{item.label}: {Math.round(item.passed / item.attempts * 100)}% {t('верно')} ({item.passed} {t('из')} {item.attempts})</title>
          </path>)}
        </g>
      </svg>
      <div className="statistics-line-dates" aria-hidden="true"><span>{buckets[0].label}</span><span>{buckets.at(-1)!.label}</span></div>
    </div>
  </div>;
}

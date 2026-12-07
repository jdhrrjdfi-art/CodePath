import { useLayoutEffect, useRef, type CSSProperties, type PointerEvent } from 'react';
import type { LucideIcon } from 'lucide-react';
import type { Page } from '../domain/types';
import { t } from '../i18n/locale';
import { pageHref } from '../learning/navigation';
import { playSound } from '../audio/interface-sounds';

interface Tab { id: Page; label: string; mobileLabel: string; icon: LucideIcon }
interface Press { id: number; startX: number; startY: number; centers: number[]; dragging: boolean; offset: number; grab: number; lastX: number; lastTime: number; velocity: number }

export function MobileNavigation({ tabs, page }: { tabs: readonly Tab[]; page: Page }) {
  const indicator = useRef<HTMLDivElement>(null);
  const animation = useRef<Animation | null>(null);
  const press = useRef<Press | null>(null);
  const suppressClick = useRef(false);
  const activeIndex = tabs.findIndex(tab => tab.id === page);

  const previousIndex = useRef(activeIndex);
  const motionEnabled = () => document.documentElement.dataset.motion === "on" && !matchMedia("(prefers-reduced-motion: reduce)").matches;

  function travel(from: number | null, fromIndex: number, toIndex: number, velocity = 0) {
    const lens = indicator.current;
    if (!lens) return;
    const width = parseFloat(getComputedStyle(lens).width);
    const step = width + 3;
    const last = (tabs.length - 1) * step;
    const running = animation.current;
    if (from === null && running?.playState === 'running') {
      const transform = getComputedStyle(lens).transform;
      if (transform !== 'none') from = new DOMMatrixReadOnly(transform).m41;
    }
    running?.cancel();
    animation.current = null;
    if (toIndex < 0 || (from === null && fromIndex < 0) || !Number.isFinite(step) || step <= 3 || !motionEnabled()) return;
    const start = from ?? fromIndex * step;
    const target = toIndex * step;
    const distance = target - start;
    const overshoot = Math.max(0, Math.min((tabs.length - 1) * step, target + distance * .06));
    const frame = (x: number, sx: number, sy: number, offset: number, easing: string): Keyframe => {
      const stretch = Math.max(0, width * (sx - 1) / 2);
      const inset = Math.max(stretch, Math.min(last - stretch, x));
      return { transform: 'translate3d(' + inset + 'px, 0, 0) scale(' + sx + ', ' + sy + ')', offset, easing };
    };
    const stretch = Math.min(.19, Math.abs(velocity) * .12);
    animation.current = lens.animate([
      frame(start, 1 + stretch, 1 - stretch * .58, 0, 'cubic-bezier(.22,.6,.34,1)'),
      frame(start + distance * .66, 1.06, .96, .40, 'cubic-bezier(.2,.55,.4,1)'),
      frame(overshoot, .985, 1.012, .78, 'ease-out'),
      frame(target, 1, 1, 1, 'linear'),
    ], { id: 'codepath-dock-travel', duration: velocity ? 260 : 290 });
  }

  useLayoutEffect(() => {
    if (previousIndex.current === activeIndex) return;
    travel(null, previousIndex.current, activeIndex);
    previousIndex.current = activeIndex;
  }, [activeIndex, tabs.length]);

  useLayoutEffect(() => () => animation.current?.cancel(), []);

  function start(event: PointerEvent<HTMLElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    suppressClick.current = false;
    const centers = Array.from(event.currentTarget.querySelectorAll('a'), link => {
      const bounds = link.getBoundingClientRect();
      return bounds.left + bounds.width / 2;
    });
    const activeCenter = centers[activeIndex];
    const grab = activeCenter !== undefined && Math.abs(event.clientX - activeCenter) < (indicator.current?.offsetWidth ?? 0) / 2
      ? event.clientX - activeCenter : 0;
    press.current = { id: event.pointerId, startX: event.clientX, startY: event.clientY, centers,
      dragging: false, offset: 0, grab, lastX: event.clientX, lastTime: event.timeStamp, velocity: 0 };
    event.currentTarget.dataset.press = 'true';
  }

  function move(event: PointerEvent<HTMLElement>) {
    const current = press.current;
    if (!current || current.id !== event.pointerId) return;
    const distance = Math.abs(event.clientX - current.startX);
    if (!current.dragging) {
      if (Math.abs(event.clientY - current.startY) > 12 && distance < 8) {
        finish(event, false);
        return;
      }
      if (distance < 6) return;
      current.dragging = true;
      animation.current?.cancel();
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    const [first] = current.centers;
    const last = current.centers[current.centers.length - 1];
    const finger = event.clientX - current.grab;
    const dock = event.currentTarget;
    const now = event.timeStamp;
    current.velocity = current.velocity * .25 + .75 * (event.clientX - current.lastX) / Math.max(8, now - current.lastTime);
    current.lastX = event.clientX;
    current.lastTime = now;
    const moving = motionEnabled();
    const pull = moving ? Math.max(-1, Math.min(1, current.velocity)) : 0;
    const inset = moving ? (indicator.current?.offsetWidth ?? 0) * (.04 + Math.abs(pull) * .17) / 2 : 0;
    const raw = finger - first, upper = Math.max(inset, last - first - inset);
    const bounded = Math.max(inset, Math.min(upper, raw));
    const excess = raw - bounded;
    current.offset = bounded + Math.sign(excess) * Math.min(18, Math.abs(excess) * .22);
    dock.style.setProperty('--dock-drag-x', current.offset + 'px');
    if (moving) {
      dock.style.setProperty('--dock-pull', String(Math.abs(pull)));
      dock.style.setProperty('--dock-reflection', (pull * 12) + '%');
    }
    dock.dataset.dragging = 'true';
  }

  function finish(event: PointerEvent<HTMLElement>, navigate: boolean) {
    const current = press.current;
    if (!current || current.id !== event.pointerId) return;
    press.current = null;
    const dock = event.currentTarget;
    delete dock.dataset.press;
    delete dock.dataset.dragging;
    for (const property of ['--dock-drag-x', '--dock-pull', '--dock-reflection']) dock.style.removeProperty(property);
    if (!current.dragging) return;
    suppressClick.current = true;
    const index = navigate ? current.centers.reduce((nearest, center, candidate) =>
      Math.abs(center - event.clientX + current.grab) < Math.abs(current.centers[nearest] - event.clientX + current.grab) ? candidate : nearest, 0) : activeIndex;
    // Update the landing target before the hash event redraws the route.
    dock.dataset.activeIndex = String(index);
    previousIndex.current = index;
    travel(current.offset, activeIndex, index, event.timeStamp - current.lastTime < 90 ? current.velocity : 0);
    if (!navigate || index === activeIndex) return;
    playSound('tab');
    window.location.hash = pageHref(tabs[index].id);
  }

  return <nav className="mobile-nav" data-active-index={activeIndex} aria-label={t('Мобильная навигация')}
      onPointerDown={start} onPointerMove={move} onPointerUp={event => finish(event, true)}
      onPointerCancel={event => finish(event, false)}
      onLostPointerCapture={event => { if (event.target === event.currentTarget) finish(event, false); }}
      onPointerLeave={event => { if (!press.current?.dragging) finish(event, false); }}
      onContextMenu={event => { if (press.current) event.preventDefault(); }}
      onDragStart={event => event.preventDefault()}
      onClickCapture={event => {
        if (!suppressClick.current || event.detail === 0) return;
        suppressClick.current = false;
        event.preventDefault();
        event.stopPropagation();
      }}>
      <div ref={indicator} className="mobile-nav-indicator" aria-hidden="true"/>
      {tabs.map(({ id, label, mobileLabel, icon: Icon }) => <a key={id} href={pageHref(id)} aria-label={mobileLabel === label ? label : mobileLabel + " - " + label} title={label} aria-current={page === id ? 'page' : undefined}>
        <Icon size={20} />
        <span aria-hidden="true">{Array.from(mobileLabel).map((letter, index) => <i key={index} style={{ '--nav-letter-index': index } as CSSProperties}>{letter === ' ' ? '\u00a0' : letter}</i>)}</span>
      </a>)}
    </nav>;
}

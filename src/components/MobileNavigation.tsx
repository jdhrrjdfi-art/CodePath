import { useLayoutEffect, useRef, type PointerEvent } from 'react';
import { motionTiming } from '../appearance/motion-presets';
import type { ComponentType } from 'react';
import type { Page } from '../domain/types';
import { t } from '../i18n/locale';
import { pageHref } from '../learning/navigation';
import { playSound } from '../audio/interface-sounds';

interface Tab { id: Page; label: string; mobileLabel: string; icon: ComponentType<{size:number}> }
interface Press { id: number; startX: number; startY: number; centers: number[]; dragging: boolean; offset: number; grab: number; lastX: number; lastTime: number; velocity: number; relaxFrame: number }

export function MobileNavigation({ tabs, page }: { tabs: readonly Tab[]; page: Page }) {
  const indicator = useRef<HTMLDivElement>(null);
  const animation = useRef<Animation | null>(null);
  const press = useRef<Press | null>(null);
  const hold = useRef(0);
  const suppressClick = useRef(false);
  const activeIndex = tabs.findIndex(tab => tab.id === page);

  const previousIndex = useRef(activeIndex);
  const motionEnabled = () => document.documentElement.dataset.motion === "on" && !matchMedia("(prefers-reduced-motion: reduce)").matches;

  function travel(from: number | null, fromIndex: number, toIndex: number, velocity = 0, released?: DOMMatrixReadOnly) {
    const lens = indicator.current;
    if (!lens) return;
    const width = parseFloat(getComputedStyle(lens).width);
    const step = width + 3;
    const last = (tabs.length - 1) * step;
    const running = animation.current;
    let startScaleX = released?.a ?? 1, startScaleY = released?.d ?? 1;
    if (from === null && running?.playState === 'running') {
      const transform = getComputedStyle(lens).transform;
      if (transform !== 'none') {
        const matrix = new DOMMatrixReadOnly(transform);
        from = matrix.m41;
        startScaleX = matrix.a;
        startScaleY = matrix.d;
      }
    }
    running?.cancel();
    animation.current = null;
    if (toIndex < 0 || (from === null && fromIndex < 0) || !Number.isFinite(step) || step <= 3 || !motionEnabled()) return;
    const start = from ?? fromIndex * step;
    const target = toIndex * step;
    const distance = target - start;
    const settings = document.documentElement.dataset;
    const timing = motionTiming(settings.motionLevel, settings.motionStyle, settings.motionSpeed);
    if (Math.abs(distance)<.5 && Math.abs(velocity)<.02 && Math.abs(startScaleX-1)<.01) return;
    const impulse = timing.minimal ? 0 : Math.min(timing.preset === 'spring' ? .14 : .065, Math.abs(velocity) * .09);
    const overshoot = Math.max(0, Math.min((tabs.length - 1) * step, target + Math.sign(distance) * width * impulse));
    const frame = (x: number, sx: number, sy: number, offset: number, easing: string): Keyframe => {
      const stretch = Math.max(0, width * (sx - 1) / 2);
      const inset = Math.max(stretch, Math.min(last - stretch, x));
      return { transform: 'translate3d(' + inset + 'px, 0, 0) scale(' + sx + ', ' + sy + ')', offset, easing };
    };
    const stretch = timing.minimal ? 0 : Math.min(.16, Math.abs(velocity) * .12 + Math.abs(distance) / step * .035);
    const smooth = timing.preset === 'smooth', airy = timing.preset === 'airy';
    const spring = !timing.minimal && !smooth && !airy;
    const rebound = Math.sign(distance) * Math.min(7,Math.abs(distance)*.08);
    const peak = spring ? target+rebound : overshoot;
    animation.current = lens.animate([
      frame(start, startScaleX, startScaleY, 0, 'cubic-bezier(.2,.45,.45,.84)'),
      frame(start + distance * (airy ? .66 : .78), 1 + stretch * (smooth ? .65 : 1.1), airy ? 1.06 : 1 - stretch * .58, .36, 'cubic-bezier(.25,.55,.55,1)'),
      frame(peak, spring ? .95 : 1 - impulse * .08, spring ? 1.045 : 1 + impulse * .06, spring ? .68 : .78, 'ease-out'),
      ...(spring ? [frame(target - rebound * .35,1.02,.99,.86,'ease-out')] : []),
      frame(target, 1, 1, 1, 'linear'),
    ], { id: 'codepath-dock-travel', duration: timing.minimal ? 90 : Math.min(230, Math.round(timing.duration * (spring ? .84 : airy ? .78 : .66))) });
  }

  useLayoutEffect(() => {
    if (previousIndex.current === activeIndex) return;
    travel(null, previousIndex.current, activeIndex);
    previousIndex.current = activeIndex;
  }, [activeIndex, tabs.length]);

  useLayoutEffect(() => () => {
    animation.current?.cancel();
    window.clearTimeout(hold.current);
    if (press.current?.relaxFrame) cancelAnimationFrame(press.current.relaxFrame);
    press.current = null;
  }, []);

  function start(event: PointerEvent<HTMLElement>) {
    if (press.current || !event.isPrimary || event.button !== 0) return;
    suppressClick.current = false;
    const centers = Array.from(event.currentTarget.querySelectorAll('a'), link => {
      const bounds = link.getBoundingClientRect();
      return bounds.left + bounds.width / 2;
    });
    const rect = indicator.current?.getBoundingClientRect();
    const activeCenter = rect && animation.current?.playState === 'running' ? rect.left + rect.width / 2 : centers[activeIndex];
    const grab = activeCenter !== undefined && Math.abs(event.clientX - activeCenter) < (indicator.current?.offsetWidth ?? 0) / 2
      ? event.clientX - activeCenter : 0;
    press.current = { id: event.pointerId, startX: event.clientX, startY: event.clientY, centers,
      dragging: false, offset: 0, grab, lastX: event.clientX, lastTime: event.timeStamp, velocity: 0, relaxFrame: 0 };
    const dock = event.currentTarget;
    dock.dataset.press = 'true';
    // Capture on the link so a short tap still follows its native href.
    const link = (event.target as Element).closest('a');
    if (event.pointerType === 'touch' && event.isTrusted) (link ?? dock).setPointerCapture(event.pointerId);
    window.clearTimeout(hold.current);
    hold.current = window.setTimeout(() => {
      if (press.current && !press.current.dragging) lift(dock, centers, press.current.startX);
    }, 90);
  }

  function lift(dock:HTMLElement, centers:number[], x:number) {
    if (!motionEnabled() || document.documentElement.dataset.motionLevel === 'minimal') return;
    const nearest = centers.reduce((best,center,index) =>
      Math.abs(center-x) < Math.abs(centers[best]-x) ? index : best,0);
    if (dock.dataset.lifted === String(nearest)) return;
    animation.current?.cancel();
    dock.dataset.lifted = String(nearest);
    dock.style.setProperty('--dock-preview', (centers[nearest]-centers[0])+'px');
    dock.querySelector('[data-preview]')?.removeAttribute('data-preview');
    dock.querySelectorAll('a')[nearest]?.setAttribute('data-preview','');
  }

  function move(event: PointerEvent<HTMLElement>) {
    const current = press.current;
    if (!current || current.id !== event.pointerId) return;
    const distance = Math.abs(event.clientX - current.startX);
    if (!current.dragging) {
      if (Math.abs(event.clientY - current.startY) > 28 && distance < 8) {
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
    const elapsed = Math.max(4, now - current.lastTime);
    const weight = 1 - Math.exp(-elapsed / 30);
    current.velocity += weight * ((event.clientX - current.lastX) / elapsed - current.velocity);
    current.lastX = event.clientX;
    current.lastTime = now;
    const moving = motionEnabled();
    const pull = moving ? Math.max(-1, Math.min(1, current.velocity)) : 0;
    if (current.relaxFrame) cancelAnimationFrame(current.relaxFrame);
    const raw = finger - first, lower = 0, upper = Math.max(0, last - first);
    // Compress the last part of the pull symmetrically at both stops.
    const zone = Math.min(upper / 2, 32);
    const easeEdge = (d:number) => zone > 0 && d < zone ? zone * Math.exp(d / zone - 1) : d;
    const bounded = !moving ? Math.max(lower, Math.min(upper, raw))
      : raw < upper / 2 ? easeEdge(raw) : upper - easeEdge(upper - raw);
    current.offset = bounded;
    dock.style.setProperty('--dock-drag-x', current.offset + 'px');
    if (moving) {
      dock.style.setProperty('--dock-pull', String(Math.abs(pull)));
      dock.style.setProperty('--dock-reflection', (pull * 12) + '%');
      const decay = () => {
        if (press.current !== current || !current.dragging) return;
        const strength = Math.abs(current.velocity) * Math.exp(-Math.max(0, performance.now() - current.lastTime) / 75);
        dock.style.setProperty('--dock-pull', String(Math.min(1, strength)));
        dock.style.setProperty('--dock-reflection', (Math.sign(current.velocity) * Math.min(1, strength) * 12) + '%');
        if (strength > .01) current.relaxFrame = requestAnimationFrame(decay);
        else { current.relaxFrame = 0; dock.style.setProperty('--dock-pull', '0'); }
      };
      current.relaxFrame = requestAnimationFrame(decay);
    }
    lift(dock,current.centers,finger);
    dock.dataset.dragging = 'true';
  }

  function finish(event: PointerEvent<HTMLElement>, navigate: boolean) {
    const current = press.current;
    if (!current || current.id !== event.pointerId) return;
    press.current = null;
    if (current.relaxFrame) cancelAnimationFrame(current.relaxFrame);
    const dock = event.currentTarget;
    if (current.dragging && navigate) current.offset = Math.max(0, Math.min(current.centers.at(-1)! - current.centers[0], event.clientX - current.grab - current.centers[0]));
    window.clearTimeout(hold.current);
    const held = dock.dataset.lifted;
    const released = held !== undefined && indicator.current
      ? new DOMMatrixReadOnly(getComputedStyle(indicator.current).transform) : undefined;
    delete dock.dataset.lifted;
    dock.querySelector('[data-preview]')?.removeAttribute('data-preview');
    dock.style.removeProperty('--dock-preview');
    delete dock.dataset.press;
    delete dock.dataset.dragging;
    for (const property of ['--dock-drag-x', '--dock-pull', '--dock-reflection']) dock.style.removeProperty(property);
    if (!current.dragging) {
      if (released && held !== undefined) {
        const index = navigate ? Number(held) : activeIndex;
        previousIndex.current = index;
        travel(released.m41, activeIndex, index, 0, released);
      }
      return;
    }
    suppressClick.current = true;
    const index = navigate ? current.centers.reduce((nearest, center, candidate) =>
      Math.abs(center - event.clientX + current.grab) < Math.abs(current.centers[nearest] - event.clientX + current.grab) ? candidate : nearest, 0) : activeIndex;
    // Update the landing target before the hash event redraws the route.
    dock.dataset.activeIndex = String(index);
    previousIndex.current = index;
    travel(released?.m41 ?? current.offset, activeIndex, index, event.timeStamp - current.lastTime < 90 ? current.velocity : 0, released);
    if (!navigate || index === activeIndex) return;
    playSound('tab');
    window.location.hash = pageHref(tabs[index].id);
  }

  return <nav className="mobile-nav" data-active-index={activeIndex} aria-label={t('Мобильная навигация')}
      onPointerDown={start} onPointerMove={move} onPointerUp={event => finish(event, true)}
      onPointerCancel={event => finish(event, false)}
      onLostPointerCapture={event => {
        // A drag transfers capture from the pressed link to the dock.
        if (!event.currentTarget.hasPointerCapture(event.pointerId)) finish(event, false);
      }}
      onPointerLeave={event => { if (event.pointerType === 'mouse' && !press.current?.dragging) finish(event, false); }}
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
        <span aria-hidden="true">{mobileLabel}</span>
      </a>)}
    </nav>;
}

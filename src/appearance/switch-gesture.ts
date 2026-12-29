import { springStep } from './motion';
import { motionSpeedMultiplier } from './motion-presets';

const travel = 18;
const holdMs = 180;

// The Pages channel switch and React switches share the same pointer behavior.
// A tap is a native click with a translation only. Lift the lens on hold or drag.
export function installSwitchGestures() {
  let dispose: (() => void) | undefined;
  let skip: HTMLButtonElement | undefined;

  function down(event: PointerEvent) {
    if (!event.isPrimary || event.button !== 0 || !(event.target instanceof Element)) return;
    skip = undefined;
    const button = event.target.closest<HTMLButtonElement>('button.liquid-switch:not(:disabled)');
    const thumb = button?.querySelector('span');
    if (!button || !thumb) return;
    dispose?.();
    const id = event.pointerId;
    const checked = button.ariaChecked === 'true';
    const config = document.documentElement.dataset;
    const elastic = () => config.motion === 'on' && config.motionLevel !== 'minimal' &&
      config.liquidPress !== 'off' && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    let dragged = false, position = checked ? travel : 0;
    let start = position, x = event.clientX, time = event.timeStamp;
    const lift = () => {
      if (button.disabled || !button.isConnected || button.hasAttribute('data-held')) return;
      const matrix = getComputedStyle(thumb).transform;
      if (matrix !== 'none') position = start = new DOMMatrixReadOnly(matrix).m41;
      thumb.getAnimations().filter(a => a.id === 'codepath-switch').forEach(a => a.cancel());
      button.dataset.held = '';
      thumb.style.transform = 'translateX(' + position + 'px)';
    };
    const timer = window.setTimeout(lift, holdMs);
    const events = new AbortController();
    const options = {signal:events.signal};
    const cleanup = () => {
      clearTimeout(timer);
      events.abort();
      delete button.dataset.held;
      thumb.style.removeProperty('transform');
      dispose = undefined;
    };
    dispose = cleanup;
    const finish = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      const cancelled = e.type !== 'pointerup' || button.disabled;
      const lifted = button.hasAttribute('data-held');
      cleanup();
      if (!lifted) return;
      const next = cancelled ? checked : dragged ? position >= travel/2 : !checked;
      if (elastic()) {
        const spring = config.motionStyle === 'spring', airy = config.motionStyle === 'airy';
        const end = next ? travel : 0;
        const frames = Array.from({length:21}, (_,i) => {
          const t = i/20;
          const dx = i === 20 ? 0 : springStep(position-end,0,t,spring ? 11 : 8,spring ? .56 : airy ? .78 : .94).offset;
          const stretch = 1 + Math.sin(Math.PI*t) * (spring ? .16 : airy ? .1 : .05);
          return {transform:'translateX('+(end+dx)+'px) scale('+stretch+','+(1/stretch)+')'};
        });
        thumb.animate(frames,{duration:(spring ? 280 : airy ? 255 : 210)*motionSpeedMultiplier(config.motionSpeed),id:'codepath-switch'});
      }
      if (dragged && !cancelled) {
        skip = button;
        if (next !== checked) button.click();
      }
    };
    button.setPointerCapture(id);
    button.addEventListener('pointermove', e => {
      if (e.pointerId !== id) return;
      const dx = e.clientX-event.clientX;
      if (!dragged && Math.abs(dx) < 4) return;
      dragged = true;
      lift();
      position = Math.min(travel, Math.max(0, start+dx));
      const stretch = elastic() ? 1+Math.min(.18,Math.abs(e.clientX-x)/Math.max(8,e.timeStamp-time)*.22) : 1;
      x = e.clientX;
      time = e.timeStamp;
      thumb.style.transform = 'translateX('+position+'px) scale('+stretch+','+(1/stretch)+')';
    },options);
    button.addEventListener('pointerup',finish,options);
    button.addEventListener('lostpointercapture',finish,options);
    button.addEventListener('pointercancel',finish,options);
    window.addEventListener('blur',cleanup,options);
  }
  function click(e: MouseEvent) {
    if (skip && e.detail && e.target instanceof Node && skip.contains(e.target)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      skip = undefined;
    }
  }
  document.addEventListener('pointerdown',down,true);
  document.addEventListener('click',click,true);
  return () => {
    dispose?.();
    document.removeEventListener('pointerdown',down,true);
    document.removeEventListener('click',click,true);
  };
}

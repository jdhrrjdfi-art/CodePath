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
      const rendered = parseFloat(getComputedStyle(thumb).translate);
      if (Number.isFinite(rendered)) position = start = rendered;
      button.dataset.held = '';
      thumb.style.translate = position + 'px';
    };
    const timer = window.setTimeout(lift, holdMs);
    const events = new AbortController();
    const options = {signal:events.signal};
    const cleanup = () => {
      clearTimeout(timer);
      events.abort();
      delete button.dataset.held;
      thumb.style.removeProperty('translate');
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
      // One transition owns the slide, including a reversal in mid-flight.
      // Android may suppress the native click after a long touch.
      if (!cancelled) {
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
      const elasticity = config.motionStyle === 'spring' ? .15 : config.motionStyle === 'airy' ? .09 : .045;
      const stretch = elastic() ? 1+elasticity*Math.min(1,Math.abs(e.clientX-x)/Math.max(8,e.timeStamp-time)*2) : 1;
      x = e.clientX;
      time = e.timeStamp;
      thumb.style.translate = position+'px';
      thumb.style.transform = 'scale('+stretch+','+(1/stretch)+')';
    },options);
    button.addEventListener('contextmenu',e=>e.preventDefault(),options);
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

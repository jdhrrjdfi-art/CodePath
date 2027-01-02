import { useLayoutEffect, useState, type RefObject } from 'react';
import { motionEnabled } from './motion';

// React keeps the same surface mounted through a reversal. Read the live pose
// before changing animation names so an interrupted entry never flashes open.
function setDirection(element: HTMLElement, closing: boolean) {
  const style = getComputedStyle(element);
  const opacity = style.opacity, translate = style.translate;
  const shade = element instanceof HTMLDialogElement ? getComputedStyle(element, '::backdrop').opacity : '';
  element.style.setProperty('--overlay-from-opacity', opacity);
  element.style.setProperty('--overlay-from-translate', translate);
  element.style.setProperty('--overlay-from-shade', shade);
  if (closing) element.dataset.closing = 'true';
  else delete element.dataset.closing;
}

export function exitSurface(element: HTMLElement, finish: () => void) {
  if (!motionEnabled() || !element.getAnimations) { finish(); return; }
  setDirection(element, true);
  const exit = element.getAnimations().find(a => (a as CSSAnimation).animationName === 'codepath-surface-exit');
  if (!exit) { finish(); return; }
  let active = true;
  const dispose = () => {
    active = false;
    document.removeEventListener('visibilitychange', hidden);
  };
  const complete = () => {
    if (!active) return;
    dispose();
    finish();
  };
  const hidden = () => { if (document.hidden) complete(); };
  document.addEventListener('visibilitychange', hidden);
  // Changing the motion preference cancels CSS animations and settles immediately.
  void exit.finished.then(complete, complete);
  return dispose;
}

export function useExitPresence(open: boolean, surface: RefObject<HTMLElement | null>) {
  const [retained, setRetained] = useState(open);
  useLayoutEffect(() => {
    const element = surface.current;
    if (open) {
      if (element?.hasAttribute('data-closing')) setDirection(element, false);
      setRetained(true);
    } else if (retained) {
      if (!element) { setRetained(false); return; }
      return exitSurface(element, () => setRetained(false));
    }
  }, [open, retained, surface]);
  return open || retained;
}

import { useLayoutEffect, useState } from 'react';

export const exitDuration = 180;

export function useExitPresence(open: boolean) {
  const [retained, setRetained] = useState(open);
  useLayoutEffect(() => {
    if (open) {
      setRetained(true);
    } else if (retained) {
      if (document.documentElement.dataset.motion !== 'on' || matchMedia('(prefers-reduced-motion: reduce)').matches) {
        setRetained(false);
        return;
      }
      const timeout = window.setTimeout(() => setRetained(false), exitDuration);
      return () => window.clearTimeout(timeout);
    }
  }, [open, retained]);
  return open || retained;
}

export function usesNativeCodeInput() {
  return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
    || /MacIntel|Macintosh/i.test(navigator.platform+' '+navigator.userAgent) && navigator.maxTouchPoints>1;
}

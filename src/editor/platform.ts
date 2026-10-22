export function usesNativeCodeInput() {
  return /Android/i.test(navigator.userAgent);
}

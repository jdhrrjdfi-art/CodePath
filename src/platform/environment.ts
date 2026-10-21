export function isAndroidPreview() {
  return typeof document !== 'undefined' && document.documentElement.dataset.platform === 'android-preview';
}

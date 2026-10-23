export function isAndroidPreview() {
  return typeof document !== 'undefined' && document.documentElement.dataset.platform === 'android-preview';
}

export function isLocalAccountDemo() {
  return import.meta.env.DEV && typeof window !== 'undefined' && !isAndroidPreview()
    && ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
}

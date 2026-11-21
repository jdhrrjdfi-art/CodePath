export function isAndroidPreview() {
  return typeof document !== 'undefined' && document.documentElement.dataset.platform === 'android-preview';
}
export function isAndroidSharedServer(){return typeof navigator!=='undefined'&&navigator.userAgent.includes('CodePathAndroidRemote/1');}

export function initializePlatformEnvironment() {
  if (typeof document === 'undefined' || typeof navigator === 'undefined') return;
  const androidApp = navigator.userAgent.includes('CodePathAndroidApp/1');
  if (!androidApp && !isAndroidSharedServer()) return;
  document.documentElement.dataset.platform = 'android-preview';
}

export function isLocalAccountDemo() {
  return import.meta.env.DEV && typeof window !== 'undefined' && !isAndroidPreview()
    && ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
}

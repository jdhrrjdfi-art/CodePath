import { androidTutor, androidTutorRequest } from '../accounts/android-request';
import { isAndroidPreview, isAndroidSharedServer, isLocalAccountDemo } from '../platform/environment';
import { loadProfile } from '../storage/database';

export const previewServer = import.meta.env.MODE !== 'e2e' && isLocalAccountDemo();

// Keep local-model conversations and lessons on the device until the user
// explicitly selects the service or a personal API in the installed app.
export function usesDeviceTutor(mode?: string) {
  return isAndroidPreview() && !isAndroidSharedServer() && (!androidTutor() || mode !== 'api');
}

// Route only an explicitly selected CodePath pool to Pages in local development.
export async function fetchTutor(path: string, init: RequestInit) {
  const bridge = androidTutor();
  if (bridge) {
    if (init.method === 'POST') {
      const profile = await loadProfile();
      if (!profile?.aiConsent?.enabled || profile.aiSetup?.mode !== 'api') {
        throw new Error('Помощник не подключён');
      }
    }
    return androidTutorRequest(bridge, path, init);
  }
  if (previewServer) {
    const aiSetup = (await loadProfile())?.aiSetup;
    if (aiSetup?.mode === 'api' && aiSetup.api?.provider === 'cloudflare') {
      path = path.replace('/api/tutor', '/api/server-tutor');
      if (path.endsWith('/status')) path += '?model=auto';
    }
  }
  return fetch(path, init);
}

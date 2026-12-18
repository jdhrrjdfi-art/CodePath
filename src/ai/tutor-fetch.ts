import { isLocalAccountDemo } from '../platform/environment';
import { loadProfile } from '../storage/database';

export const previewServer = import.meta.env.MODE !== 'e2e' && isLocalAccountDemo();

// Route only an explicitly selected CodePath pool to Pages in local development.
export async function fetchTutor(path: string, init: RequestInit) {
  if (previewServer) {
    const aiSetup = (await loadProfile())?.aiSetup;
    if (aiSetup?.mode === 'api' && aiSetup.api?.provider === 'cloudflare') {
      path = path.replace('/api/tutor', '/api/server-tutor');
      if (path.endsWith('/status')) path += '?model=auto';
    }
  }
  return fetch(path, init);
}

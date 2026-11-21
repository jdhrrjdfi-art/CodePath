import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  const accountProxy=loadEnv(mode,'.','CODEPATH_ACCOUNTS_').CODEPATH_ACCOUNTS_PROXY || 'http://127.0.0.1:8787';
  if(!/^http:\/\/127\.0\.0\.1:(?:8787|18788)$/.test(accountProxy))throw new Error('Accounts proxy must use the configured local service or SSH tunnel');
  return ({
  plugins: [react(), tailwindcss()],
  server: {
    port: mode === 'e2e' ? 5174 : 5173, strictPort: true,
    proxy: mode === 'e2e' ? undefined : { '/api/tutor': 'http://127.0.0.1:8787', '/api/accounts': { target:accountProxy,changeOrigin:false } },
    // Generated trace HTML must not reload the running app or interrupt Python.
    watch: { ignored: ['**/artifacts/**', '**/test-results/**', '**/playwright-report/**', '**/CodePathAI-snapshots/**', '**/dist/**'] },
  },
  build: { chunkSizeWarningLimit: 4000 },
});});

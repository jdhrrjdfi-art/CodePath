import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  const accountProxy=loadEnv(mode,'.','CODEPATH_ACCOUNTS_').CODEPATH_ACCOUNTS_PROXY || 'http://127.0.0.1:8787';
  if(!/^http:\/\/127\.0\.0\.1:(?:8787|18788)$/.test(accountProxy))throw new Error('Accounts proxy must use the configured local service or SSH tunnel');
  return ({
  plugins: [react(), tailwindcss(), {
    name:'public-guides',
    configureServer(server){
      server.middlewares.use((request,_response,next)=>{
        if('url' in request&&typeof request.url==='string'&&['/guide/','/about/','/privacy/'].includes(request.url.split('?')[0]))request.url=request.url.replace(/\/(?=\?|$)/,'/index.html');
        next();
      });
    },
  }],
  // Discover the lazy Worker dependency before a learner starts their first run.
  optimizeDeps: { include: ['@bjorn3/browser_wasi_shim'] },
  server: {
    port: mode === 'e2e' ? 5174 : 5173, strictPort: true,
    proxy: mode === 'e2e' ? undefined : { '/api/tutor': 'http://127.0.0.1:8787', '/api/accounts': { target:accountProxy,changeOrigin:false } },
    // Generated trace HTML must not reload the running app or interrupt Python.
    watch: { ignored: ['**/artifacts/**', '**/test-results/**', '**/playwright-report/**', '**/CodePathAI-snapshots/**', '**/dist/**'] },
  },
  build: { chunkSizeWarningLimit: 4000 },
});});

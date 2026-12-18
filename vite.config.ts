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
    proxy: mode === 'e2e' ? undefined : {
      // Only the shared tutor goes to Pages. Personal keys, account cookies and execution stay local.
      '^/api/server-tutor(?:/status|/jobs/[a-zA-Z0-9_-]+)?(?:[?]|$)': {
        target: 'https://cpdth.pages.dev', changeOrigin: true,
        rewrite: path => path.replace('/api/server-tutor', '/api/tutor'),
        bypass(req, res) {
          if (!/^(localhost|127\.0\.0\.1|\[::1\]):5173$/.test(req.headers.host ?? '') ||
              (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host) ||
              req.headers['sec-fetch-site'] === 'cross-site') {
            res.writeHead(403).end();
            return false;
          }
          delete req.headers.cookie;
          delete req.headers.authorization;
          delete req.headers.referer;
          if (req.headers.origin) req.headers.origin = 'https://cpdth.pages.dev';
        },
      },
      '/api/tutor': 'http://127.0.0.1:8787', '/api/accounts': { target:accountProxy,changeOrigin:false } },
    // Generated trace HTML must not reload the running app or interrupt Python.
    watch: { ignored: ['**/artifacts/**', '**/test-results/**', '**/playwright-report/**', '**/CodePathAI-snapshots/**', '**/dist/**'] },
  },
  build: { chunkSizeWarningLimit: 4000 },
});});

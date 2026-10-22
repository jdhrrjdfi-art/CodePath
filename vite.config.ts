import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss()],
  server: {
    port: mode === 'e2e' ? 5174 : 5173, strictPort: true,
    proxy: mode === 'e2e' ? undefined : { '/api/tutor': 'http://127.0.0.1:8787' },
    // Generated trace HTML must not reload the running app or interrupt Python.
    watch: { ignored: ['**/artifacts/**', '**/test-results/**', '**/playwright-report/**', '**/CodePathAI-snapshots/**', '**/dist/**'] },
  },
  build: { chunkSizeWarningLimit: 4000 },
}));

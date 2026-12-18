import { mkdtemp, realpath, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'vite';

// Playwright owns this loopback-only Vite instance, never a running dev/production server.
const port = Number(process.argv[2]);
const reserved = new Set([5173, 8787, 8788, 8789, 18788, 18789]);
if (!Number.isInteger(port) || port < 1024 || port > 65535 || reserved.has(port)) {
  throw new Error('Pass a dedicated loopback port for Playwright');
}
const tempParent = await realpath(os.tmpdir());
const temp = await mkdtemp(path.join(tempParent, 'codepath-e2e-vite-'));
let server;
let cleanup;
function close() {
  return cleanup ??= (async () => {
    try {
      await server?.close();
    } finally {
      // Delete only the unique cache created by this process, not any Vite or user cache.
      if (path.dirname(temp) === tempParent && path.basename(temp).startsWith('codepath-e2e-vite-')) {
        await rm(temp, { recursive: true, force: true });
      }
    }
  })();
}
try {
  server = await createServer({
    root: process.cwd(),
    mode: 'e2e',
    configLoader: 'runner',
    cacheDir: path.join(temp, 'vite'),
    server: { host: '127.0.0.1', port, strictPort: true, hmr: false, watch: null },
  });
  await server.listen(port);
  console.log('Isolated CodePath browser fixtures: http://127.0.0.1:' + port);
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => {
    void close().catch(error => { console.error(error); process.exitCode = 1; });
  });
} catch (error) {
  await close();
  throw error;
}

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function startDevelopment({ root = projectRoot, spawnImpl = spawn, exists = existsSync, host = process, logger = console, shutdownMs = 2500 } = {}) {
  const vite = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
  if (!exists(path.join(root, '.env.cloudflare.local'))) throw new Error('Нет .env.cloudflare.local. Сначала настрой Cloudflare по docs/CLOUDFLARE_AI.md.');
  if (!exists(vite)) throw new Error('Не установлены зависимости. Выполни npm ci.');
  const children = new Set();
  let stopping = false;
  let timer;
  const cleanup = () => {
    if (children.size) return;
    clearTimeout(timer);
    host.removeListener('SIGINT', interrupt);
    host.removeListener('SIGTERM', interrupt);
  };
  const stop = (code = 0) => {
    if (stopping) return;
    stopping = true;
    host.exitCode = code;
    for (const child of children) child.kill('SIGTERM');
    if (children.size) {
      timer = setTimeout(() => {
        for (const child of children) child.kill('SIGKILL');
      }, shutdownMs);
      timer.unref();
    }
    cleanup();
  };
  const interrupt = () => stop();
  host.once('SIGINT', interrupt);
  host.once('SIGTERM', interrupt);
  const commands = [
    ['Cloudflare server', ['--env-file=.env.cloudflare.local', 'server/index.mjs']],
    ['CodePath UI', [vite, '--host', '127.0.0.1', '--port', '5173', '--strictPort']],
  ];
  try {
    for (const [label, args] of commands) {
      if (stopping) break;
      const child = spawnImpl(process.execPath, args, { cwd: root, stdio: 'inherit', windowsHide: true, shell: false });
      children.add(child);
      child.once('error', () => {
        logger.error(label + ': запуск не удался. Проверь Node.js, зависимости и свободные порты 5173/8787.');
        stop(1);
      });
      child.once('close', (code) => {
        children.delete(child);
        if (!stopping) {
          logger.error(label + ' остановлен. Оба процесса завершаются; проверь сообщения выше.');
          stop(code === 0 ? 0 : 1);
        }
        cleanup();
      });
    }
  } catch {
    stop(1);
    throw new Error('Не удалось запустить CodePath. Проверь Node.js и свободные порты.');
  }
  if (!stopping) logger.log('CodePath: http://127.0.0.1:5173/ · Cloudflare server: 8787 · Ctrl+C останавливает оба процесса.');
  return { stop };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { startDevelopment(); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}

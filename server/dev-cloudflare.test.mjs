import { EventEmitter } from 'node:events';
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { startDevelopment } from '../scripts/dev-cloudflare.mjs';

function setup() {
  const children = [];
  const host = new EventEmitter();
  const spawnImpl = vi.fn(() => {
    const child = new EventEmitter();
    child.kill = vi.fn();
    children.push(child);
    return child;
  });
  const logger = { log: vi.fn(), error: vi.fn() };
  return { children, host, spawnImpl, logger, exists: () => true };
}

describe('one-command Cloudflare development launcher, no live API', () => {
  it('really launches and stops two Node children with an isolated empty environment file', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'codepath-launcher-'));
    const directories = ['server', 'node_modules', 'node_modules/vite', 'node_modules/vite/bin'];
    directories.forEach(directory => mkdirSync(path.join(root, directory)));
    const files = ['.env.cloudflare.local', 'server/index.mjs', 'node_modules/vite/bin/vite.js'];
    writeFileSync(path.join(root, files[0]), '');
    for (const file of files.slice(1)) writeFileSync(path.join(root, file), "console.log('synthetic-ready'); setInterval(() => {}, 1000);");
    const children = [];
    const ready = [];
    const fixture = setup();
    let runner;
    let deadline;
    try {
      runner = startDevelopment({ root, host: fixture.host, logger: fixture.logger, spawnImpl: (command, args, options) => {
        const child = spawn(command, args, { ...options, stdio: ['ignore', 'pipe', 'pipe'] });
        children.push(child);
        ready.push(new Promise((resolve, reject) => {
          child.once('error', reject);
          child.stdout.on('data', chunk => { if (chunk.toString().includes('synthetic-ready')) resolve(); });
        }));
        return child;
      } });
      const closed = children.map(child => new Promise(resolve => child.once('close', resolve)));
      await Promise.race([Promise.all(ready), new Promise((_resolve, reject) => { deadline = setTimeout(() => reject(new Error('Synthetic children did not start')), 10000); })]);
      expect(children).toHaveLength(2);
      runner.stop(); await Promise.all(closed);
      expect(children.every(child => child.exitCode !== null || child.signalCode !== null)).toBe(true);
      expect(fixture.host.listenerCount('SIGINT')).toBe(0);
    } finally {
      clearTimeout(deadline);
      runner?.stop();
      for (const child of children) if (child.exitCode === null && child.signalCode === null) {
        const closed = new Promise(resolve => child.once('close', resolve)); child.kill('SIGKILL'); await closed;
      }
      files.forEach(file => unlinkSync(path.join(root, file)));
      [...directories].reverse().forEach(directory => rmdirSync(path.join(root, directory)));
      rmdirSync(root);
    }
  });

  it('starts server and UI directly without a shell or copying server secrets into arguments', () => {
    const fixture = setup();
    const runner = startDevelopment(fixture);
    expect(fixture.spawnImpl).toHaveBeenCalledTimes(2);
    const server = fixture.spawnImpl.mock.calls[0];
    const ui = fixture.spawnImpl.mock.calls[1];
    expect(server[1]).toEqual(['--env-file=.env.cloudflare.local', 'server/index.mjs']);
    expect(ui[1].slice(1)).toEqual(['--host', '127.0.0.1', '--port', '5173', '--strictPort']);
    expect(server[2]).toMatchObject({ stdio: 'inherit', windowsHide: true, shell: false });
    expect(ui[2].env).toBeUndefined();
    runner.stop(); fixture.children.forEach(child => child.emit('close', 0));
    expect(fixture.host.listenerCount('SIGINT')).toBe(0);
    expect(fixture.host.listenerCount('SIGTERM')).toBe(0);
  });

  it('Ctrl+C stops both children once and removes signal listeners', () => {
    const fixture = setup(); startDevelopment(fixture);
    fixture.host.emit('SIGINT'); fixture.host.emit('SIGTERM');
    for (const child of fixture.children) { expect(child.kill).toHaveBeenCalledExactlyOnceWith('SIGTERM'); child.emit('close', 0); }
    expect(fixture.host.exitCode).toBe(0);
    expect(fixture.host.listenerCount('SIGINT')).toBe(0);
  });

  it('failure of either child stops the other without stopping unrelated processes', () => {
    for (const index of [0, 1]) {
      const fixture = setup(); startDevelopment(fixture);
      fixture.children[index].emit('close', 1);
      expect(fixture.children[1 - index].kill).toHaveBeenCalledExactlyOnceWith('SIGTERM');
      fixture.children[1 - index].emit('close', 0);
      expect(fixture.host.exitCode).toBe(1);
    }
  });

  it('reports spawn errors without displaying environment or error internals', () => {
    const fixture = setup(); startDevelopment(fixture);
    fixture.children[0].emit('error', new Error('private diagnostic'));
    expect(JSON.stringify(fixture.logger.error.mock.calls)).not.toContain('private diagnostic');
    fixture.children.forEach(child => child.emit('close', 1));
    expect(fixture.host.exitCode).toBe(1);
  });

  it('fails before spawning if credentials file or dependencies are missing', () => {
    for (const suffix of ['.env.cloudflare.local', 'vite.js']) {
      const fixture = setup();
      expect(() => startDevelopment({ ...fixture, exists: file => !file.endsWith(suffix) })).toThrow();
      expect(fixture.spawnImpl).not.toHaveBeenCalled();
      expect(fixture.host.listenerCount('SIGINT')).toBe(0);
    }
  });
});

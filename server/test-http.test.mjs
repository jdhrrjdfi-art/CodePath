import { createServer } from 'node:http';
import { expect, it } from 'vitest';
import { listenForHttpTests } from './test-http.mjs';

it('serves real Fetch requests and retries an occupied dynamic port', async () => {
  const occupied = createServer();
  const server = createServer((request, response) => response.end('actual HTTP'));
  await listenForHttpTests(occupied);
  let attempts = 0;
  try {
    await listenForHttpTests(server, () => attempts++ === 0 ? occupied.address().port : 49152 + (occupied.address().port - 49152 + attempts) % 16384);
    expect(attempts).toBeGreaterThanOrEqual(2);
    expect(await fetch('http://127.0.0.1:' + server.address().port).then(response => response.text())).toBe('actual HTTP');
  } finally {
    server.closeAllConnections();
    await Promise.all([new Promise(resolve => server.close(resolve)), new Promise(resolve => occupied.close(resolve))]);
  }
});

it('rejects unsafe test port selection before opening a listener', async () => {
  const server = createServer();
  await expect(listenForHttpTests(server, () => 6000)).rejects.toThrow('dynamic/private range');
  expect(server.listening).toBe(false);
});

import { defineConfig, devices } from '@playwright/test';
const port = Number(process.env.CODEPATH_E2E_PORT ?? 5174);
const reservedPorts = new Set([5173, 8787, 8788, 8789, 18788, 18789]);
if (!Number.isInteger(port) || port < 1024 || port > 65535 || reservedPorts.has(port)) throw new Error('Invalid isolated e2e port');
const maxFailures = Number(process.env.CODEPATH_E2E_MAX_FAILURES ?? 0);
if (!Number.isInteger(maxFailures) || maxFailures < 0 || maxFailures > 1000) throw new Error('Invalid browser failure limit');
const workers = Number(process.env.CODEPATH_E2E_WORKERS ?? 1);
if (!Number.isInteger(workers) || workers < 1 || workers > 4) throw new Error('Invalid Playwright worker count');
const channel = process.env.CODEPATH_E2E_BROWSER ?? 'chrome';
if (channel !== 'chrome' && channel !== 'chromium') throw new Error('Invalid e2e browser: expected chrome or chromium');
export default defineConfig({
  forbidOnly: process.env.CI === 'true',
  testDir: './tests',
  fullyParallel: false,
  workers,
  maxFailures,
  timeout: 45000,
  expect: { timeout: 15000 },
  use: {
    baseURL: 'http://127.0.0.1:' + port,
    ...devices['Desktop Chrome'],
    channel,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    // Recording requires Playwright's own FFmpeg, not the operating system's.
    video: process.env.CODEPATH_E2E_VIDEO === '1' ? 'retain-on-failure' : 'off',
  },
  webServer: {
    command: 'node tests/delivery-vite.mjs ' + port,
    url: 'http://127.0.0.1:' + port,
    reuseExistingServer: false,
    timeout: 60000,
  },
});

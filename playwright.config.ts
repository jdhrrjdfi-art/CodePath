import { defineConfig, devices } from '@playwright/test';
const port = Number(process.env.CODEPATH_E2E_PORT ?? 5174);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid isolated e2e port');
const maxFailures = Number(process.env.CODEPATH_E2E_MAX_FAILURES ?? 0);
if (!Number.isInteger(maxFailures) || maxFailures < 0 || maxFailures > 1000) throw new Error('Invalid browser failure limit');
const workers = Number(process.env.CODEPATH_E2E_WORKERS ?? 1);
if (!Number.isInteger(workers) || workers < 1 || workers > 4) throw new Error('Invalid Playwright worker count');
export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers,
  maxFailures,
  timeout: 45000,
  expect: { timeout: 15000 },
  use: {
    baseURL: 'http://127.0.0.1:' + port,
    ...devices['Desktop Chrome'],
    channel: 'chrome',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run dev -- --mode e2e --port ' + port,
    url: 'http://127.0.0.1:' + port,
    reuseExistingServer: false,
    timeout: 60000,
  },
});

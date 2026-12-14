import { defineConfig } from '@playwright/test';
const baseURL = 'http://127.0.0.1:' + (process.env.KEPLER_TEST_PORT || '8791');

export default defineConfig({
  testDir: './test/browser',
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 12_000 },
  use: {
    baseURL,
    trace: 'retain-on-failure',
    launchOptions: { executablePath: process.env.KEPLER_CHROME_PATH || undefined },
  },
  webServer: {
    command: 'node scripts/browser-test-server.mjs',
    url: baseURL + '/login',
    timeout: 120_000,
    reuseExistingServer: process.env.KEPLER_REUSE_TEST_WORKER === '1',
  },
});

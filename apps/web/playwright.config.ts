import { defineConfig, devices } from '@playwright/test';

/** Builds and runs a separate copy of the app on its own ports against a throwaway database. */
export default defineConfig({
  testDir: './e2e', globalTeardown: './e2e/global-teardown.ts', timeout: 120_000, expect: { timeout: 10_000 }, workers: 2, forbidOnly: Boolean(process.env.CI), retries: 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: 'http://localhost:3100', trace: 'retain-on-failure', screenshot: 'only-on-failure', locale: 'en-GB' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1360, height: 900 } } }],
  webServer: [
    { command: 'node e2e/api-server.mjs', url: 'http://localhost:4100/api/v1/health/ready', timeout: 120_000, reuseExistingServer: !process.env.CI },
    { command: 'pnpm exec next build && pnpm exec next start -p 3100', url: 'http://localhost:3100/login', timeout: 240_000, reuseExistingServer: !process.env.CI, env: { API_INTERNAL_URL: 'http://localhost:4100', NEXT_DIST_DIR: '.next-e2e' } },
  ],
});

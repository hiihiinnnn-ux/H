import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  workers: 1,
  use: { baseURL: 'http://127.0.0.1:3000', trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    { command: 'pnpm --filter @darb/api start', url: 'http://127.0.0.1:4000/v1/health', reuseExistingServer: !process.env.CI,
      env: { DATABASE_URL: process.env.TEST_DATABASE_URL ?? '' }, timeout: 60_000 },
    { command: 'pnpm --filter @darb/web start', url: 'http://127.0.0.1:3000/ar', reuseExistingServer: !process.env.CI, timeout: 60_000 },
    { command: 'pnpm --filter @darb/operator start', url: 'http://127.0.0.1:3001/ar', reuseExistingServer: !process.env.CI, timeout: 60_000 },
    { command: 'pnpm --filter @darb/admin start', url: 'http://127.0.0.1:3002/ar', reuseExistingServer: !process.env.CI, timeout: 60_000 },
  ],
});

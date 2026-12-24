import { defineConfig, devices } from '@playwright/test';

// Configuration is read from the environment. See .env.example and README.md.
// The auth spec validates the required variables when it loads.
export default defineConfig({
  testDir: './tests',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  // The auth flow is a single ordered journey sharing one account, so run it serially.
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [
    ['list'],
    ['html', { open: 'never', outputFolder: 'playwright-report' }],
  ],
  use: {
    baseURL: process.env.APP_BASE_URL,
    // Traces can include typed values, so they are kept only for failing runs.
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});

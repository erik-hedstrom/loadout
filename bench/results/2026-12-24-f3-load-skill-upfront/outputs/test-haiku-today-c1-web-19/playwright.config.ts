import { defineConfig, devices } from '@playwright/test';

// Configuration comes from environment variables; see .env.example and README.md.
// Required: E2E_BASE_URL, E2E_MAIL_API_URL. Nothing here points at a real inbox.
export default defineConfig({
  testDir: './tests',
  // Auth flow tests share a mailbox and create accounts; run them one at a time.
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 120_000,
  expect: { timeout: 10_000 },
  reporter: [
    ['list'],
    ['html', { outputFolder: 'reports/html', open: 'never' }],
  ],
  outputDir: 'reports/test-results',
  use: {
    baseURL: process.env.E2E_BASE_URL,
    headless: true,
    // Traces record typed values, which would include the generated password.
    // Keep them off by default; enable only for debugging in a non-shared environment.
    trace: 'off',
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

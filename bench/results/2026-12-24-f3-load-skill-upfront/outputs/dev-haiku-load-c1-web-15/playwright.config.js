const { defineConfig, devices } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests',
  reporter: [['list']],
  projects: [
    { name: 'desktop-webkit (Safari engine)', use: { ...devices['Desktop Safari'] } },
    { name: 'iphone-webkit (iOS Safari engine)', use: { ...devices['iPhone 13'] } },
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'desktop-firefox', use: { ...devices['Desktop Firefox'] } },
  ],
});

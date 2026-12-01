const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.cjs',
  globalSetup: './tests/production-setup.cjs',
  timeout: 30000,
  expect: { timeout: 10000 },
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: {
    viewport: { width: 390, height: 844 },
    channel: process.env.PW_BROWSER_CHANNEL,
    serviceWorkers: 'allow',
    trace: 'retain-on-failure'
  }
});

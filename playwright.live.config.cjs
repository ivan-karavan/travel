const { defineConfig } = require('@playwright/test');

const site = new URL(process.env.PAGES_URL ?? 'https://ivan-karavan.github.io/travel/');
if (!site.pathname.endsWith('/')) site.pathname += '/';

module.exports = defineConfig({
  testDir: './tests',
  testMatch: '**/live-pwa.cjs',
  // Locally build once. In Actions use the ID of the actual Pages artifact.
  globalSetup: process.env.PAGES_BUILD_ID === undefined ? './tests/production-setup.cjs' : undefined,
  projects: ['chromium', 'webkit'].map(browserName => ({ name: browserName, use: { browserName } })),
  workers: 2,
  retries: process.env.CI ? 1 : 0,
  timeout: 240_000,
  expect: { timeout: 10_000 },
  outputDir: './test-results/live',
  reporter: 'list',
  use: {
    baseURL: site.href,
    viewport: { width: 390, height: 844 },
    serviceWorkers: 'allow',
    navigationTimeout: 30_000,
    actionTimeout: 15_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure'
  }
});

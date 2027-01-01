// Browser tests: npm ci, npx playwright install chromium, npm run test:browser.
'use strict';
const { defineConfig } = require('@playwright/test');

const PORT = 4179;
const URL = `http://localhost:${PORT}/stacky-math/`;

module.exports = defineConfig({
  testDir: __dirname,
  testMatch: '*.spec.js',
  outputDir: '../test-results',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: {
    browserName: 'chromium',
    baseURL: URL,
    viewport: { width: 1024, height: 768 },
    serviceWorkers: 'block', // only the offline test needs it
    trace: 'retain-on-failure'
  },
  webServer: {
    command: `node ${JSON.stringify(require.resolve('./server.js'))} ${PORT}`,
    url: URL,
    gracefulShutdown: { signal: 'SIGTERM', timeout: 2000 } // the server removes its temporary folder
  }
});

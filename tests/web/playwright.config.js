// Playwright browser tests of the SecureShift web app (every role).
// They need the API running on BASE_URL (default http://localhost:5080) on a FRESH database (db setup):
//   CI   : .github/workflows/ci.yml creates the database, starts the published API, then runs "npx playwright test"
//   local: see tests/web/README.md
// The spec files run one after the other (workers: 1) in name order, because they share one database.
const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './specs',
  workers: 1,
  fullyParallel: false,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: process.env.BASE_URL || 'http://localhost:5080',
    viewport: { width: 1440, height: 900 },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    actionTimeout: 15_000,
  },
});

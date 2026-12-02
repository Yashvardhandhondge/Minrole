// Playwright browser tests of the SecureShift web app (every role), with the frontend and the backend as two
// separate apps, exactly like the real setup (cross-origin: the pages call the API by URL, CORS):
//   BASE_URL  the frontend (frontend/ served by backend/tools/SecureShift.FrontendHost)  default http://localhost:5500
//   API_URL   the backend  (backend/src/SecureShift.Api on a FRESH database, db setup)    default http://localhost:5080
// Both are started below unless they already run (CI starts them itself, then runs "npx playwright test").
// The backend needs ConnectionStrings__SecureShiftDb in the environment.
// The spec files run one after the other (workers: 1) in name order, because they share one database.
const path = require('path');
const { defineConfig } = require('@playwright/test');

const ROOT = path.resolve(__dirname, '..', '..');
const BASE_URL = process.env.BASE_URL || 'http://localhost:5500';
const API_URL = process.env.API_URL || 'http://localhost:5080';

module.exports = defineConfig({
  testDir: './specs',
  workers: 1,
  fullyParallel: false,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: BASE_URL,
    viewport: { width: 1440, height: 900 },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    actionTimeout: 15_000,
  },
  webServer: [
    {   // the backend: /api/* and /swagger only
      command: 'dotnet run --project "' + path.join(ROOT, 'backend', 'src', 'SecureShift.Api') + '"',
      url: API_URL + '/', reuseExistingServer: true, timeout: 180_000,
      env: { ASPNETCORE_ENVIRONMENT: 'Development' },
    },
    {   // the frontend: only HTML / CSS / JS, served as static files
      command: 'dotnet run --project "' + path.join(ROOT, 'backend', 'tools', 'SecureShift.FrontendHost') + '" -- "' + path.join(ROOT, 'frontend') + '" 5500',
      url: BASE_URL + '/index.html', reuseExistingServer: true, timeout: 180_000,
    },
  ],
});

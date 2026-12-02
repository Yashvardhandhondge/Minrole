// Shared helpers for the browser tests.
// The frontend (pages) and the backend (API) are two separate apps:
//   BASE_URL = the frontend, e.g. http://localhost:5500 (playwright.config.js baseURL; page.goto('/login.html'))
//   API_URL  = the backend,  e.g. http://localhost:5080 (direct API calls of the tests; the pages use js/config.js)
const { expect } = require('@playwright/test');

const API_URL = (process.env.API_URL || 'http://localhost:5080').replace(/\/+$/, '');

/** The seeded logins (CLAUDE.md). */
const USERS = {
  cloudadmin: { email: 'aarav.mehta@secureshift.io', password: 'Cloud@2026', name: 'Aarav Mehta' },
  superadmin: { email: 'arya.mujumdar@secureshift.io', password: 'Super@2026', name: 'Arya Mujumdar' },
  admin: { email: 'sachin.kumar@secureshift.io', password: 'Admin@2026', name: 'Sachin Kumar' },
  architect: { email: 'amanjeet.sharma@secureshift.io', password: 'Architect@2026', name: 'Amanjeet Sharma' },
  executive: { email: 'shivanand.kumatekar@secureshift.io', password: 'Exec@2026', name: 'Shivanand Kumatekar' },
};

/**
 * Collects every JavaScript error and every failed API call of the page. Call at the start of a test;
 * call problems.expectNone() at the end (or problems.allow(/regex/) for an expected 400 shown to the user).
 */
function watch(page) {
  const list = [];
  const allowed = [];
  page.on('pageerror', e => list.push('JS error: ' + e.message));
  page.on('response', r => {
    if (r.url().includes('/api/') && r.status() >= 500) list.push(`API ${r.status()} ${r.request().method()} ${r.url()}`);
  });
  return {
    list,
    allow(rx) { allowed.push(rx); },
    expectNone() { expect(list.filter(x => !allowed.some(a => a.test(x)))).toEqual([]); },
  };
}

/** Logs in through login.html and waits for the dashboard of the role. */
async function login(page, who, password) {
  const u = typeof who === 'string' ? USERS[who] : who;
  await page.goto('/login.html');
  await page.fill('#email', u.email);
  await page.fill('#password', password || u.password);
  await page.click('#btn-login');
  await page.waitForURL(url => !url.toString().includes('login.html'), { timeout: 20_000 });
  await page.waitForLoadState('networkidle');
}

/** Logs out through logout.html. */
async function logout(page) {
  await page.goto('/logout.html');
  await page.click('#btn-logout');
  await page.waitForURL(/login\.html/, { timeout: 10_000 });
}

/** Waits until the page has loaded its API data (no request running). */
async function settle(page) {
  await page.waitForLoadState('networkidle');
}

/**
 * The text of the newest toast message. Pass the expected text (string or RegExp) when an older toast may still be on
 * screen (toasts stay 3 seconds): it then waits for THAT toast.
 */
async function lastToast(page, match) {
  const t = (match ? page.locator('.toast', { hasText: match }) : page.locator('.toast')).last();
  await t.waitFor({ state: 'visible' });
  return (await t.innerText()).trim();
}

module.exports = { USERS, API_URL, watch, login, logout, settle, lastToast };

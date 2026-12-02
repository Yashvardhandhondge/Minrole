// Book an Appointment (public home page, no login) -> POST /api/appointments -> dev."Appointments"
// -> the Modernization ADMIN's Appointments page. Every other role: no menu item, the page sends them home, the API says 403.
const { test, expect } = require('@playwright/test');
const { API_URL, watch, login, logout } = require('./helpers');

const RUN = Date.now().toString().slice(-6).split('').map(d => 'abcdefghij'[Number(d)]).join('');
const NAME = 'Visitor ' + RUN.charAt(0).toUpperCase() + RUN.slice(1);
const EMAIL = `visitor.${RUN}@example.com`;
const PRODUCT = 'Application Modernization - EMDT';

/** yyyy-mm-dd, offset days from today (far enough from midnight differences between the browser and the server). */
function isoDay(offset) {
  const d = new Date(Date.now() + offset * 86400000);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
const DAY = isoDay(14);
const DAY_US = DAY.slice(5, 7) + '/' + DAY.slice(8, 10) + '/' + DAY.slice(0, 4);   // MM/DD/YYYY on the Admin page

test.describe('Appointments', () => {
  test.describe.configure({ mode: 'serial' });

  test('landing page: the form checks the fields, then the server saves the booking (201)', async ({ page }) => {
    const problems = watch(page);
    const posts = [];
    page.on('request', r => { if (r.url().endsWith('/api/appointments') && r.method() === 'POST') posts.push(r); });

    await page.goto('/index.html');
    await page.click('#btn-appointment');
    await page.click('#ap-submit');
    await expect(page.locator('.modal')).toContainText('Full Name is required');
    await expect(page.locator('.modal')).toContainText('Work Email is required');
    await expect(page.locator('.modal')).toContainText('Preferred Date is required');
    await page.fill('#ap-email', 'not-an-email');
    await expect(page.locator('.field:has(#ap-email) .error-text')).toHaveText('Enter a valid email (name@domain.com)');
    expect(posts.length).toBe(0);   // nothing sent while the form is wrong

    await page.fill('#ap-name', NAME);
    await page.fill('#ap-email', EMAIL);
    await page.selectOption('#ap-product', PRODUCT);
    await page.fill('#ap-date', DAY);
    const [res] = await Promise.all([
      page.waitForResponse(r => r.url().endsWith('/api/appointments') && r.request().method() === 'POST'),
      page.click('#ap-submit'),
    ]);
    expect(res.status()).toBe(201);
    await expect(page.locator('#ap-success')).toContainText('has been saved');
    await expect(page.locator('#ap-success')).toContainText(NAME);
    await page.click('#ap-ok');
    problems.expectNone();
  });

  test('the server checks every field too (400, one line per field)', async ({ request }) => {
    const res = await request.post(API_URL + '/api/appointments', {
      data: { fullName: 'X1', workEmail: 'bad', product: 'Something else', preferredDate: isoDay(-3) },
    });
    expect(res.status()).toBe(400);
    const p = await res.json();
    expect(p.errors).toEqual([
      "Full Name: Letters, spaces and . ' - only, 3-100 characters",
      'Work Email: Enter a valid email (name@domain.com)',
      'Product: Choose Cloud Governance, Application Modernization - EMDT or Both',
      'Preferred Date: The date cannot be in the past',
    ]);
  });

  test('when the server cannot save, the form stays open with its message (no success)', async ({ page }) => {
    await page.route('**/api/appointments', route => route.fulfill({
      status: 503, contentType: 'application/problem+json',
      body: JSON.stringify({ status: 503, title: 'Database not reachable', detail: 'Could not reach the database. Check the connection and try again.' }),
    }));
    await page.goto('/index.html');
    await page.click('#btn-appointment');
    await page.fill('#ap-name', NAME);
    await page.fill('#ap-email', EMAIL);
    await page.fill('#ap-date', DAY);
    await page.click('#ap-submit');
    await expect(page.locator('#ap-alert')).toContainText('Could not reach the database');
    await expect(page.locator('#ap-success')).toHaveCount(0);
    await expect(page.locator('#ap-submit')).toBeEnabled();
  });

  for (const role of ['superadmin', 'architect', 'executive', 'cloudadmin']) {
    test(`${role}: no Appointments menu item, the page and the API are refused`, async ({ page }) => {
      await login(page, role);
      await expect(page.locator('.nav a[data-nav="appointments"]')).toHaveCount(0);
      const status = await page.evaluate(async () => {
        try { await SS.api.get('/api/appointments'); return 200; } catch (e) { return e.status; }
      });
      expect(status).toBe(403);
      await page.goto('/modernization/appointments.html');
      await page.waitForURL(u => !u.toString().includes('appointments.html'));
      await logout(page);
    });
  }

  test('Admin: the menu item sits above Profile & Settings; an empty list says "No appointments yet"', async ({ page }) => {
    await login(page, 'admin');
    const labels = (await page.locator('.nav a').allInnerTexts()).map(t => t.trim());
    expect(labels.indexOf('Appointments')).toBe(labels.indexOf('Profile & Settings') - 1);
    await page.route('**/api/appointments*', route => route.request().method() === 'GET'
      ? route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }) : route.continue());
    await page.click('.nav a[data-nav="appointments"]');
    await expect(page.locator('#ap-table td.empty')).toHaveText('No appointments yet');
  });

  test('Admin: sees the booking (newest first), searches, filters, marks it Contacted', async ({ page }) => {
    const problems = watch(page);
    await login(page, 'admin');
    await page.goto('/modernization/appointments.html');
    const first = page.locator('#ap-table tbody tr').first();
    await expect(first).toContainText(NAME);
    await expect(first).toContainText(EMAIL);
    await expect(first).toContainText(PRODUCT);
    await expect(first).toContainText(DAY_US);
    await expect(first.locator('.badge')).toHaveText('New');
    await expect(page.locator('#ap-table thead th')).toHaveText(['#', 'Name', 'Email', 'Product', 'Preferred Date', 'Status', 'Booked On', 'Mark As']);

    await page.fill('#f-search', EMAIL);
    await expect(page.locator('#ap-table tbody tr')).toHaveCount(1);
    await page.selectOption('#f-status', 'Closed');
    await expect(page.locator('#ap-table td.empty')).toHaveText('No appointments match the filters.');
    await page.selectOption('#f-status', '');
    await expect(page.locator('#ap-table tbody tr')).toHaveCount(1);

    await page.locator('#ap-table tbody tr').first().locator('select').selectOption('Contacted');
    await expect(page.locator('.toast', { hasText: 'marked as Contacted' })).toBeVisible();
    await expect(page.locator('#ap-table tbody tr').first().locator('.badge')).toHaveText('Contacted');
    problems.expectNone();
  });
});

// Super Admin (Application Modernization): dashboard, User Management, Audit Logs - every value from the API.
// Runs on a FRESH database (db setup: 24 Modernization users, 20 active, 4 inactive). The writes use unique names,
// so later spec files (and a retry) are not disturbed.
const { test, expect } = require('@playwright/test');
const { USERS, watch, login, logout, settle } = require('./helpers');

// names allow letters only: the unique part of a run is written with letters
const RUN = Date.now().toString().slice(-7).split('').map(d => 'abcdefghij'[Number(d)]).join('');
const NEW_USER = { name: 'Webtest User ' + RUN.charAt(0).toUpperCase() + RUN.slice(1), email: `web.user.${RUN}@example.com`, phone: '9812345670' };

async function toast(page, text) {
  await expect(page.locator('.toast', { hasText: text }).first()).toBeVisible();
}

/** Calls the API from the page (as the logged-in user) and returns "ok" or the server's error message. */
async function apiCall(page, method, path, body) {
  return page.evaluate(async ([m, p, b]) => {
    try { await SS.api[m](p, b); return 'ok'; } catch (e) { return e.message; }
  }, [method, path, body]);
}

/** The row of a user in the table (after searching for the email). */
async function findUser(page, email) {
  await page.fill('#f-search', email);
  await expect(page.locator('#u-count')).toHaveText('Users (1)');
  return page.locator('#u-table tbody tr', { hasText: email });
}

async function moreMenu(page, row, item) {
  await row.locator('[data-more]').click();
  await page.locator('body > .menu button', { hasText: item }).click();
}

test.describe('Super Admin - read only (fresh database)', () => {
  test('dashboard shows the user numbers from the database', async ({ page }) => {
    const w = watch(page);
    await login(page, 'superadmin');
    await expect(page).toHaveURL(/modernization\/superadmin-dashboard\.html/);
    await expect(page.locator('#k-total')).toHaveText('24');
    await expect(page.locator('#k-active')).toHaveText('20');
    await expect(page.locator('#k-inactive')).toHaveText('4');
    await expect(page.locator('#k-roles')).toHaveText('4');
    await expect(page.locator('#by-role')).toContainText('Super Admin');
    await expect(page.locator('#by-role')).toContainText('Executive');
    // recent activity hides the sign-in rows; access changes come from the seeded audit log
    await expect(page.locator('#recent-activity')).not.toContainText('Logged In');
    await expect(page.locator('#access-table')).toContainText('Rutuja More');
    await expect(page.locator('#access-table')).toContainText('Role Changed');
    w.expectNone();
  });

  test('users list with search, role and status filters', async ({ page }) => {
    const w = watch(page);
    await login(page, 'superadmin');
    await page.goto('/modernization/users.html');
    await expect(page.locator('#u-count')).toHaveText('Users (24)');
    await expect(page.locator('#u-table .table-foot')).toContainText('of 24 users');

    await page.fill('#f-search', 'sachin');
    await expect(page.locator('#u-count')).toHaveText('Users (1)');
    await expect(page.locator('#u-table tbody')).toContainText('sachin.kumar@secureshift.io');

    await page.click('#btn-clear');
    await expect(page.locator('#u-count')).toHaveText('Users (24)');
    await page.selectOption('#f-role', 'Super Admin');
    await expect(page.locator('#u-count')).toHaveText('Users (2)');
    await page.selectOption('#f-status', 'Inactive');
    await expect(page.locator('#u-count')).toHaveText('Users (0)');
    await page.click('#btn-clear');

    // the dashboard cards link to the filtered list
    await page.goto('/modernization/users.html?status=Inactive');
    await expect(page.locator('#u-count')).toHaveText('Users (4)');
    await expect(page.locator('#u-table tbody tr .badge', { hasText: /^Active$/i })).toHaveCount(0);

    // View Details
    await page.goto('/modernization/users.html');
    await page.fill('#f-search', 'arya.mujumdar');
    await expect(page.locator('#u-count')).toHaveText('Users (1)');
    await page.locator('#u-table [data-view]').click();
    await expect(page.locator('.modal')).toContainText('USR-001');
    await expect(page.locator('.modal')).toContainText('Super Admin');
    w.expectNone();
  });

  test('a Super Admin cannot open an Admin page', async ({ page }) => {
    const w = watch(page);
    await login(page, 'superadmin');
    await page.goto('/modernization/admin-dashboard.html');
    await expect(page).toHaveURL(/modernization\/superadmin-dashboard\.html/);
    await toast(page, 'You do not have access to that page. You were sent to your Super Admin dashboard.');
    // the API refuses too
    expect(await apiCall(page, 'get', '/api/enterprises')).toBe('You do not have access to this page.');
    w.expectNone();
  });
});

test.describe('Super Admin - user management writes', () => {
  test.describe.configure({ mode: 'serial' });
  let tempPassword = '';

  test('add a user: the server makes the temporary password', async ({ page }) => {
    const w = watch(page);
    await login(page, 'superadmin');
    await page.goto('/modernization/users.html');
    await expect(page.locator('#u-count')).toHaveText('Users (24)');
    await page.click('#btn-add');
    // client-side rules first (same messages as the prototype)
    await page.fill('#uf-name', 'A1');
    await page.fill('#uf-phone', '12345');
    await page.click('#uf-submit');
    await expect(page.locator('.modal')).toContainText('Only letters and single spaces, 3-50 characters');
    await expect(page.locator('.modal')).toContainText('Exactly 10 digits, starting with 6, 7, 8 or 9');
    await expect(page.locator('.modal')).toContainText('Role is required');

    await page.fill('#uf-name', NEW_USER.name);
    await page.fill('#uf-email', NEW_USER.email);
    await page.fill('#uf-phone', NEW_USER.phone);
    await page.selectOption('#uf-role', 'Architect');
    await page.click('#uf-submit');

    await expect(page.locator('.modal h2', { hasText: 'User Created' })).toBeVisible();
    // the faculty's wording (no email is really sent) + the temporary password in a small "Demo only" box
    await expect(page.locator('#created-msg')).toHaveText("User created successfully. Login credentials have been sent to the user's email.");
    await expect(page.locator('#login-details')).not.toContainText('Share these login details');
    await expect(page.locator('#demo-temp small')).toHaveText('Demo only: temporary password');
    tempPassword = (await page.locator('#demo-temp #temp-pw').innerText()).trim();
    expect(tempPassword).toMatch(/^Temp@\d{4}x$/);
    await expect(page.locator('#login-details')).toContainText(NEW_USER.email);
    await expect(page.locator('#login-details')).toContainText('Architect');
    await page.click('#details-ok');

    await expect(page.locator('#u-count')).toHaveText('Users (25)');
    const row = await findUser(page, NEW_USER.email);
    await expect(row).toContainText(NEW_USER.name);
    await expect(row).toContainText('Architect');
    await expect(row.locator('.badge')).toHaveText(/active/i);
    w.expectNone();
  });

  test('duplicate email: the server says "Email already exists"', async ({ page }) => {
    const w = watch(page);
    await login(page, 'superadmin');
    await page.goto('/modernization/users.html');
    await expect(page.locator('#u-count')).toHaveText(/Users \(\d+\)/);
    await page.click('#btn-add');
    await page.fill('#uf-name', 'Duplicate Person');
    // the Cloud Admin is not in the Modernization list, so only the server knows this email
    await page.fill('#uf-email', USERS.cloudadmin.email);
    await page.fill('#uf-phone', '9812345671');
    await page.selectOption('#uf-role', 'Admin');
    const resp = page.waitForResponse(r => r.url().endsWith('/api/users') && r.request().method() === 'POST');
    await page.click('#uf-submit');
    expect((await resp).status()).toBe(400);
    const field = page.locator('.modal .field', { has: page.locator('#uf-email') });
    await expect(field.locator('.error-text')).toHaveText('Email already exists');
    await expect(page.locator('#uf-email')).toHaveClass(/invalid/);
    await expect(page.locator('.modal h2')).toHaveText('Add New User');   // the form stays open
    // the same email in the list is caught while typing
    await page.fill('#uf-email', NEW_USER.email.toUpperCase());
    await expect(field.locator('.error-text')).toHaveText('Email already exists');
    w.expectNone();
  });

  test('edit the user, change the role, deactivate and activate', async ({ page }) => {
    const w = watch(page);
    await login(page, 'superadmin');
    await page.goto('/modernization/users.html');
    let row = await findUser(page, NEW_USER.email);

    // Edit User (more menu): new phone
    await moreMenu(page, row, 'Edit User');
    await expect(page.locator('#uf-name')).toHaveValue(NEW_USER.name);
    await page.fill('#uf-phone', '9898989898');
    await page.click('#uf-submit');
    await toast(page, NEW_USER.name + ' updated');
    await expect(row).toContainText('9898989898');

    // Change Role (the "Edit" button)
    await row.locator('[data-edit]').click();
    await page.click('#er-submit');
    await toast(page, 'Role is unchanged');
    await page.selectOption('#er-role', 'Executive');
    await page.fill('#er-reason', 'Moved to the steering team');
    await page.click('#er-submit');
    await toast(page, NEW_USER.name + ' is now Executive');
    await expect(row).toContainText('Executive');

    // Deactivate, then activate again
    await moreMenu(page, row, 'Deactivate User');
    await expect(page.locator('.modal')).toContainText('Are you sure you want to deactivate');
    await page.click('#modal-ok');
    await toast(page, NEW_USER.name + ' deactivated');
    await expect(row.locator('.badge')).toHaveText(/inactive/i);
    await moreMenu(page, row, 'Activate User');
    await page.click('#modal-ok');
    await toast(page, NEW_USER.name + ' activated');
    await expect(row.locator('.badge')).toHaveText(/^active$/i);

    // a fresh page load shows the database values
    await page.reload();
    row = await findUser(page, NEW_USER.email);
    await expect(row).toContainText('Executive');
    await expect(row).toContainText('9898989898');
    w.expectNone();
  });

  test('reset password shows a new temporary password that works once', async ({ page }) => {
    const w = watch(page);
    await login(page, 'superadmin');
    await page.goto('/modernization/users.html');
    const row = await findUser(page, NEW_USER.email);
    await moreMenu(page, row, 'Reset Password');
    await expect(page.locator('.modal h2', { hasText: 'Password Reset' })).toBeVisible();
    const pw = (await page.locator('#temp-pw').innerText()).trim();
    expect(pw).toMatch(/^Temp@\d{4}x$/);
    await page.click('#details-ok');
    await logout(page);

    // the user logs in with the temporary password and must change it first
    await login(page, { email: NEW_USER.email, password: pw });
    await expect(page).toHaveURL(/profile\.html\?tab=password&forced=1/);
    await expect(page.locator('#forced-box')).toBeVisible();
    w.expectNone();
  });

  test('a Super Admin cannot be deactivated', async ({ page }) => {
    const w = watch(page);
    await login(page, 'superadmin');
    await page.goto('/modernization/users.html');
    const row = await findUser(page, 'rohan.kapoor@company.com');
    await expect(row).toContainText('Super Admin');
    await moreMenu(page, row, 'Deactivate User');
    await toast(page, 'A Super Admin cannot be deactivated or removed');
    await expect(page.locator('.modal')).toHaveCount(0);
    // the role cannot be changed either
    await row.locator('[data-edit]').click();
    await toast(page, 'A Super Admin role cannot be removed or changed');
    // and the server refuses the same (not only the page)
    const id = await page.evaluate(() => SS.api.get('/api/users?search=rohan.kapoor').then(r => r.items[0].userId));
    expect(await apiCall(page, 'post', `/api/users/${id}/status`, { active: false })).toBe('A Super Admin cannot be deactivated or removed');
    await page.reload();
    await expect((await findUser(page, 'rohan.kapoor@company.com')).locator('.badge')).toHaveText(/^active$/i);
    w.expectNone();
  });

  test('audit logs show the changes, with filters', async ({ page }) => {
    const w = watch(page);
    await login(page, 'superadmin');
    await page.goto('/modernization/audit-logs.html');
    await expect(page.locator('#log-table .table-foot')).toContainText('log entries');
    await expect(page.locator('#log-table tbody tr')).toHaveCount(10);   // 10 per page, newest first

    // Action filter (values from GET /api/audit-logs/filters)
    await page.selectOption('#f-action', 'User Created');
    await expect(page.locator('#log-table tbody')).toContainText(NEW_USER.name);
    const actions = await page.locator('#log-table tbody tr td:nth-child(3)').allInnerTexts();
    expect(actions.length).toBeGreaterThan(0);
    for (const a of actions) expect(a.trim().toLowerCase()).toBe('user created');

    // search text + Performed By
    await page.click('#btn-clear');
    await page.fill('#f-search', NEW_USER.name);
    await expect(page.locator('#log-table tbody')).toContainText('Role Changed');
    await expect(page.locator('#log-table tbody')).toContainText('Password Reset');
    await expect(page.locator('#log-table tbody')).toContainText('Account Deactivated');
    await page.selectOption('#f-user', { label: USERS.superadmin.name });
    await expect(page.locator('#log-table tbody')).toContainText('User Updated');
    await page.selectOption('#f-action', 'Account Activated');
    await expect(page.locator('#log-table tbody tr')).toHaveCount(1);
    await expect(page.locator('#log-table .table-foot')).toContainText('Showing 1-1 of 1 log entries');

    // server paging: page 2 of the full list
    await page.click('#btn-clear');
    await page.locator('#log-table .pager button[data-p="2"]').click();
    await expect(page.locator('#log-table .table-foot')).toContainText('Showing 11-');
    w.expectNone();
  });
});

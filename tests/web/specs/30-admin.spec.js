// Admin (Application Modernization): dashboard, register enterprise, classification (EMSI), application inventory,
// components + dependency links, digital twin, delete application, edit registration - every value from the API.
// The onboarding flow works on a NEW enterprise with a unique name, so it does not depend on (or disturb) other specs.
const { test, expect } = require('@playwright/test');
const { watch, login } = require('./helpers');

// names allow letters only in some fields: the unique part of a run is written with letters
const RUN = Date.now().toString().slice(-6).split('').map(d => 'abcdefghij'[Number(d)]).join('');
const Cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const ENT_NAME = 'Webtest Airlines ' + Cap(RUN);
const APP1 = 'Booking Portal ' + Cap(RUN);
const APP2 = 'Loyalty Engine ' + Cap(RUN);
const COMP_A = 'Booking DB ' + Cap(RUN);
const COMP_B = 'Fare API ' + Cap(RUN);

async function toast(page, text) {
  await expect(page.locator('.toast', { hasText: text }).first()).toBeVisible();
}

/** Calls the API from the page (as the logged-in user) and returns "ok" or the server's error message. */
async function apiCall(page, method, path, body) {
  return page.evaluate(async ([m, p, b]) => {
    try { await SS.api[m](p, b); return 'ok'; } catch (e) { return e.message; }
  }, [method, path, body]);
}

/** The code ("APP-011", "N-15") of an application / component of the loaded page, by name. */
async function codeOf(page, key, name) {
  return page.evaluate(([k, n]) => SS.EM.load(k).filter(x => x.name === n)[0].id, [key, name]);
}

async function fillApplication(page, v) {
  await page.fill('#a-name', v.name);
  await page.fill('#a-unit', 'Digital Sales');
  await page.fill('#a-owner', 'Web Team');
  await page.selectOption('#a-status', 'Active');
  await page.selectOption('#a-deployment', 'Public Cloud');
  await page.selectOption('#a-tech', v.tech || 'Java');
  await page.fill('#a-framework', v.framework || 'Java 8');
  await page.check('input[name="support"][value="Extended"]');
  await page.fill('#a-age', String(v.age));
  await page.check('input[name="doc"][value="Average"]');
  await page.check('input[name="complexity"][value="Medium"]');
  await page.fill('#a-loc', '250000');
  await page.check('input[name="crit"][value="High"]');
  await page.check('input[name="sensitive"][value="Yes"]');
  await page.fill('#a-security', '2');
  await page.check('input[name="downtime"][value="Low"]');
  await page.fill('#a-compliance', '1');
}

test.describe('Admin - read only', () => {
  test('dashboard lists the enterprises with the EMSI from the server', async ({ page }) => {
    const w = watch(page);
    await login(page, 'admin');
    await expect(page).toHaveURL(/modernization\/admin-dashboard\.html/);
    const counts = await page.evaluate(() => Promise.all([SS.api.get('/api/enterprises'), SS.api.get('/api/applications')])
      .then(r => ({ ents: r[0].length, classified: r[0].filter(e => e.classification).length, apps: r[1].length })));
    const kpi = page.locator('#kpis .stat-value');
    await expect(kpi.nth(0)).toHaveText(String(counts.ents));
    await expect(kpi.nth(1)).toHaveText(String(counts.classified));
    await expect(kpi.nth(2)).toHaveText(String(counts.ents - counts.classified));
    await expect(kpi.nth(3)).toHaveText(String(counts.apps));
    await expect(page.locator('#ent-count')).toHaveText(`${counts.ents} of ${counts.ents}`);

    const northwind = page.locator('#ent-table tbody tr', { hasText: 'Northwind Bank' });
    await expect(northwind).toContainText('77.87');
    await expect(northwind).toContainText(/strategic/i);
    await expect(northwind).toContainText('₹50,000');
    await expect(page.locator('#cat-donut svg')).toBeVisible();

    await page.fill('#f-search', 'fabrikam');
    await expect(page.locator('#ent-table tbody tr')).toHaveCount(1);
    await expect(page.locator('#ent-table tbody')).toContainText(/pending/i);
    await page.fill('#f-search', '');
    await page.selectOption('#f-cat', 'Strategic');
    await expect(page.locator('#ent-table tbody tr', { hasText: 'Northwind Bank' })).toHaveCount(1);

    // a row opens the enterprise page (registration, EMSI, inputs from the server)
    await northwind.click();
    await expect(page).toHaveURL(/enterprise\.html\?ent=ENT-001/);
    await expect(page.locator('#reg')).toContainText('ravi.menon@northwindbank.com');
    await expect(page.locator('#class-box')).toContainText('77.87');
    await expect(page.locator('#inputs')).toContainText('Java + .NET + COBOL');
    w.expectNone();
  });

  test('application inventory of a seeded enterprise; delete is refused when it has assessments', async ({ page }) => {
    const w = watch(page);
    await login(page, 'admin');
    await page.goto('/modernization/applications.html?ent=ENT-001');
    await expect(page.locator('#cat-strip')).toContainText('Strategic · ₹50,000/month');
    const row = page.locator('#app-table tbody tr', { hasText: 'Trade Finance Portal' });
    await expect(row).toContainText('APP-001');
    await expect(row).toContainText('14 yrs');

    await row.locator('[data-view]').click();
    await expect(page.locator('.modal')).toContainText('TD 95');
    await expect(page.locator('.modal')).toContainText('Direct dependencies');
    await page.locator('.modal-foot button', { hasText: 'Close' }).click();

    await row.locator('[data-del]').click();
    await expect(page.locator('.modal')).toContainText('dependency link(s) and components will also be removed');
    await page.click('#modal-ok');
    await toast(page, 'Trade Finance Portal has assessments or simulations, so it cannot be deleted (the history must stay).');
    await page.reload();
    await expect(page.locator('#app-table tbody tr', { hasText: 'Trade Finance Portal' })).toHaveCount(1);
    w.expectNone();
  });

  test('Architect: read-only inventory and digital twin', async ({ page }) => {
    const w = watch(page);
    await login(page, 'architect');
    await page.goto('/modernization/applications.html?ent=ENT-001');
    await expect(page.locator('#page-sub')).toHaveText('Read-only list. Choose an application to assess, then simulate.');
    await expect(page.locator('#btn-register')).toBeHidden();
    await expect(page.locator('#app-table [data-del]')).toHaveCount(0);
    const row = page.locator('#app-table tbody tr', { hasText: 'Trade Finance Portal' });
    await expect(row.locator('[data-assess]')).toHaveText('Re-assess');
    await expect(row.locator('[data-sim]')).toBeVisible();
    await expect(page.locator('#kpis')).toContainText('Submitted Plans');

    await page.goto('/modernization/digital-twin.html?ent=ENT-001&app=APP-001');
    await expect(page.locator('#detail h2')).toHaveText('Trade Finance Portal');
    await expect(page.locator('#btn-assess-node')).toBeVisible();
    w.expectNone();
  });
});

test.describe('Admin - onboarding a new enterprise', () => {
  test.describe.configure({ mode: 'serial' });
  let ent = '';   // ENT-00X of the new enterprise

  test('register an enterprise (+ a validation error)', async ({ page }) => {
    const w = watch(page);
    await login(page, 'admin');
    await page.click('#btn-register');
    await page.fill('#e-name', ENT_NAME);
    await page.selectOption('#e-industry', 'Other');
    await page.fill('#e-city', 'Pune');
    await page.fill('#e-contact', 'Meera Joshi');
    await page.fill('#e-email', 'meera.joshi@example.com');
    await page.fill('#e-phone', '12345');
    await page.click('#e-submit');
    const phone = page.locator('.modal .field', { has: page.locator('#e-phone') });
    await expect(phone.locator('.error-text')).toHaveText('10 digits starting with 6, 7, 8 or 9');
    // a duplicate name is caught while typing
    await page.fill('#e-name', 'northwind bank');
    await expect(page.locator('.modal .field', { has: page.locator('#e-name') }).locator('.error-text')).toHaveText('This enterprise is already registered');

    await page.fill('#e-name', ENT_NAME);
    await page.fill('#e-phone', '9811122233');
    await page.click('#e-submit');
    await toast(page, ENT_NAME + ' registered as ENT-');
    await page.waitForURL(/classification\.html\?ent=ENT-\d+/);
    ent = new URL(page.url()).searchParams.get('ent');
    await expect(page.locator('#form-title')).toHaveText('Portfolio Details - ' + ENT_NAME);

    // the server checks the same rules
    const dup = await apiCall(page, 'post', '/api/enterprises', { name: ENT_NAME, industry: 'Other', city: 'Pune', contact: 'Meera Joshi', email: 'meera.joshi@example.com', phone: '9811122233' });
    expect(dup).toBe('Enterprise Name: This enterprise is already registered');
    w.expectNone();
  });

  test('classification: an error, then a valid save shows the EMSI result', async ({ page }) => {
    const w = watch(page);
    await login(page, 'admin');
    await page.goto('/modernization/classification.html?ent=' + ent);
    await expect(page.locator('#result')).toContainText('Fill the form');

    await page.fill('#c-totalApps', '20000');
    await page.click('#btn-calc');
    await toast(page, 'EMSI not calculated - please fix the highlighted fields');
    const total = page.locator('#cls-form .field', { has: page.locator('#c-totalApps') });
    await expect(total.locator('.error-text')).toHaveText('Whole number from 1 to 10,000');

    await page.fill('#c-totalApps', '50');
    await page.fill('#c-deps', '40');
    await page.fill('#c-apis', '20');
    await page.fill('#c-loc', '250000');
    await page.fill('#c-dbs', '4');
    await page.fill('#c-storageGB', '500');
    await page.fill('#c-envs', '3');
    await page.selectOption('#c-cloud', 'Public Cloud');
    await page.fill('#c-units', '2');
    await page.fill('#c-users', '120');
    await page.check('input[name="tech"][value="Java"]');
    await page.check('input[name="tech"][value="PHP"]');
    await page.check('input[name="policy"][value="GDPR"]');
    await page.fill('#c-crit-low', '10');
    await page.fill('#c-crit-medium', '20');
    await page.fill('#c-crit-high', '15');
    await page.fill('#c-crit-critical', '4');
    await page.click('#btn-calc');
    const crit = page.locator('#cls-form .field', { has: page.locator('#c-crit-critical') });
    await expect(crit.locator('.error-text')).toHaveText('Low + Medium + High + Critical must equal Total applications');
    await page.fill('#c-crit-critical', '5');
    await expect(page.locator('#crit-sum')).toContainText(/matches/i);

    const put = page.waitForResponse(r => r.url().includes('/api/classifications/') && r.request().method() === 'PUT');
    await page.click('#btn-calc');
    expect((await put).status()).toBe(200);
    // the server result = the prototype formula (emdt-calc.js) for the same answers
    const expected = await page.evaluate(() => SS.EMC.emsi({ totalApps: 50, deps: 40, apis: 20, dbs: 4, storageGB: 500, envs: 3, units: 2, users: 120, loc: 250000,
      techs: ['Java', 'PHP'], policies: ['GDPR'], cloud: 'Public Cloud', crit: { low: 10, medium: 20, high: 15, critical: 5 } }));
    expect(expected.score).toBeCloseTo(40.6, 2);
    await expect(page.locator('#r-score')).toHaveText(expected.score.toFixed(2));
    await expect(page.locator('#r-category')).toHaveText(expected.category);
    await toast(page, 'EMSI ' + expected.score.toFixed(2) + ' - ' + expected.category + ' category');

    // stored: a fresh page load shows the saved answers and the result
    await page.reload();
    await expect(page.locator('#c-totalApps')).toHaveValue('50');
    await expect(page.locator('input[name="tech"][value="PHP"]')).toBeChecked();
    await expect(page.locator('#r-score')).toHaveText(expected.score.toFixed(2));
    await page.goto('/modernization/enterprise.html?ent=' + ent);
    await expect(page.locator('#status-badge')).toContainText(/classified/i);
    await expect(page.locator('#class-box')).toContainText(expected.category + ' Subscription Plan');
    w.expectNone();
  });

  test('register applications (+ errors)', async ({ page }) => {
    const w = watch(page);
    await login(page, 'admin');
    await page.goto('/modernization/applications.html?ent=' + ent);
    await expect(page.locator('#app-table tbody')).toContainText('No records found.');
    await page.click('#btn-register');
    await expect(page).toHaveURL(new RegExp('register-application\\.html\\?ent=' + ent));
    await expect(page.locator('#ent-label')).toHaveText('Enterprise: ' + ENT_NAME);

    await page.click('#btn-save');
    await toast(page, 'Please fix the highlighted fields');
    await expect(page.locator('#app-form .field', { has: page.locator('#a-name') }).locator('.error-text')).toHaveText('3-60 characters: letters, numbers, space & . -');
    await expect(page.locator('#app-form .field', { has: page.locator('#a-support') }).locator('.error-text')).toHaveText('Choose one');

    await fillApplication(page, { name: APP1, age: 55 });
    await page.click('#btn-save');
    await expect(page.locator('#app-form .field', { has: page.locator('#a-age') }).locator('.error-text')).toHaveText('Whole number from 0 to 50');
    await page.fill('#a-age', '12');
    await page.click('#btn-save');
    await toast(page, APP1 + ' registered as APP-');
    await page.waitForURL(new RegExp('applications\\.html\\?ent=' + ent));
    await expect(page.locator('#app-table tbody tr', { hasText: APP1 })).toContainText('12 yrs');

    // the server checks the same rules (age 0-50 like the database)
    const bad = await apiCall(page, 'post', '/api/applications', {
      enterpriseId: await page.evaluate(() => SS.EM.ent().enterpriseId), name: 'Another App', unit: 'Sales', owner: 'Team', status: 'Active', deployment: 'On-Premise',
      tech: 'Java', framework: 'Java 8', support: 'Supported', age: '55', docQuality: 'Good', complexity: 'Low', loc: '1000', criticality: 'Low', sensitive: 'No',
      securityIssues: '0', downtime: 'High', compliance: '0' });
    expect(bad).toContain('Age (years): Whole number from 0 to 50');

    // second application: "Save & Map Dependencies"
    await page.click('#btn-register');
    await fillApplication(page, { name: APP2, age: 3, tech: 'PHP', framework: 'PHP 7.2' });
    await page.click('#btn-save-continue');
    await toast(page, APP2 + ' registered as APP-');
    await page.waitForURL(new RegExp('dependencies\\.html\\?ent=' + ent));

    // edit registration of an application
    await page.goto('/modernization/applications.html?ent=' + ent);
    await page.locator('#app-table tbody tr', { hasText: APP2 }).locator('[data-edit]').click();
    await expect(page.locator('#page-title')).toHaveText('Edit Application');
    await expect(page.locator('#a-framework')).toHaveValue('PHP 7.2');
    await page.fill('#a-owner', 'Loyalty Team');
    await page.click('#btn-save');
    await page.click('#modal-ok');
    await toast(page, APP2 + ' updated');
    await page.waitForURL(new RegExp('applications\\.html\\?ent=' + ent));
    await expect(page.locator('#app-table tbody tr', { hasText: APP2 })).toContainText('Loyalty Team');
    w.expectNone();
  });

  test('components and dependency links (+ duplicate link error)', async ({ page }) => {
    const w = watch(page);
    await login(page, 'admin');
    await page.goto('/modernization/dependencies.html?ent=' + ent);
    await expect(page.locator('#kpis')).toContainText('Applications');
    await expect(page.locator('#node-table tbody')).toContainText('No records found.');

    // components
    for (const [type, name] of [['Database', COMP_A], ['API', COMP_B]]) {
      await page.click('#btn-add-node');
      await page.click('#n-submit');
      await expect(page.locator('.modal .field', { has: page.locator('#n-type') }).locator('.error-text')).toHaveText('Select a type');
      await page.selectOption('#n-type', type);
      await page.selectOption('#n-app', { label: APP1 });
      await page.fill('#n-name', name);
      await page.click('#n-submit');
      await toast(page, type + ' ' + name + ' added');
      await expect(page.locator('#node-table tbody')).toContainText(name);
    }

    const app1 = await codeOf(page, 'apps', APP1), app2 = await codeOf(page, 'apps', APP2), compA = await codeOf(page, 'nodes', COMP_A);

    // link APP2 -> COMP_A
    await page.click('#btn-add-link');
    await page.selectOption('#l-source', app2);
    await page.selectOption('#l-target', compA);
    await expect(page.locator('#l-type')).toHaveValue('Database');
    await page.check('input[name="lcrit"][value="High"]');
    await page.fill('#l-desc', 'Reads the bookings');
    await page.click('#l-submit');
    await toast(page, 'Dependency DEP-');
    await expect(page.locator('.modal')).toHaveCount(0);
    const linkRow = page.locator('#link-table tbody tr', { hasText: COMP_A });
    await expect(linkRow).toContainText(APP2);
    const dep = (await linkRow.locator('.mono').innerText()).trim();

    // the same link again: refused
    await page.click('#btn-add-link');
    await page.selectOption('#l-source', app2);
    await page.selectOption('#l-target', compA);
    await page.check('input[name="lcrit"][value="Low"]');
    await page.click('#l-submit');
    await expect(page.locator('.modal .field', { has: page.locator('#l-target') }).locator('.error-text')).toHaveText('This link already exists');
    await page.locator('.modal-foot button', { hasText: 'Cancel' }).click();
    // ... by the server too
    const entId = await page.evaluate(() => SS.EM.ent().enterpriseId);
    expect(await apiCall(page, 'post', '/api/dependencies', { enterpriseId: entId, source: app2, target: compA, criticality: 'Low' })).toBe('Target: This link already exists');
    // a component cannot depend on its own parent application (server rule)
    expect(await apiCall(page, 'post', '/api/dependencies', { enterpriseId: entId, source: compA, target: app1, criticality: 'Low' }))
      .toBe('Target: A component cannot depend on its own parent application');

    // edit the link
    await linkRow.locator('[data-edit-link]').click();
    await expect(page.locator('.modal h2')).toHaveText('Edit Dependency ' + dep);
    await page.check('input[name="lcrit"][value="Critical"]');
    await page.click('#l-submit');
    await toast(page, 'Dependency ' + dep + ' updated');
    await expect(linkRow).toContainText(/critical/i);
    // Dependency Impact of APP2: Database (3) x Critical (4) = 12 points -> 100 x (1 - e^(-12/20)) = 45
    await expect(page.locator('#result-table tbody tr', { hasText: APP2 })).toContainText('45');

    // a component that is used by a link cannot be deleted; an unused one can
    await page.locator('#node-table tbody tr', { hasText: COMP_A }).locator('[data-del-node]').click();
    await toast(page, 'Remove the 1 link(s) using this component first');
    await page.locator('#node-table tbody tr', { hasText: COMP_B }).locator('[data-del-node]').click();
    await page.click('#modal-ok');
    await toast(page, 'Component deleted');
    await expect(page.locator('#node-table tbody')).not.toContainText(COMP_B);

    // an extra link APP2 -> APP1, then delete it
    await page.click('#btn-add-link');
    await page.selectOption('#l-source', app2);
    await page.selectOption('#l-target', app1);
    await page.check('input[name="lcrit"][value="Medium"]');
    await page.click('#l-submit');
    await toast(page, 'saved');
    // the row whose TARGET is the application APP1 itself (the COMP_A row shows "Database · APP1" in that cell)
    const extra = page.locator('#link-table tbody tr', { has: page.locator('td:nth-child(3) b', { hasText: new RegExp('^' + APP1 + '$') }) });
    await expect(extra).toHaveCount(1);
    await extra.locator('[data-del-link]').click();
    await page.click('#modal-ok');
    await toast(page, 'Dependency deleted');
    await expect(extra).toHaveCount(0);

    // fresh page load: what the database has
    await page.reload();
    await expect(page.locator('#link-table tbody tr')).toHaveCount(1);
    await expect(page.locator('#node-table tbody tr')).toHaveCount(1);
    w.expectNone();
  });

  test('digital twin opens with the new landscape', async ({ page }) => {
    const w = watch(page);
    await login(page, 'admin');
    await page.goto('/modernization/digital-twin.html?ent=' + ent);
    await expect(page.locator('#twin-svg .g-node')).toHaveCount(3);   // 2 applications + 1 component
    await expect(page.locator('#detail')).toContainText('Landscape Summary');
    await page.locator('#twin-svg .g-node', { hasText: 'Loyalty Engine' }).click();
    await expect(page.locator('#detail h2')).toHaveText(APP2);
    await expect(page.locator('#detail')).toContainText('45 / 100');
    await expect(page.locator('#detail')).toContainText(COMP_A);
    await page.selectOption('#f-type', 'Database');
    await expect(page.locator('#twin-svg .g-node.dim')).toHaveCount(2);
    w.expectNone();
  });

  test('delete an application (its components and links go too)', async ({ page }) => {
    const w = watch(page);
    await login(page, 'admin');
    await page.goto('/modernization/applications.html?ent=' + ent);
    const row = page.locator('#app-table tbody tr', { hasText: APP1 });
    await row.locator('[data-del]').click();
    await expect(page.locator('.modal')).toContainText('Its 1 dependency link(s) and components will also be removed.');
    await page.click('#modal-ok');
    await toast(page, APP1 + ' deleted');
    await expect(page.locator('#app-table tbody tr', { hasText: APP1 })).toHaveCount(0);
    await expect(page.locator('#kpis .stat-value').nth(0)).toHaveText('1');
    await expect(page.locator('#kpis .stat-value').nth(3)).toHaveText('0');   // the link to its database is gone
    await page.goto('/modernization/dependencies.html?ent=' + ent);
    await expect(page.locator('#node-table tbody')).toContainText('No records found.');
    w.expectNone();
  });

  test('edit registration', async ({ page }) => {
    const w = watch(page);
    await login(page, 'admin');
    await page.goto('/modernization/enterprise.html?ent=' + ent);
    await expect(page.locator('#e-title')).toHaveText(ENT_NAME);
    await page.click('#btn-edit-info');
    await page.fill('#x-city', 'P1');
    await page.click('#x-save');
    await expect(page.locator('.modal .field', { has: page.locator('#x-city') }).locator('.error-text')).toHaveText('Letters only, 3-50 characters');
    await page.fill('#x-city', 'Nagpur');
    await page.fill('#x-phone', '9822233344');
    await page.click('#x-save');
    await toast(page, 'Registration details saved');
    await expect(page.locator('#reg')).toContainText('Nagpur');
    await page.reload();
    await expect(page.locator('#reg')).toContainText('9822233344');
    // the server checks the same rules
    const id = await page.evaluate(() => SS.EM.ent().enterpriseId);
    expect(await apiCall(page, 'put', '/api/enterprises/' + id, { city: 'Nagpur', contact: 'Meera Joshi', email: 'bad', phone: '9822233344' }))
      .toBe('Contact Email: Enter a valid email');
    w.expectNone();
  });
});

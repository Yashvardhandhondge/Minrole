// Executive pages (modernization/executive-dashboard, review-plan) against the REAL API.
// Independent of the other spec files: the Architect's part (simulations + submitted plans with unique names) is made
// through the API in beforeAll, so it passes on a fresh database and after the 10-/20-/30-/40- specs.
const { test, expect, request } = require('@playwright/test');
const { USERS, watch, login, settle } = require('./helpers');

const BASE = process.env.BASE_URL || 'http://localhost:5080';
const RUN = Date.now().toString(36).slice(-5);

/** A small API client logged in as one of the seeded users. */
async function apiAs(who) {
  const ctx = await request.newContext({ baseURL: BASE });
  const r = await ctx.post('/api/auth/login', { data: { email: USERS[who].email, password: USERS[who].password } });
  expect(r.ok(), 'API login ' + who).toBeTruthy();
  const headers = { Authorization: 'Bearer ' + (await r.json()).token };
  async function call(method, path, data) {
    const res = await ctx.fetch(path, { method, headers, data });
    const body = res.status() === 204 ? null : await res.json();
    if (!res.ok()) throw new Error(`${method} ${path} -> ${res.status()} ${body && body.detail}`);
    return body;
  }
  return { get: p => call('GET', p), post: (p, d) => call('POST', p, d || {}), dispose: () => ctx.dispose() };
}

const lakh = n => '₹' + Number(n).toFixed(2) + ' lakh';

test.describe('Executive', () => {
  let architect, executive;
  const plan = {};   // toReject, toApprove, race, draft: plans made by the Architect for these tests

  test.beforeAll(async () => {
    architect = await apiAs('architect');
    executive = await apiAs('executive');
    const apps = await architect.get('/api/applications');
    let app = apps.find(a => a.assessed);
    if (!app) { app = apps[0]; await architect.post('/api/assessments', { applicationId: app.applicationId }); }
    const make = async (key, strategy, submit) => {
      const sim = await architect.post('/api/simulations', { applicationId: app.applicationId, strategy });
      plan[key] = await architect.post('/api/plans', { simulationId: sim.simulationId, name: `Spec Exec ${key} ${RUN}`, notes: 'Notes for ' + key + '.', submit });
    };
    await make('toReject', 'Rebuild', true);
    await make('toApprove', 'Rehost', true);
    await make('race', 'Replatform', true);
    await make('draft', 'Refactor', false);
  });
  test.afterAll(async () => { await architect.dispose(); await executive.dispose(); });

  test('approvals dashboard: submitted plans from the database, filters, no drafts', async ({ page }) => {
    const w = watch(page);
    await login(page, 'executive');
    await expect(page).toHaveURL(/modernization\/executive-dashboard\.html/);
    await settle(page);
    const plans = await executive.get('/api/plans');
    expect(plans.some(p => p.status === 'Draft')).toBeFalsy();   // the server never gives the Executive a Draft
    const n = st => String(plans.filter(p => p.status === st).length);
    await expect(page.locator('[data-kpi="Submitted"] .stat-value')).toHaveText(n('Submitted'));
    await expect(page.locator('[data-kpi="Approved"] .stat-value')).toHaveText(n('Approved'));
    await expect(page.locator('[data-kpi="Rejected"] .stat-value')).toHaveText(n('Rejected'));
    await expect(page.locator('#showing')).toHaveText(`Showing: Submitted plans (${n('Submitted')})`);

    // our submitted plan is listed with the numbers of its simulation snapshot; the draft is not
    await page.selectOption('#f-status', '');
    await page.click('#btn-apply');
    await expect(page.locator('#showing')).toHaveText(`Showing: All plans (${plans.length})`);
    const p = plan.toApprove;
    const rows = page.locator('#plans-table');
    await page.selectOption('#f-status', 'Submitted');
    await page.selectOption('#f-risk', p.snapshot.mrLevel);
    await page.selectOption('#f-ent', p.ent);
    await page.click('#btn-apply');
    const row = rows.locator('tbody tr', { hasText: p.id });
    await expect(row).toContainText(p.name);
    await expect(row).toContainText(p.entName);
    await expect(row).toContainText(p.snapshot.mr + ' ' + p.snapshot.mrLevel);
    await expect(row).toContainText(p.snapshot.effort + ' wk');
    await expect(row).toContainText(lakh(p.snapshot.cost));
    await expect(row).toContainText('Amanjeet Sharma');
    await expect(row.getByText('Review')).toBeVisible();
    await expect(page.getByText(plan.draft.name)).toHaveCount(0);
    await page.click('#btn-clear');
    await expect(page.locator('#f-status')).toHaveValue('Submitted');
    await expect(page.locator('#showing')).toHaveText(`Showing: Submitted plans (${n('Submitted')})`);
    w.expectNone();
  });

  test('open a submitted plan, reject without a reason (error), reject with a reason', async ({ page }) => {
    const w = watch(page);
    const p = plan.toReject;
    await login(page, 'executive');
    await page.locator('#plans-table tbody tr', { hasText: p.id }).getByText('Review').click();
    await expect(page).toHaveURL(new RegExp('review-plan\\.html\\?id=' + p.id));
    await settle(page);

    // what the Executive sees = the stored plan + its simulation snapshot
    await expect(page.locator('#page-title')).toHaveText(p.name);
    await expect(page.locator('#plan-id')).toHaveText(`${p.id} · from ${p.sim}`);
    await expect(page.locator('#status-badge')).toHaveText('Submitted');
    const ro = label => page.locator('#summary .ro', { hasText: label }).locator('b');
    await expect(ro('Technical Debt')).toHaveText(String(p.snapshot.td));
    await expect(ro('Governance Risk')).toHaveText(String(p.snapshot.gr));
    await expect(ro('Dependency Impact')).toHaveText(String(p.snapshot.di));
    await expect(ro('Modernization Risk')).toHaveText(p.snapshot.mr + ' · ' + p.snapshot.mrLevel);
    await expect(ro('Estimated Effort')).toHaveText(p.snapshot.effort + ' weeks');
    await expect(ro('Estimated Cost')).toHaveText(lakh(p.snapshot.cost));
    await expect(page.locator('#details')).toContainText('Amanjeet Sharma (Architect)');
    await expect(page.locator('#details')).toContainText(p.submitted);
    await expect(page.locator('#notes')).toHaveText('Notes for toReject.');
    await expect(page.locator('#phases tbody tr')).toHaveCount(5);
    await expect(page.locator('#phases tbody tr').last()).toContainText(String(p.snapshot.effort));
    await expect(page.locator('#affected tbody tr')).toHaveCount(Math.max(1, p.affected.length));
    // the "View Breakdown (calculation snapshot)" panel was removed from the Executive's page (faculty change)
    await expect(page.locator('details.snapshot')).toHaveCount(0);
    await expect(page.locator('#page')).not.toContainText('View Breakdown');

    // Reject without a reason -> error under the comment box, nothing sent
    const noteError = page.locator('.field:has(#note) .error-text');
    await page.click('#btn-reject');
    await expect(noteError).toHaveText('Please give a reason (at least 5 characters) to reject');
    await page.fill('#note', 'No');
    await page.click('#btn-reject');
    await expect(noteError).toHaveText('Please give a reason (at least 5 characters) to reject');
    await expect(page.locator('.modal')).toHaveCount(0);
    expect((await executive.get('/api/plans')).find(x => x.id === p.id).status).toBe('Submitted');

    // Reject with a reason (confirm dialog) -> final
    await page.fill('#note', 'Too costly for this quarter.');
    await page.click('#btn-reject');
    await expect(page.locator('.modal')).toContainText('This decision cannot be changed later.');
    await page.click('#modal-ok');
    await expect(page.locator('.toast', { hasText: p.id + ' rejected' })).toBeVisible();
    await expect(page.locator('#status-badge')).toHaveText('Rejected');
    await expect(page.locator('#decision-card')).toBeHidden();
    await expect(page.locator('#details')).toContainText('Too costly for this quarter.');
    const stored = (await executive.get('/api/plans')).find(x => x.id === p.id);
    expect([stored.status, stored.execComment, stored.decidedBy]).toEqual(['Rejected', 'Too costly for this quarter.', 'Shivanand Kumatekar']);
    w.expectNone();
  });

  test('approve another plan (comment optional -> "Approved.")', async ({ page }) => {
    const w = watch(page);
    const p = plan.toApprove;
    await login(page, 'executive');
    await page.goto('/modernization/review-plan.html?id=' + p.id);
    await settle(page);
    await expect(page.locator('#decision-card')).toBeVisible();
    await page.click('#btn-approve');
    await expect(page.locator('.modal')).toContainText('Approve ' + p.name);
    await expect(page.locator('.modal')).toContainText(lakh(p.snapshot.cost) + ', ' + p.snapshot.effort + ' weeks');
    await page.click('#modal-ok');
    await expect(page.locator('.toast', { hasText: p.id + ' approved' })).toBeVisible();
    await expect(page.locator('#status-badge')).toHaveText('Approved');
    await expect(page.locator('#decision-card')).toBeHidden();
    await expect(page.locator('#details')).toContainText('Approved.');
    const stored = (await executive.get('/api/plans')).find(x => x.id === p.id);
    expect([stored.status, stored.execComment]).toEqual(['Approved', 'Approved.']);
    w.expectNone();
  });

  test('decided plans are read-only; decision history; a decision made elsewhere is shown', async ({ page }) => {
    const w = watch(page);
    await login(page, 'executive');

    // a decided plan: no decision box; the server refuses a second decision
    await page.goto('/modernization/review-plan.html?id=' + plan.toReject.id);
    await settle(page);
    await expect(page.locator('#status-badge')).toHaveText('Rejected');
    await expect(page.locator('#decision-card')).toBeHidden();
    await expect(executive.post(`/api/plans/${plan.toReject.planId}/decision`, { decision: 'Approve', comment: '' }))
      .rejects.toThrow(/already rejected\. The decision cannot be changed/);

    // decision history: the Approved / Rejected cards list the decided plans with "View"
    await page.goto('/modernization/executive-dashboard.html');
    await settle(page);
    await page.click('[data-kpi="Rejected"]');
    await expect(page.locator('#showing')).toContainText('Showing: Rejected plans');
    let row = page.locator('#plans-table tbody tr', { hasText: plan.toReject.id });
    await expect(row.locator('.badge').last()).toHaveText('Rejected');
    await expect(row.getByText('View')).toBeVisible();
    await page.click('[data-kpi="Approved"]');
    row = page.locator('#plans-table tbody tr', { hasText: plan.toApprove.id });
    await expect(row.locator('.badge').last()).toHaveText('Approved');
    await row.getByText('View').click();
    await settle(page);
    await expect(page.locator('#status-badge')).toHaveText('Approved');
    await expect(page.locator('#decision-card')).toBeHidden();

    // another Executive decides the plan while this page is open -> the click shows the message and the latest state
    await page.goto('/modernization/review-plan.html?id=' + plan.race.id);
    await settle(page);
    await expect(page.locator('#decision-card')).toBeVisible();
    await executive.post(`/api/plans/${plan.race.planId}/decision`, { decision: 'Reject', comment: 'Decided in another window.' });
    await page.click('#btn-approve');
    await page.click('#modal-ok');
    await expect(page.locator('.toast', { hasText: 'was already rejected. The decision cannot be changed.' })).toBeVisible();
    await expect(page.locator('#status-badge')).toHaveText('Rejected');
    await expect(page.locator('#decision-card')).toBeHidden();
    await expect(page.locator('#details')).toContainText('Decided in another window.');

    // a Draft is never shown: the page falls back to a submitted / decided plan
    await page.goto('/modernization/review-plan.html?id=' + plan.draft.id);
    await settle(page);
    await expect(page.locator('.toast', { hasText: 'Plan not found - showing' })).toBeVisible();
    await expect(page.locator('#page-title')).not.toHaveText(plan.draft.name);

    // the Architect sees the decision and the comment in the plans list
    const arch = await architect.get('/api/plans');
    expect(arch.find(x => x.id === plan.toReject.id).execComment).toBe('Too costly for this quarter.');
    w.expectNone();
  });

  test('an Executive cannot open an Architect page', async ({ page }) => {
    const w = watch(page);
    await login(page, 'executive');
    for (const p of ['architect-dashboard.html', 'simulation.html', 'create-plan.html', 'plans.html', 'assessments.html']) {
      await page.goto('/modernization/' + p);
      await page.waitForURL(/executive-dashboard\.html/);
      await settle(page);
      await expect(page.locator('.toast', { hasText: 'You do not have access to that page.' }).first()).toBeVisible();
    }
    // the API refuses too (403), whatever the browser does
    const status = await page.evaluate(() => SS.api.get('/api/simulations').then(() => 200, e => e.status));
    expect(status).toBe(403);
    const write = await page.evaluate(() => SS.api.post('/api/assessments', { applicationId: 1 }).then(() => 200, e => e.status));
    expect(write).toBe(403);
    w.expectNone();
  });
});

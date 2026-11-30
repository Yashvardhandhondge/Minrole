// Architect pages (modernization/architect-dashboard, applications (architect view), assessments, simulation,
// create-plan, plans) against the REAL API: every value on screen is compared with what the server returns.
// Independent of the other spec files: it finds (or makes) its own unassessed application, simulations and plans,
// with unique names, so it passes on a fresh database and after the 10-/20-/30- specs.
const { test, expect, request } = require('@playwright/test');
const { USERS, watch, login, settle } = require('./helpers');

const BASE = process.env.BASE_URL || 'http://localhost:5080';
const RUN = Date.now().toString(36).slice(-5);   // unique names per run
const STRATEGIES = ['Rehost', 'Replatform', 'Refactor', 'Rebuild'];

/** A small API client logged in as one of the seeded users (for test set-up and for checking what the server stored). */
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
  return {
    get: p => call('GET', p), post: (p, d) => call('POST', p, d || {}), put: (p, d) => call('PUT', p, d), del: p => call('DELETE', p),
    dispose: () => ctx.dispose(),
  };
}

/** "₹12.68 lakh" exactly like C.lakh */
const lakh = n => '₹' + Number(n).toFixed(2) + ' lakh';

/** An application that is assessed (runs an assessment through the API when none is). */
async function assessedApp(api) {
  const apps = await api.get('/api/applications');
  let app = apps.find(a => a.assessed);
  if (!app) {
    app = apps[0];
    await api.post('/api/assessments', { applicationId: app.applicationId });
  }
  return app;
}

/** A simulation without a plan, made through the API (for the plan tests). */
async function freshSimulation(api, strategy) {
  const app = await assessedApp(api);
  return api.post('/api/simulations', { applicationId: app.applicationId, strategy: strategy || 'Replatform' });
}

test.describe('Architect', () => {
  let api;
  test.beforeAll(async () => { api = await apiAs('architect'); });
  test.afterAll(async () => { await api.dispose(); });

  test('dashboard shows the database numbers', async ({ page }) => {
    const w = watch(page);
    await login(page, 'architect');
    await expect(page).toHaveURL(/modernization\/architect-dashboard\.html/);
    await settle(page);

    const [ents, apps, asms, plans, me] = await Promise.all([api.get('/api/enterprises'), api.get('/api/applications'),
      api.get('/api/assessments'), api.get('/api/plans'), api.get('/api/auth/me')]);
    const assessedCount = apps.filter(a => asms.some(x => x.app === a.id)).length;
    const kpi = label => page.locator('#kpis .stat', { hasText: label }).locator('.stat-value');
    await expect(kpi('Enterprises')).toHaveText(String(ents.length));
    await expect(kpi(/^Applications/)).toHaveText(String(apps.length));
    await expect(kpi('Assessed Applications')).toHaveText(String(assessedCount));
    await expect(kpi('Submitted Plans')).toHaveText(String(plans.filter(p => p.status === 'Submitted').length));

    // one row per enterprise with its EMSI category from the server
    await expect(page.locator('#ent-table tbody tr')).toHaveCount(ents.length);
    for (const e of ents) {
      const row = page.locator('#ent-table tbody tr', { hasText: e.name });
      await expect(row).toContainText(e.emsi ? 'EMSI ' + e.emsi.score.toFixed(2) : 'Not classified');
    }
    // recent assessments / simulations (newest first) and "My Plans" (created by this Architect)
    if (asms.length) await expect(page.locator('#assess-table tbody tr').first()).toContainText(asms[0].appName);
    const mine = plans.filter(p => p.createdById === me.userId);
    await expect(page.locator('#plan-table tbody tr')).toHaveCount(Math.max(1, Math.min(5, mine.length)));
    if (mine.length) await expect(page.locator('#plan-table tbody tr').first()).toContainText(mine[0].id);

    // clicking an enterprise opens its Application Inventory
    await page.locator('#ent-table tbody tr', { hasText: ents[0].name }).getByText('Open Applications').click();
    await expect(page).toHaveURL(new RegExp('applications\\.html\\?ent=' + ents[0].id));
    w.expectNone();
  });

  test('applications list -> assess an unassessed application, then re-assess', async ({ page }) => {
    const w = watch(page);
    let app = (await api.get('/api/applications')).find(a => !a.assessed);
    if (!app) {
      // every application is assessed (other specs): the Admin registers a new one for this test
      const admin = await apiAs('admin');
      app = await admin.post('/api/applications', {
        enterpriseId: 1, name: 'Spec Arch App ' + RUN, unit: 'Operations', owner: 'Spec Team', status: 'Active', deployment: 'On-Premise',
        tech: 'Java', framework: 'Spring 4', support: 'Extended', age: '9', docQuality: 'Average', complexity: 'Medium', loc: '250000',
        criticality: 'High', sensitive: 'Yes', securityIssues: '3', downtime: 'Medium', compliance: '2',
      });
      await admin.dispose();
    }

    await login(page, 'architect');
    await page.goto('/modernization/applications.html?ent=' + app.ent);
    await settle(page);
    await page.fill('#f-search', app.name);
    const link = page.locator(`a[data-assess="${app.id}"]`);
    await expect(link).toHaveText('Assess');
    await link.click();
    await expect(page).toHaveURL(new RegExp('assessments\\.html\\?app=' + app.id));
    await settle(page);

    // not assessed yet
    await expect(page.locator('#status-badge')).toHaveText('Not Assessed');
    await expect(page.locator('#run-label')).toHaveText('Run Assessment');
    await expect(page.locator('#td-score')).toHaveText('-');
    await expect(page.locator('#btn-continue')).toHaveClass(/disabled/);
    await expect(page.locator('#summary')).toContainText(app.name);

    // Run Assessment -> the server calculates and stores TD / GR / DI; the page shows the stored values
    const runAssessment = async () => {
      const [res] = await Promise.all([
        page.waitForResponse(r => r.url().endsWith('/api/assessments') && r.request().method() === 'POST'), page.click('#btn-run')]);
      expect(res.status()).toBe(200);
      return res.json();
    };
    const posted = await runAssessment();
    let stored = await api.get('/api/assessments?applicationId=' + app.applicationId);
    expect(stored.length).toBe(1);
    const first = stored[0];
    expect(first.id).toBe(posted.id);
    await expect(page.locator('.toast', { hasText: first.id })).toHaveText(`Assessment ${first.id} saved: TD ${first.td}, GR ${first.gr}`);
    await expect(page.locator('#status-badge')).toHaveText('Assessed');
    await expect(page.locator('#run-label')).toHaveText('Recalculate Assessment');
    await expect(page.locator('#td-score')).toHaveText(String(first.td));
    await expect(page.locator('#gr-score')).toHaveText(String(first.gr));
    await expect(page.locator('#td-badge')).toHaveText(first.tdLevel);
    await expect(page.locator('#gr-badge')).toHaveText(first.grLevel);
    // the factor tables are the server's factors (+ total)
    await expect(page.locator('#td-factors tr')).toHaveCount(first.tdFactors.length + 1);
    for (const f of first.tdFactors) await expect(page.locator('#td-factors tr', { hasText: f.name })).toContainText('+' + f.points);
    for (const f of first.grFactors) await expect(page.locator('#gr-factors tr', { hasText: f.name })).toContainText('+' + f.points);
    await expect(page.locator('#asm-date')).toContainText('Assessed on ' + first.date + ' by Amanjeet Sharma');
    await expect(page.locator('#history tbody tr')).toHaveCount(1);
    await expect(page.locator('#btn-continue')).not.toHaveClass(/disabled/);
    await expect(page.locator('#btn-continue')).toHaveAttribute('href', 'simulation.html?app=' + app.id);

    // the server used the prototype formulas (emdt-calc.js on the same data gives the same numbers)
    const calc = await page.evaluate(code => {
      const r = SS.EMC.assess(SS.EM.load('apps').find(a => a.id === code));
      return { td: r.td, gr: r.gr };
    }, app.id);
    expect(calc).toEqual({ td: first.td, gr: first.gr });

    // Recalculate -> a second assessment in the history
    const again = await runAssessment();
    stored = await api.get('/api/assessments?applicationId=' + app.applicationId);
    expect(stored.length).toBe(2);
    expect(stored[0].id).toBe(again.id);
    await expect(page.locator('.toast', { hasText: `Assessment ${stored[0].id} saved` })).toBeVisible();
    await expect(page.locator('#history tbody tr')).toHaveCount(2);
    await expect(page.locator('#history tbody tr').first()).toContainText(stored[0].id);

    // the application list now says Re-assess
    await page.goto('/modernization/applications.html?ent=' + app.ent);
    await settle(page);
    await page.fill('#f-search', app.name);
    await expect(page.locator(`a[data-assess="${app.id}"]`)).toHaveText('Re-assess');
    w.expectNone();
  });

  test('simulate every strategy for one application (server numbers), then discard one', async ({ page }) => {
    const w = watch(page);
    const app = await assessedApp(api);
    await login(page, 'architect');
    await page.goto('/modernization/simulation.html?app=' + app.id);
    await settle(page);
    await expect(page.locator('#s-app')).toHaveValue(app.id);
    const asm = (await api.get('/api/assessments?applicationId=' + app.applicationId))[0];
    await expect(page.locator('#app-summary')).toContainText(asm.td + ' · ' + asm.tdLevel);

    const made = [];
    for (const strategy of STRATEGIES) {
      await page.check(`input[name="strategy"][value="${strategy}"]`);
      const [res] = await Promise.all([
        page.waitForResponse(r => r.url().endsWith('/api/simulations') && r.request().method() === 'POST'), page.click('#btn-run')]);
      expect(res.status()).toBe(200);
      const id = (await res.json()).id;
      expect(made).not.toContain(id);
      const toast = page.locator('.toast', { hasText: id });
      const sim = (await api.get('/api/simulations')).find(s => s.id === id);
      expect(sim.strategy).toBe(strategy);
      expect(sim.app).toBe(app.id);
      expect(sim.plan).toBeNull();
      await expect(toast).toContainText(`Simulation ${id} complete: ${sim.mrLevel} risk`);
      await expect(page.locator('#result')).toBeVisible();
      await expect(page.locator('#r-id')).toHaveText(`${id} · ${sim.appName} · ${strategy}`);
      const metric = label => page.locator('#metrics .stat', { hasText: label }).locator('.stat-value');
      await expect(metric('Dependency Impact')).toHaveText(String(sim.di));
      await expect(metric('Strategy Risk')).toHaveText(String(sim.sr));
      await expect(metric('Modernization Risk')).toHaveText(String(sim.mr));
      await expect(metric('Estimated Effort')).toHaveText(sim.effort + ' weeks');
      await expect(metric('Estimated Cost')).toHaveText(lakh(sim.cost));
      await expect(page.locator('#metrics .stat', { hasText: 'Modernization Risk' }).locator('.badge')).toHaveText(sim.mrLevel);
      await expect(page.locator('#reco')).toContainText(sim.recommendation);
      await expect(page.locator('#impact-graph g.impact')).toHaveCount(sim.affected.length);
      await expect(page.locator('#btn-create-plan')).toHaveAttribute('href', 'create-plan.html?sim=' + id);
      // the simulation uses the latest assessment's TD / GR / DI (decision 18)
      expect([sim.td, sim.gr, sim.di]).toEqual([asm.td, asm.gr, asm.di]);
      expect(sim.mr).toBe(Math.round(asm.td * 0.30 + asm.gr * 0.25 + asm.di * 0.25 + sim.sr * 0.20));
      made.push(id);
    }
    // the history (newest first) has the 4 new simulations, each with "Create Plan"
    for (const id of made) {
      const row = page.locator('#history tbody tr', { hasText: id });
      await expect(row).toHaveCount(1);
      await expect(row.getByText('Create Plan')).toBeVisible();
    }
    const risks = await api.get('/api/simulations').then(all => all.filter(s => made.includes(s.id)).map(s => s.sr).sort((a, b) => a - b));
    expect(risks).toEqual([25, 50, 75, 100]);

    // Discard / Modify removes the simulation that was just run
    const last = made[made.length - 1];
    await page.click('#btn-discard');
    await expect(page.locator('.toast', { hasText: 'Change the application or strategy and run again' })).toBeVisible();
    await expect(page.locator('#result')).toBeHidden();
    await expect(page.locator('#history tbody tr', { hasText: last })).toHaveCount(0);
    expect((await api.get('/api/simulations')).some(s => s.id === last)).toBeFalsy();
    w.expectNone();
  });

  test('create a plan as Draft (name errors), edit the draft, submit it (read-only), plans list', async ({ page }) => {
    const w = watch(page);
    const sim = await freshSimulation(api, 'Replatform');
    const others = await api.get('/api/plans');
    const name = 'Spec Architect Plan ' + RUN;

    await login(page, 'architect');
    await page.goto('/modernization/create-plan.html?sim=' + sim.id);
    await settle(page);
    await expect(page.locator('#crumb-last')).toHaveText('Create Plan');
    await expect(page.locator('#p-name')).toHaveValue(`${sim.appName} ${sim.strategy} Plan`);
    await expect(page.locator('#summary')).toContainText(sim.effort + ' weeks');
    await expect(page.locator('#summary')).toContainText(lakh(sim.cost));
    await expect(page.locator('#source-sim')).toHaveText(`Source simulation: ${sim.id} (${sim.date})`);
    // phases preview = the server's phases for this simulation; they add up to the effort
    await expect(page.locator('#phase-check')).toHaveText(`${sim.effort} = ${sim.effort} weeks`);
    for (const p of sim.phases) await expect(page.locator('#phases tr', { hasText: p.name })).toContainText(String(p.weeks));

    // name errors (client, same messages as the prototype; nothing is sent)
    const nameError = page.locator('.field:has(#p-name) .error-text');
    await page.fill('#p-name', 'Abc');
    await page.click('#btn-draft');
    await expect(nameError).toHaveText('Plan name must be 5-80 characters');
    await page.fill('#p-name', others[0].name.toUpperCase());
    await page.click('#btn-draft');
    await expect(nameError).toHaveText('A plan with this name already exists');

    // a plan created by someone else AFTER the page was loaded: the SERVER refuses the duplicate name
    const race = await freshSimulation(api, 'Rehost');
    const taken = 'Spec Taken Name ' + RUN;
    await api.post('/api/plans', { simulationId: race.simulationId, name: taken, notes: '', submit: false });
    await page.fill('#p-name', taken);
    await page.click('#btn-draft');
    await expect(nameError).toHaveText('A plan with this name already exists');
    await expect(page).toHaveURL(/create-plan\.html\?sim=/);

    // Save as Draft
    await page.fill('#p-name', name);
    await page.fill('#p-notes', 'Created by the architect spec.');
    await expect(page.locator('#notes-count')).toHaveText('30/500');
    await page.click('#btn-draft');
    await expect(page.locator('.toast', { hasText: /PLAN-\d+ saved as draft/ })).toBeVisible();
    await page.waitForURL(/plans\.html/);
    await settle(page);
    let plan = (await api.get('/api/plans')).find(p => p.name === name);
    expect(plan.status).toBe('Draft');
    expect(plan.notes).toBe('Created by the architect spec.');
    expect(plan.phases.map(p => p.weeks)).toEqual(sim.phases.map(p => p.weeks));
    expect(plan.phases.reduce((t, p) => t + p.weeks, 0)).toBe(sim.effort);
    let row = page.locator('#plan-table tbody tr', { hasText: plan.id });
    await expect(row).toContainText(name);
    await expect(row.locator('.badge')).toHaveText('Draft');

    // Edit the draft
    await row.locator(`a[data-edit="${plan.id}"]`).click();
    await expect(page).toHaveURL(new RegExp('create-plan\\.html\\?plan=' + plan.id + '&edit=1'));
    await settle(page);
    await expect(page.locator('#page-sub')).toContainText('Draft plan - you can edit');
    await expect(page.locator('#p-name')).toBeEnabled();
    await page.fill('#p-name', name + ' edited');
    await page.fill('#p-notes', 'Edited by the architect spec.');
    await page.click('#btn-draft');
    await expect(page.locator('.toast', { hasText: plan.id + ' saved as draft' })).toBeVisible();
    await page.waitForURL(/plans\.html/);
    plan = (await api.get('/api/plans')).find(p => p.id === plan.id);
    expect([plan.name, plan.notes, plan.status]).toEqual([name + ' edited', 'Edited by the architect spec.', 'Draft']);

    // Submit (confirm dialog) -> locked
    await page.goto('/modernization/create-plan.html?plan=' + plan.id);
    await settle(page);
    await page.click('#btn-submit');
    await expect(page.locator('.modal')).toContainText('After submission, this plan will be locked');
    await page.click('#modal-ok');
    await expect(page.locator('.toast', { hasText: plan.id + ' submitted for approval' })).toBeVisible();
    await page.waitForURL(/plans\.html/);
    await settle(page);
    plan = (await api.get('/api/plans')).find(p => p.id === plan.id);
    expect(plan.status).toBe('Submitted');
    expect(plan.submitted).not.toBe('');
    row = page.locator('#plan-table tbody tr', { hasText: plan.id });
    await expect(row.locator('.badge')).toHaveText('Submitted');
    await expect(row.locator('a[data-edit]')).toHaveCount(0);

    // a submitted plan is read-only
    await row.getByText('View').click();
    await settle(page);
    await expect(page.locator('#page-title')).toHaveText(plan.name);
    await expect(page.locator('#page-sub')).toHaveText('This plan is read-only.');
    await expect(page.locator('#status-badge')).toHaveText('Submitted');
    await expect(page.locator('#p-name')).toBeDisabled();
    await expect(page.locator('#p-notes')).toBeDisabled();
    await expect(page.locator('#actions')).toHaveCount(0);
    await expect(page.locator('#decision-card')).toContainText('Waiting for Executive review');
    await expect(page.locator('#decision-card')).toContainText('Submitted on ' + plan.submitted);
    // the server refuses an edit of a submitted plan too
    await expect(api.put('/api/plans/' + plan.planId, { name: plan.name, notes: '', submit: false })).rejects.toThrow(/read-only/);

    // plans list: the KPI cards filter by status, search finds the plan
    await page.goto('/modernization/plans.html');
    await settle(page);
    const me = await api.get('/api/auth/me');
    const mine = (await api.get('/api/plans')).filter(p => p.createdById === me.userId);
    await expect(page.locator('[data-kpi="Submitted"] .stat-value')).toHaveText(String(mine.filter(p => p.status === 'Submitted').length));
    await expect(page.locator('[data-kpi="Draft"] .stat-value')).toHaveText(String(mine.filter(p => p.status === 'Draft').length));
    await page.click('[data-kpi="Draft"]');
    await expect(page.locator('#plan-table tbody tr', { hasText: plan.id })).toHaveCount(0);
    await page.click('[data-kpi="Submitted"]');
    await expect(page.locator('#plan-table tbody tr', { hasText: plan.id })).toHaveCount(1);
    await page.selectOption('#f-status', '');
    await page.fill('#f-search', name + ' edited');
    await expect(page.locator('#plan-table tbody tr')).toHaveCount(1);
    w.expectNone();
  });
});

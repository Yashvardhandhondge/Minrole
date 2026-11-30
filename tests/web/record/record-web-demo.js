// Records the web chapters (1-7) of the full-stack demo video with Playwright, one .webm per chapter.
//   node record/record-web-demo.js <outDir> [--dry] [--only 3]
// Needs the API on BASE_URL (default http://localhost:5080) on a FRESH database (db setup), in this order:
// 1 Super Admin, 2 Cloud Admin onboards CareWell Hospitals, 3 Company Reviewer (reject -> re-send -> accept),
// 4 Admin, 5 Architect, 6 Executive, 7 Swagger tour. Chapters 0 (start the app) and 8 (console) are VHS tapes.
// --dry: no video, no slow typing, no pauses: checks every step quickly before the real recording.
// The page gets a visible mouse cursor (with a click ripple) and a caption bar; the captions (with their times)
// are written to <outDir>/NN.captions.json for the subtitles (.srt) and CHAPTERS.md.
'use strict';
const { chromium } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const BASE = process.env.BASE_URL || 'http://localhost:5080';
const OUT = path.resolve(process.argv[2] || 'C:/Demo/output-fullstack/raw');
const DRY = process.argv.includes('--dry');
const ONLY = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;
const SAMPLES = path.resolve(__dirname, '../../../samples/governance/carewell-hospitals');
const TYPE_DELAY = DRY ? 0 : 60, PAUSE = DRY ? 0.05 : 1;   // pause multiplier

const U = {
  superadmin: ['arya.mujumdar@secureshift.io', 'Super@2026'],
  cloudadmin: ['aarav.mehta@secureshift.io', 'Cloud@2026'],
  admin: ['sachin.kumar@secureshift.io', 'Admin@2026'],
  architect: ['amanjeet.sharma@secureshift.io', 'Architect@2026'],
  executive: ['shivanand.kumatekar@secureshift.io', 'Exec@2026'],
};
const ANITA = { email: 'anita.desai@carewellhospitals.in', password: 'CareWell@2026x', temp: '' };
const state = {};   // values passed between chapters (report codes, plan ...)

/* ---------- the visible cursor + caption bar, injected into every page ---------- */
function overlay() {
  const css = '#ss-cur{position:fixed;left:-50px;top:-50px;width:26px;height:26px;z-index:2147483647;pointer-events:none}' +
    '#ss-cur svg{width:26px;height:26px;filter:drop-shadow(0 1px 2px rgba(0,0,0,.55))}' +
    '.ss-rip{position:fixed;width:40px;height:40px;margin:-20px 0 0 -20px;border-radius:50%;border:3px solid #7c3aed;z-index:2147483646;pointer-events:none;animation:ssr .55s ease-out forwards}' +
    '@keyframes ssr{from{transform:scale(.3);opacity:1}to{transform:scale(1.7);opacity:0}}' +
    '#ss-cap{position:fixed;left:50%;bottom:30px;transform:translateX(-50%);max-width:1560px;background:rgba(17,24,39,.9);color:#fff;' +
    'font:600 24px/1.35 "Segoe UI",Arial,sans-serif;padding:12px 26px;border-radius:10px;z-index:2147483645;pointer-events:none;text-align:center;box-shadow:0 6px 24px rgba(0,0,0,.35)}' +
    '#ss-cap:empty{display:none}';
  function init() {
    if (document.getElementById('ss-cur')) return;
    const st = document.createElement('style'); st.textContent = css; document.documentElement.appendChild(st);
    const cur = document.createElement('div'); cur.id = 'ss-cur';
    cur.innerHTML = '<svg viewBox="0 0 24 24"><path d="M3 2l7 19 2.6-7.6L20 11z" fill="#fff" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    const cap = document.createElement('div'); cap.id = 'ss-cap';
    document.documentElement.appendChild(cur); document.documentElement.appendChild(cap);
    const x = sessionStorage.getItem('ss-x'), y = sessionStorage.getItem('ss-y');
    if (x) { cur.style.left = x + 'px'; cur.style.top = y + 'px'; }
    cap.textContent = sessionStorage.getItem('ss-cap') || '';
  }
  window.__ssCaption = t => { sessionStorage.setItem('ss-cap', t); init(); document.getElementById('ss-cap').textContent = t; };
  document.addEventListener('mousemove', e => {
    const c = document.getElementById('ss-cur'); if (!c) return;
    c.style.left = (e.clientX - 3) + 'px'; c.style.top = (e.clientY - 2) + 'px';
    sessionStorage.setItem('ss-x', e.clientX - 3); sessionStorage.setItem('ss-y', e.clientY - 2);
  }, true);
  document.addEventListener('mousedown', e => {
    const r = document.createElement('div'); r.className = 'ss-rip'; r.style.left = e.clientX + 'px'; r.style.top = e.clientY + 'px';
    document.documentElement.appendChild(r); setTimeout(() => r.remove(), 600);
  }, true);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
}

/* ---------- helpers ---------- */
function chapter(page, t0, captions) {
  const wait = ms => page.waitForTimeout(Math.round(ms * PAUSE));
  const h = {
    page, wait,
    async say(text, ms = 2600) {
      captions.push({ t: (Date.now() - t0) / 1000, text });
      await page.evaluate(t => window.__ssCaption && window.__ssCaption(t), text).catch(() => {});
      await wait(ms);
    },
    async settle() { await page.waitForLoadState('networkidle').catch(() => {}); await wait(400); },
    async goto(url) { await page.goto(BASE + url); await h.settle(); },
    async point(target) {
      const loc = typeof target === 'string' ? page.locator(target).first() : target;
      await loc.scrollIntoViewIfNeeded();
      const b = await loc.boundingBox();
      if (b) await page.mouse.move(b.x + b.width / 2, b.y + Math.min(b.height / 2, 18), { steps: DRY ? 1 : 16 });
      await wait(200);
      return loc;
    },
    async click(target, after = 800) { const loc = await h.point(target); await loc.click(); await wait(after); },
    async type(sel, text) {
      const loc = await h.point(sel);
      await loc.click(); await loc.fill('');
      await loc.pressSequentially(text, { delay: TYPE_DELAY });
      await wait(250);
    },
    async select(sel, value) { const loc = await h.point(sel); await loc.selectOption(value); await wait(500); },
    async selectLabel(sel, text) {
      const v = await page.locator(sel + ' option', { hasText: text }).first().getAttribute('value');
      await h.select(sel, v);
    },
    async scroll(px, ms = 1200) { await page.evaluate(y => window.scrollBy({ top: y, behavior: 'smooth' }), px); await wait(ms); },
    async top() { await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' })); await wait(700); },
    async toast(text) { await page.locator('.toast', { hasText: text }).last().waitFor({ state: 'visible', timeout: 20000 }); await wait(1200); },
    async login(email, password) {
      await h.goto('/login.html');
      await h.type('#email', email);
      await h.type('#password', password);
      await h.click('#btn-login', 300);
      await page.waitForURL(u => !u.toString().includes('login.html'), { timeout: 20000 });
      await h.settle();
    },
    async logout() {
      await h.goto('/logout.html');
      await h.click('#btn-logout', 300);
      await page.waitForURL(/login\.html/, { timeout: 15000 });
      await wait(600);
    },
    async nav(id) { await h.click(`.nav a[data-nav="${id}"]`, 300); await h.settle(); },
  };
  return h;
}

/* ---------- the chapters ---------- */
const CHAPTERS = [
  { n: '01', file: '01-super-admin', title: 'Super Admin', small: 'Dashboard, users (the server makes the temporary password), audit logs',
    async run(h) {
      await h.goto('/');
      await h.say('SecureShift web app on http://localhost:5080 - every page reads and writes through the Web API', 3000);
      await h.say('Super Admin: manages the SecureShift platform users', 1500);
      await h.login(...U.superadmin);
      await h.say('Dashboard: 24 platform users, 20 active, 4 inactive - read fresh from PostgreSQL', 3200);
      await h.nav('users');
      await h.say('Users: search, role and status filters', 1800);
      await h.type('#f-search', 'kumar'); await h.wait(1500);
      await h.type('#f-search', ''); await h.wait(800);
      await h.click('#btn-add');
      await h.say('Add a user: the same rules on the page and on the server', 1500);
      await h.type('#uf-name', 'Neha Joshi');
      await h.type('#uf-email', 'neha.joshi@company.com');
      await h.type('#uf-phone', '9876512340');
      await h.select('#uf-role', 'Architect');
      await h.click('#uf-submit', 600);
      await h.page.locator('#temp-pw').waitFor();
      await h.say('The SERVER made a temporary password (Temp@NNNNx): shown once, no email - give it to Neha in person', 4200);
      await h.click('#details-ok');
      await h.click('#btn-add');
      await h.type('#uf-name', 'Neha Joshi');
      await h.type('#uf-email', 'aarav.mehta@secureshift.io');
      await h.type('#uf-phone', '9876512341');
      await h.select('#uf-role', 'Admin');
      await h.click('#uf-submit', 600);
      await h.page.locator('.modal .error-text', { hasText: 'Email already exists' }).waitFor();
      await h.say('That email belongs to the Cloud Admin (not in this list): the server refuses it', 3200);
      await h.page.keyboard.press('Escape'); await h.wait(500);
      await h.nav('audit');
      await h.say('Audit Logs: every action of every role (web and console), newest first', 2600);
      await h.select('#f-action', 'User Created');
      await h.say('Filter: User Created', 2000);
      await h.logout();
    } },

  { n: '02', file: '02-cloud-admin-onboards-carewell', title: 'Cloud Admin onboards a new company', small: 'CareWell Hospitals: add company, company login, upload the 3 files, analysis, report sent',
    async run(h) {
      await h.say('Cloud Admin (SecureShift): a NEW customer, the fictional hospital group CareWell Hospitals', 1800);
      await h.login(...U.cloudadmin);
      await h.say('Governance dashboard: the latest analysis (Northwind Traders, a fictional sample company)', 3000);
      await h.nav('companies');
      await h.click('#btn-add');
      await h.type('#n-name', 'CareWell Hospitals');
      await h.type('#n-tenant', '8a1f0c3e-2b4d-4e6f-9a7b-1c2d3e4f5a6b');
      await h.type('#n-subs', '3');
      await h.say('Step 1: the company - its name, its Azure tenant ID and how many subscriptions', 2200);
      await h.click('#btn-confirm-company', 300);
      await h.toast('CareWell Hospitals added');
      await h.click(h.page.locator('#c-table tr', { hasText: 'CareWell Hospitals' }).locator('[data-open]'));
      await h.say('Step 2: a company login for ONE person of CareWell, who will review our reports', 2600);
      await h.click('#btn-create-login');
      await h.type('#cl-name', 'Anita Desai');
      await h.type('#cl-email', ANITA.email);
      await h.type('#cl-phone', '9822033344');
      await h.click('#cl-submit', 600);
      await h.page.locator('#temp-pw').waitFor();
      ANITA.temp = (await h.page.locator('#temp-pw').innerText()).trim();
      await h.say('Company Reviewer of CareWell Hospitals - temporary password shown once (no email)', 4000);
      await h.click('#details-ok');
      await h.page.keyboard.press('Escape'); await h.wait(500);

      await h.nav('analysis');
      await h.say('Step 3: CareWell\'s Azure admin exported 3 JSON files with the az CLI and sent them to us', 2800);
      await h.selectLabel('#company', 'CareWell Hospitals');
      await h.select('#period', 'custom');
      await h.page.fill('#p-from', '2026-08-31'); await h.page.fill('#p-to', '2026-11-28');
      await h.page.locator('#p-to').dispatchEvent('change'); await h.wait(600);
      for (const [input, file] of [['#file-assign', 'role-assignments.json'], ['#file-activity', 'activity-log-90d.json'], ['#file-catalog', 'roles-catalog.json']]) {
        await h.point(input.replace('#file-', '#up-'));
        await h.page.setInputFiles(input, path.join(SAMPLES, file));
        await h.wait(900);
      }
      await h.say('role-assignments.json (who has which role), activity-log-90d.json (what they did), roles-catalog.json (what each role allows)', 3600);
      await h.click('#btn-next-1', 300);
      await h.say('Step 2 of the wizard: the SERVER runs the 4 checks on the uploaded files', 1000);
      await h.page.locator('#chk-3.ok').waitFor({ timeout: 30000 });
      await h.wait(2400);
      await h.click('#btn-next-2', 300);
      await h.say('Scoring every identity (granted vs used) and saving everything in ONE transaction', 1000);
      await h.page.locator('#r-company', { hasText: 'CareWell Hospitals' }).waitFor({ timeout: 30000 });
      await h.say('Analysis complete: 12 identities, average score, high-risk unused permissions, least-privilege roles', 3600);
      await h.click('#btn-view-identities'); await h.settle();
      await h.say('Identities of CareWell Hospitals, highest over-privilege score first', 2600);
      await h.click(h.page.locator('#id-table tbody tr').first().locator('a', { hasText: 'View' }));
      await h.settle();
      await h.say('Why this score: unused permission ratio, unused high-risk actions, scope breadth', 3000);
      await h.scroll(650, 1400); await h.scroll(650, 1800); await h.top();

      await h.nav('reports');
      await h.click('#btn-generate');
      await h.selectLabel('#g-company', 'CareWell Hospitals');
      await h.click('#btn-confirm-generate', 300);
      await h.toast('generated for CareWell Hospitals');
      state.firstReport = (await h.page.locator('.toast', { hasText: 'generated for' }).last().innerText()).split(' ')[0];
      await h.say(`Step 4: report ${state.firstReport} generated from the latest analysis - status Draft`, 2600);
      await h.click('#btn-send');
      await h.click('#modal-ok', 300);
      await h.toast('sent to CareWell Hospitals');
      await h.say('Sent: CareWell\'s reviewer gets a notification. Status Sent = waiting for the company', 3000);
      await h.logout();
    } },

  { n: '03', file: '03-company-reviewer', title: 'Company Reviewer', small: 'A person of CareWell: temporary password, review, reject with a reason, re-send, accept',
    async run(h) {
      await h.say('Anita Desai of CareWell Hospitals logs in with the temporary password', 1600);
      await h.login(ANITA.email, ANITA.temp);
      await h.say('First login: the temporary password must be changed before anything else', 2600);
      await h.type('#pw-current', ANITA.temp);
      await h.type('#pw-new', ANITA.password);
      await h.type('#pw-confirm', ANITA.password);
      await h.click('#btn-change-pw', 300);
      await h.page.waitForURL(/company-dashboard\.html/, { timeout: 15000 }); await h.settle();
      await h.say('Her dashboard shows ONLY CareWell Hospitals: latest report, risk bands, top 5 identities to fix', 3600);
      await h.click('#btn-open-latest'); await h.settle();
      await h.say('The report: fix-first list, findings and the generated least-privilege roles (read-only)', 2800);
      await h.scroll(700, 1600); await h.scroll(800, 1800); await h.scroll(900, 2200); await h.top();
      await h.click('#btn-reject');
      await h.type('#d-comment', 'no');
      await h.click('#d-confirm', 300);
      await h.page.locator('.modal .error-text').waitFor();
      await h.say('A rejection needs a reason of at least 5 characters (page, server and database rule)', 2600);
      await h.type('#d-comment', 'svc-backup-ehr is our disaster recovery account, please keep its access');
      await h.click('#d-confirm', 300);
      await h.toast('rejected. SecureShift was notified');
      await h.say('Rejected - final (row locked). SecureShift gets a notification with the reason', 3000);
      await h.goto('/governance/company-report.html?id=1');
      await h.say('She tries report id 1 (Northwind Traders): "Report not found" - never another company', 3400);
      await h.logout();

      await h.say('Back to the SecureShift Cloud Admin', 1200);
      await h.login(...U.cloudadmin);
      await h.click('#btn-bell', 600);
      await h.say('Notification: CareWell Hospitals rejected the report - with the reason', 3200);
      await h.page.mouse.click(960, 32); await h.wait(400);   // the page title: closes the panel, clicks nothing
      await h.nav('reports');
      await h.click(h.page.locator('#rep-table tr', { hasText: state.firstReport }).first());
      await h.say(`${state.firstReport}: status Rejected and the company's comment`, 2800);
      await h.click('#btn-resend');
      await h.click('#modal-ok', 300);
      await h.toast('replaces');
      state.secondReport = (await h.page.locator('.toast', { hasText: 'replaces' }).last().innerText()).split(' ')[0];
      await h.say(`Re-sent as a NEW report ${state.secondReport}; ${state.firstReport} stays Rejected as history`, 3000);
      await h.logout();

      await h.login(ANITA.email, ANITA.password);
      await h.nav('company-reports');
      await h.say('Anita: the new report is waiting for her decision', 2000);
      await h.click(h.page.locator('#rep-table tr', { hasText: state.secondReport }).first()); await h.settle();
      await h.click('#btn-accept');
      await h.type('#d-comment', 'Thank you, we will apply the least-privilege roles');
      await h.click('#d-confirm', 300);
      await h.toast('accepted. SecureShift was notified');
      await h.say(`${state.secondReport} accepted. The Cloud Admin sees Accepted in Reports and gets a notification`, 3200);
      await h.logout();
    } },

  { n: '04', file: '04-admin', title: 'Admin', small: 'Register an enterprise, EMSI classification, inventory, dependencies, digital twin',
    async run(h) {
      await h.login(...U.admin);
      await h.say('Admin (Modernization): enterprises with their EMSI category, calculated by the server', 2800);
      await h.click('#btn-register');
      await h.type('#e-name', 'Sunrise Clinics');
      await h.select('#e-industry', 'Healthcare');
      await h.type('#e-city', 'Nagpur');
      await h.type('#e-contact', 'Kavita Desai');
      await h.type('#e-email', 'kavita.desai@sunriseclinics.in');
      await h.type('#e-phone', '9812300011');
      await h.click('#e-submit', 300);
      await h.page.waitForURL(/classification\.html/, { timeout: 15000 }); await h.settle();
      await h.say('Next: the portfolio details (12 classification answers)', 2000);
      const nums = [['#c-totalApps', '50'], ['#c-deps', '40'], ['#c-apis', '20'], ['#c-loc', '250000'], ['#c-dbs', '4'], ['#c-storageGB', '500'], ['#c-envs', '3'],
        ['#c-units', '2'], ['#c-users', '120'], ['#c-crit-low', '10'], ['#c-crit-medium', '20'], ['#c-crit-high', '15'], ['#c-crit-critical', '5']];
      for (const [sel, v] of nums) await h.type(sel, v);
      await h.select('#c-cloud', 'Public Cloud');
      for (const v of ['Java', 'PHP']) await h.click(`input[name="tech"][value="${v}"]`, 300);
      await h.click('input[name="policy"][value="GDPR"]', 300);
      await h.click('#btn-calc', 300);
      await h.page.locator('#r-score').waitFor({ timeout: 15000 });
      await h.say('EMSI score, category and subscription plan - calculated and saved by the server', 3400);
      await h.goto('/modernization/applications.html?ent=ENT-001');
      await h.say('Application inventory of Northwind Bank (fictional)', 2600);
      await h.goto('/modernization/dependencies.html?ent=ENT-001');
      await h.say('Components (services, databases, APIs) and dependency links, with the dependency impact of each application', 3200);
      await h.scroll(700, 1800); await h.top();
      await h.goto('/modernization/digital-twin.html?ent=ENT-001');
      await h.say('Digital twin: every application with its components and links', 3600);
      await h.logout();
    } },

  { n: '05', file: '05-architect', title: 'Architect', small: 'Assessment, simulation, plan (phases 15/20/45/rest), submit',
    async run(h) {
      await h.login(...U.architect);
      await h.say('Architect: assess, simulate and plan the modernization of an application', 2600);
      await h.goto('/modernization/applications.html?ent=ENT-001');
      await h.click('a[data-assess="APP-002"]'); await h.settle();
      await h.say('Customer360 is not assessed yet', 1600);
      const [asm] = await Promise.all([h.page.waitForResponse(r => r.url().endsWith('/api/assessments') && r.request().method() === 'POST'), h.click('#btn-run', 300)]);
      if (asm.status() !== 200) throw new Error('assessment failed ' + asm.status());
      await h.settle();
      await h.say('Technical Debt, Governance Risk and Dependency Impact with their factors - calculated and stored by the server', 3400);
      await h.scroll(600, 1800); await h.top();
      await h.goto('/modernization/simulation.html?app=APP-002');
      await h.click('input[name="strategy"][value="Refactor"]', 400);
      const [res] = await Promise.all([h.page.waitForResponse(r => r.url().endsWith('/api/simulations') && r.request().method() === 'POST'), h.click('#btn-run', 300)]);
      const sim = await res.json();
      await h.settle();
      await h.say('Simulation (Refactor): modernization risk, effort, team and cost', 3200);
      await h.scroll(600, 1600); await h.top();
      await h.goto('/modernization/create-plan.html?sim=' + sim.id);
      await h.say('A plan from the simulation: 4 phases of 15 / 20 / 45 / rest % of the effort', 2800);
      await h.type('#p-notes', 'Refactor in phases, run the old and new version in parallel for one month.');
      await h.click('#btn-submit');
      await h.click('#modal-ok', 300);
      await h.page.waitForLoadState('networkidle');
      await h.wait(1200);
      state.plan = (await h.page.evaluate(() => fetch('/api/plans', { headers: { Authorization: 'Bearer ' + SS.session.token() } }).then(r => r.json())))
        .filter(p => p.sim === sim.id)[0].id;
      await h.say(`${state.plan} submitted to the Executive - the plan is now locked (read-only)`, 3000);
      await h.logout();
    } },

  { n: '06', file: '06-executive', title: 'Executive', small: 'Approvals: review a submitted plan, approve, decision history',
    async run(h) {
      await h.login(...U.executive);
      await h.say('Executive: the plans submitted for approval (never the drafts)', 2800);
      await h.goto('/modernization/review-plan.html?id=' + state.plan);
      await h.say('Everything about the plan: scores, cost, phases, affected systems, the architect\'s notes', 3000);
      await h.scroll(700, 1800); await h.scroll(700, 1800);
      await h.type('#note', 'Approved. Start in January after the year-end freeze.');
      await h.click('#btn-approve');
      await h.click('#modal-ok', 300);
      await h.wait(1500);
      await h.say('Approved - final (the row is locked so two executives cannot decide at once)', 3000);
      await h.goto('/modernization/executive-dashboard.html');
      await h.click('[data-kpi="Approved"]', 1500);
      await h.say('Approved plans', 2000);
      await h.logout();
    } },

  { n: '07', file: '07-swagger', title: 'Swagger tour of the API', small: '21 controllers, JWT login, Authorize, a real call',
    async run(h) {
      await h.goto('/swagger/index.html');
      await h.page.locator('.opblock').first().waitFor({ timeout: 20000 });
      await h.say('Swagger: the documentation of every API endpoint (Development / run-web.ps1)', 2800);
      await h.scroll(1400, 2200); await h.top();
      const login = h.page.locator('#operations-Auth-post_api_auth_login');
      await h.click(login.locator('.opblock-summary'));
      await h.click(login.locator('.try-out__btn'));
      await login.locator('textarea.body-param__text').fill(JSON.stringify({ email: U.cloudadmin[0], password: U.cloudadmin[1] }, null, 2));
      await h.wait(600);
      await h.click(login.locator('.execute'), 300);
      await login.locator('.live-responses-table').waitFor({ timeout: 15000 });
      await h.wait(800);
      await h.point(login.locator('.live-responses-table'));
      await h.say('POST /api/auth/login: the answer has a JWT token (8 hours) and the user, never the password hash', 3400);
      const token = await h.page.evaluate(async (u) => {
        const r = await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: u[0], password: u[1] }) });
        return (await r.json()).token;
      }, U.cloudadmin);
      await h.top();
      await h.click('.btn.authorize');
      await h.page.locator('.auth-container input').first().fill(token);
      await h.wait(800);
      await h.click('.auth-btn-wrapper .btn.authorize');
      await h.click('.btn-done');
      await h.say('Authorize: from now on every call sends "Authorization: Bearer <token>"', 2400);
      const companies = h.page.locator('#operations-Companies-get_api_companies');
      await h.click(companies.locator('.opblock-summary'));
      await h.click(companies.locator('.try-out__btn'));
      await h.click(companies.locator('.execute'), 300);
      await companies.locator('.live-responses-table').waitFor({ timeout: 15000 });
      await h.point(companies.locator('.live-responses-table'));
      await h.say('GET /api/companies: the customer companies as JSON - CareWell Hospitals with its company login', 3400);
      await h.click(companies.locator('.opblock-summary'), 400);
      const decision = h.page.locator('#operations-Reports-post_api_reports__id__decision');
      await h.click(decision.locator('.opblock-summary'));
      await h.say('POST /api/reports/{id}/decision: only a Company Reviewer, only a report SENT to their own company', 3400);
    } },
];

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  for (const c of CHAPTERS) {
    if (ONLY && c.n !== ONLY) continue;
    const started = Date.now();
    const context = await browser.newContext({
      viewport: { width: 1920, height: 1080 }, baseURL: BASE,
      ...(DRY ? {} : { recordVideo: { dir: OUT, size: { width: 1920, height: 1080 } } }),
    });
    await context.addInitScript(overlay);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const t0 = Date.now();
    const captions = [];
    const h = chapter(page, t0, captions);
    try {
      await c.run(h);
      await h.wait(800);
    } catch (e) {
      console.log(`[FAIL] ${c.file}: ${e.message.split('\n')[0]}`);
      await page.screenshot({ path: path.join(OUT, c.file + '-FAILED.png') }).catch(() => {});
      await context.close(); await browser.close(); process.exit(1);
    }
    const video = page.video();
    await context.close();
    if (video) fs.renameSync(await video.path(), path.join(OUT, c.file + '.webm'));
    fs.writeFileSync(path.join(OUT, c.file + '.captions.json'), JSON.stringify({ title: c.title, small: c.small, captions, end: (Date.now() - t0) / 1000 }, null, 2));
    console.log(`[OK] ${c.file} ${((Date.now() - started) / 1000).toFixed(0)} s${errors.length ? '  JS ERRORS: ' + errors.join(' | ') : ''}`);
  }
  fs.writeFileSync(path.join(OUT, 'state.json'), JSON.stringify({ ...state, anitaTemp: '(not stored)' }, null, 2));
  await browser.close();
})();

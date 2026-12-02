// SecureShift Governance presenter guide - step 1: real screenshots + real facts from a RUNNING copy of the app.
//
//   node capture.js --base http://localhost:5500 --api http://localhost:5080 --out <folder for jpg + facts.json> --log <API log file>
//   --base = the frontend (the pages), --api = the backend (the Web API): two separate apps, like the real setup.
//
// Needs: a FRESH database (db setup), the frontend served on --base and the API started with
//   Logging__LogLevel__Microsoft.EntityFrameworkCore.Database.Command=Information  and
//   Logging__LogLevel__Microsoft.EntityFrameworkCore.Database.Transaction=Debug    (BEGIN / COMMIT; stdout redirected to --log)
// The clicks below are the same clicks the presenters make. Nothing is faked: every picture is the real page after
// the real click, every number in facts.json comes from the API answer or the API log.
// Screenshots go to --out (never into the repository). Then run build.js.
'use strict';
const fs = require('fs');
const path = require('path');

const REPO = path.resolve(__dirname, '../../../..');
const { chromium } = require(path.join(REPO, 'tests/web/node_modules/@playwright/test'));

function arg(name, def) { const i = process.argv.indexOf('--' + name); return i > -1 ? process.argv[i + 1] : def; }
const BASE = arg('base', 'http://localhost:5500');   // the frontend (pages)
const API = arg('api', 'http://localhost:5080');     // the backend (Web API)
const OUT = path.resolve(arg('out', 'shots'));
const LOG = arg('log', '');
const SAMPLES = path.join(REPO, 'backend/samples/governance');
const DSF = Number(arg('scale', '1.25'));
const QUALITY = Number(arg('quality', '80'));

const CLOUD = { email: 'aarav.mehta@secureshift.io', password: 'Cloud@2026' };
const EXEC = { email: 'shivanand.kumatekar@secureshift.io', password: 'Exec@2026' };
const TEMP = { email: 'rohan.kapoor@company.com', password: 'Welcome@2026' };   // seeded, Active, MustChangePassword = true

fs.mkdirSync(OUT, { recursive: true });
const facts = { shots: {} };
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------------- API log: the SQL between two moments ---------------- */
function logSize() { try { return fs.statSync(LOG).size; } catch { return 0; } }
function logSlice(from, to) {
  if (!LOG) return '';
  const fd = fs.openSync(LOG, 'r');
  const buf = Buffer.alloc(to - from);
  fs.readSync(fd, buf, 0, to - from, from);
  fs.closeSync(fd);
  return buf.toString('utf8');
}

/* ---------------- plain HTTP calls (the 401 / 403 examples) ---------------- */
async function http(method, url, token, body) {
  const headers = { Accept: 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body) headers['Content-Type'] = 'application/json';
  const r = await fetch(API + url, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: r.status, body: json ?? text };
}
async function tokenOf(u) { return (await http('POST', '/api/auth/login', null, u)).body.token; }
function decodeJwt(t) {
  const [h, p, s] = t.split('.');
  const dec = x => JSON.parse(Buffer.from(x.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
  return { header: dec(h), payload: dec(p), signatureLength: s.length, length: t.length, start: t.slice(0, 36) };
}

/* ---------------- screenshots ---------------- */
async function noToasts(page) {
  await page.waitForFunction(() => document.querySelectorAll('.toast').length === 0, null, { timeout: 8000 }).catch(() => {});
}
async function box(page, selector) {
  const b = await page.locator(selector).first().boundingBox();
  if (!b) throw new Error('not visible: ' + selector);
  const sy = await page.evaluate(() => window.scrollY);
  return { x: b.x, y: b.y + sy, width: b.width, height: b.height };
}
function union(a, b) {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y };
}
/**
 * shot(page, name, how): how = { el: 'selector' | [selectors], pad, clip:{x,y,width,height}, full: true, content: true }
 *  - el: the box around the element(s) + padding     - content: the page without the sidebar (viewport height)
 *  - clip: page coordinates                           - nothing: the visible viewport
 */
async function shot(page, name, how = {}) {
  const file = path.join(OUT, name + '.jpg');
  const opts = { path: file, type: 'jpeg', quality: QUALITY };
  const pad = how.pad ?? 12;
  let clip = how.clip || null;
  // no blinking cursor / focus ring / selected date part in the picture
  if (!how.keepFocus) await page.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());
  if (!how.keepMouse) await page.mouse.move(1438, 420);   // no hover effect on the last clicked button
  // a clip in page coordinates is taken from a full-page capture: scroll to the top first, or the sticky header
  // would be drawn in the middle of the picture
  if (how.el || how.loc || how.clip) { await page.evaluate(() => window.scrollTo(0, 0)); await sleep(150); }
  if (how.el || how.loc) {
    const list = how.loc ? [] : Array.isArray(how.el) ? how.el : [how.el];
    let b = how.loc ? await how.loc.boundingBox() : await box(page, list[0]);
    for (const s of list.slice(1)) b = union(b, await box(page, s));
    clip = { x: b.x - pad, y: b.y - pad, width: b.width + 2 * pad, height: b.height + 2 * pad };
    if (how.until) {   // cut the picture below this element (cards that stretch to the height of their row)
      const u = await box(page, how.until);
      clip.height = u.y + u.height + pad + 6 - clip.y;
    }
  } else if (how.content) {
    const main = await box(page, '.main');
    const sy = await page.evaluate(() => window.scrollY);
    clip = { x: main.x, y: sy, width: main.width, height: how.height || 900 };
  }
  if (clip) {
    const size = await page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight }));
    clip.x = Math.max(0, Math.round(clip.x)); clip.y = Math.max(0, Math.round(clip.y));
    clip.width = Math.min(Math.round(clip.width), size.w - clip.x); clip.height = Math.min(Math.round(clip.height), size.h - clip.y);
    opts.clip = clip; opts.fullPage = true;
  } else if (how.full) opts.fullPage = true;
  await page.screenshot(opts);
  facts.shots[name] = { url: page.url().replace(BASE, ''), clip: clip || null };
  console.log('shot', name);
}

async function login(page, u) {
  await page.goto(BASE + '/login.html');
  await page.fill('#email', u.email);
  await page.fill('#password', u.password);
  await page.click('#btn-login');
  await page.waitForURL(url => !url.toString().includes('login.html'), { timeout: 20000 });
  await page.waitForLoadState('networkidle');
}
async function go(page, rel) {
  await page.goto(BASE + rel);
  await page.waitForLoadState('networkidle');
  await sleep(300);
}

(async () => {
  const browser = await chromium.launch();
  const newPage = async () => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: DSF, acceptDownloads: true,
      locale: 'en-US', timezoneId: 'Asia/Kolkata' });
    const p = await ctx.newPage();
    p.on('pageerror', e => console.log('PAGE ERROR', e.message));
    return p;
  };

  /* ======================= 1. login page, wrong password, temporary password ======================= */
  let page = await newPage();
  await go(page, '/login.html');
  await page.fill('#email', CLOUD.email);
  await shot(page, 's1-login', { el: '.auth-card', pad: 28 });
  await page.fill('#password', 'Cloud@2025');
  await page.click('#btn-login');
  await page.locator('#login-alert .alert-box').waitFor();
  facts.wrongPasswordMessage = (await page.locator('#login-alert').innerText()).trim();
  await shot(page, 's1-wrong-password', { el: '.auth-card', pad: 28 });
  await page.context().close();

  page = await newPage();
  await login(page, TEMP);
  await sleep(500);
  facts.forcedUrl = page.url().replace(BASE, '');
  await shot(page, 's1-forced-change');
  const tempToken = await page.evaluate(() => sessionStorage.getItem('secureshift.token'));
  await page.context().close();

  /* ======================= 401 / 403 with real requests ======================= */
  const execToken = await tokenOf(EXEC);
  const cloudToken = await tokenOf(CLOUD);
  const tampered = cloudToken.slice(0, -3) + (cloudToken.slice(-3) === 'AAA' ? 'BBB' : 'AAA');
  facts.http = {
    noToken: await http('GET', '/api/companies'),
    tampered: await http('GET', '/api/companies', tampered),
    executive: await http('GET', '/api/companies', execToken),
    temporary: await http('GET', '/api/companies', tempToken),
    temporaryMe: await http('GET', '/api/auth/me', tempToken),
    wrongLogin: await http('POST', '/api/auth/login', null, { email: CLOUD.email, password: 'Cloud@2025' }),
    cloudOk: await http('GET', '/api/companies', cloudToken),
  };
  facts.http.temporaryMe.body = { email: facts.http.temporaryMe.body.email, role: facts.http.temporaryMe.body.role, mustChangePassword: facts.http.temporaryMe.body.mustChangePassword };
  facts.http.cloudOk.body = { count: facts.http.cloudOk.body.length, first: facts.http.cloudOk.body[0] };

  /* ======================= Cloud Admin: dashboard ======================= */
  page = await newPage();
  await login(page, CLOUD);
  await sleep(600);
  const token = await page.evaluate(() => sessionStorage.getItem('secureshift.token'));
  facts.jwt = decodeJwt(token);
  facts.loginStorageKeys = await page.evaluate(() => Object.keys(sessionStorage));
  facts.dashboardBefore = (await http('GET', '/api/analyses/dashboard?trend=6', token)).body;
  await shot(page, 's1-dashboard', { content: true });
  await shot(page, 's1-dashboard-top', { el: ['.page-head', '#status-card', '.grid.g-4'], pad: 14 });
  await shot(page, 's1-dashboard-charts', { el: '.grid.g-2-1', pad: 14 });
  await shot(page, 's1-dashboard-top5', { el: '#top-table', pad: 20 });

  /* ======================= 2. companies ======================= */
  await go(page, '/governance/companies.html');
  await shot(page, 's2-companies', { content: true });
  await page.click('#btn-add');
  await page.locator('.modal #n-name').waitFor();
  await page.fill('#n-name', 'AB');
  await page.fill('#n-tenant', '1234');
  await page.fill('#n-subs', '0');
  await page.click('#btn-confirm-company');
  await sleep(400);
  facts.companyErrors = await page.locator('.modal .error-text').allInnerTexts();
  await shot(page, 's2-add-company-errors', { el: '.modal', pad: 16 });
  await page.fill('#n-name', 'Blue Yonder Retail');
  await page.fill('#n-tenant', '5c2e7a91-3f4b-4d8e-9a6c-2b1d0e7f8a34');
  await page.fill('#n-subs', '2');
  await sleep(200);
  await shot(page, 's2-add-company-filled', { el: '.modal', pad: 16 });
  await page.click('#btn-confirm-company');
  await page.locator('.toast', { hasText: 'added' }).waitFor();
  facts.companyAddedToast = (await page.locator('.toast').last().innerText()).trim();
  await sleep(400);
  await shot(page, 's2-company-added', { content: true });

  /* ======================= 2. Analysis Wizard: the error demo ======================= */
  async function wizardStart() {
    await go(page, '/governance/analysis.html');
    await page.selectOption('#company', { label: 'Northwind Traders' });
    await page.selectOption('#period', 'custom');
    await page.fill('#p-from', '2026-08-12');
    await page.dispatchEvent('#p-from', 'change');
    await page.fill('#p-to', '2026-11-09');
    await page.dispatchEvent('#p-to', 'change');
  }
  async function setFiles(a, e, c) {
    if (a) await page.setInputFiles('#file-assign', a);
    if (e) await page.setInputFiles('#file-activity', e);
    if (c) await page.setInputFiles('#file-catalog', c);
  }
  async function waitChecks() {
    await page.waitForFunction(() => document.querySelectorAll('#checks .check-row.run').length === 0 && document.querySelectorAll('#checks .check-row').length === 4, null, { timeout: 20000 });
    await sleep(500);
  }

  await wizardStart();
  await setFiles(path.join(SAMPLES, 'bad/role-assignments-missing-fields.json'), path.join(SAMPLES, 'activity-log-90d.json'), path.join(SAMPLES, 'roles-catalog.json'));
  await noToasts(page);
  await shot(page, 's2-wizard-bad-step1', { content: true });
  await page.click('#btn-next-1');
  await waitChecks();
  await page.locator('#checks .alert-box').waitFor();
  facts.badMissing = await page.locator('#checks .check-row').allInnerTexts();
  await shot(page, 's2-wizard-bad-missing', { content: true });

  // broken JSON (activity log)
  await page.click('#btn-back-2');
  await sleep(300);
  await page.locator('[data-remove="0"]').click();
  await page.locator('[data-remove="1"]').click();
  await setFiles(path.join(SAMPLES, 'role-assignments.json'), path.join(SAMPLES, 'bad/activity-log-broken.json'));
  await noToasts(page);
  await page.click('#btn-next-1');
  await waitChecks();
  await page.locator('#checks .alert-box').waitFor();
  facts.badBroken = await page.locator('#checks .check-row').allInnerTexts();
  await noToasts(page);
  await shot(page, 's2-wizard-bad-broken', { el: '#checks', pad: 16 });

  /* ======================= 2. Analysis Wizard: the real analysis ======================= */
  await page.click('#btn-back-2');
  await sleep(300);
  await page.locator('[data-remove="1"]').click();
  await setFiles(null, path.join(SAMPLES, 'activity-log-90d.json'));
  await noToasts(page);
  facts.periodSummary = (await page.locator('#period-summary').innerText()).trim();
  await shot(page, 's2-wizard-step1', { content: true });
  await page.click('#btn-next-1');
  await waitChecks();
  facts.checks = await page.locator('#checks .check-row').allInnerTexts();
  facts.checksSummary = (await page.locator('#checks p.small').innerText().catch(() => '')).trim();
  await noToasts(page);
  await shot(page, 's2-wizard-step2', { content: true });
  const runResp = page.waitForResponse(r => r.url().endsWith('/api/analyses') && r.request().method() === 'POST', { timeout: 60000 });
  const runMark = logSize();
  await page.click('#btn-next-2');
  await sleep(1150);
  await shot(page, 's2-wizard-step3', { content: true });
  const run = await (await runResp).json();
  facts.run = { analysis: run.analysis, rolesGenerated: run.rolesGenerated, summary: run.summary, stages: run.stages };
  await page.locator('#r-company').filter({ hasText: 'Northwind' }).waitFor({ timeout: 30000 });
  {
    const sql = logSlice(runMark, logSize());
    const inserts = {};
    for (const m of sql.matchAll(/INSERT INTO dev\."(\w+)"/g)) inserts[m[1]] = (inserts[m[1]] || 0) + 1;
    facts.sqlRun = { commands: (sql.match(/Executed DbCommand/g) || []).length, inserts,
      transaction: sql.split('\n').filter(l => /transaction/i.test(l) && !/Executed/.test(l)).map(l => l.trim()).slice(0, 6) };
  }
  await noToasts(page);
  await shot(page, 's2-wizard-step4', { content: true });
  const analysisId = run.analysis.analysisId;

  await go(page, '/governance/dashboard.html');
  await sleep(500);
  facts.dashboardAfter = (await http('GET', '/api/analyses/dashboard?trend=6', token)).body;
  await shot(page, 's2-dashboard-after', { el: ['#status-card', '.grid.g-4'], pad: 14 });
  await shot(page, 's2-dashboard-after-charts', { el: '.grid.g-2-1', pad: 14 });

  /* ======================= 3. identities, detail, findings, roles ======================= */
  let mark = logSize();
  await go(page, '/governance/identities.html');
  await sleep(500);
  facts.sqlIdentities = logSlice(mark, logSize());
  await shot(page, 's3-identities', { content: true });

  const list = (await http('GET', '/api/identities?analysisId=' + analysisId, token)).body;
  facts.identities = list.items.map(i => ({ id: i.identityId, user: i.userName, name: i.displayName, type: i.type, role: i.role, scope: i.scope, granted: i.granted, used: i.used, score: i.score, risk: i.risk }));
  const svc = list.items.find(i => i.userName === 'svc-webapp-deploy');
  facts.svcDetail = (await http('GET', `/api/identities/${svc.identityId}?analysisId=${analysisId}`, token)).body;

  await page.locator('#id-table tbody tr', { hasText: 'svc-webapp-deploy' }).locator('a', { hasText: 'View' }).click();
  await page.waitForURL(/identity-detail/);
  await page.waitForLoadState('networkidle');
  await sleep(500);
  await shot(page, 's3-identity-detail-top', { content: true });
  await shot(page, 's3-identity-detail-used', { loc: page.locator('.card', { has: page.locator('#used-table') }).first(), pad: 14 });
  await shot(page, 's3-identity-evidence', { loc: page.locator('.card', { has: page.locator('#evidence-table') }).first(), until: '#evidence-table', pad: 14 });
  await shot(page, 's3-identity-detail-bottom', { loc: page.locator('.card', { has: page.locator('#unused-list') }).first(), pad: 14 });

  await go(page, '/governance/findings.html');
  await sleep(400);
  facts.findings = (await http('GET', '/api/findings?analysisId=' + analysisId, token)).body;
  facts.findings = { total: facts.findings.total, byCategory: facts.findings.byCategory, count: facts.findings.items.length, sample: facts.findings.items.slice(0, 5) };
  await shot(page, 's3-findings', { content: true });
  await page.selectOption('#f-category', 'Role Assignment');
  await page.dispatchEvent('#f-category', 'change');
  await sleep(400);
  await shot(page, 's3-findings-filtered', { content: true });

  await go(page, '/governance/roles.html');
  await sleep(400);
  const roles = (await http('GET', '/api/generated-roles?analysisId=' + analysisId, token)).body;
  facts.roles = { reviewed: roles.reviewed, rareThreshold: roles.rareThreshold, items: roles.items.map(r => ({ id: r.generatedRoleId, name: r.roleName, identity: r.userName, original: r.originalRole, scope: r.scope, actions: r.actions, rare: r.rare, baseline: r.includeBaselineRead })) };
  const svcRole = roles.items.find(r => r.userName === 'svc-webapp-deploy');
  facts.svcRoleJson = svcRole && svcRole.json;
  if (svcRole) {
    await page.locator(`[data-role="${svcRole.generatedRoleId}"]`).click();
    await sleep(400);
  }
  await shot(page, 's3-roles', { content: true });
  await shot(page, 's3-roles-detail', { loc: page.locator('.card', { has: page.locator('#rare-box') }).first(), until: '#az-cmd', pad: 14 });

  /* ======================= 4. rules + patterns ======================= */
  await go(page, '/governance/rules.html');
  await sleep(400);
  facts.rules = (await http('GET', '/api/rule-settings', token)).body;
  await shot(page, 's4-rules', { content: true });
  await page.fill('#w-unused', '60');
  await sleep(300);
  facts.invalidTotal = (await page.locator('#w-total').innerText()).trim();
  facts.invalidBadge = (await page.locator('#w-total-badge').innerText()).trim();
  const weightsCard = await page.locator('.card', { has: page.locator('#w-unused') }).first().boundingBox();
  const sy4 = await page.evaluate(() => scrollY);
  await shot(page, 's4-rules-invalid', { clip: { x: weightsCard.x - 12, y: weightsCard.y - 12 + sy4, width: weightsCard.width + 24, height: weightsCard.height + 24 } });
  await go(page, '/governance/rules.html');   // nothing saved: reload = the stored values again
  await sleep(400);
  await page.click('#btn-add-pattern');
  await page.locator('.modal #new-pattern').waitFor();
  await page.fill('#new-pattern', 'Microsoft.Sql/*/delete;');
  await page.click('#btn-confirm-pattern');
  await sleep(400);
  facts.patternError = await page.locator('.modal .error-text').allInnerTexts();
  await shot(page, 's4-pattern-invalid', { el: '.modal', pad: 16 });
  await page.fill('#new-pattern', 'Microsoft.Sql/*/delete');
  await page.click('#btn-confirm-pattern');
  await page.locator('.toast', { hasText: 'Pattern added' }).waitFor();
  await sleep(300);
  facts.patterns = (await http('GET', '/api/high-risk-patterns', token)).body;
  const patCard = await page.locator('.card', { has: page.locator('#patterns') }).first().boundingBox();
  await shot(page, 's4-pattern-added', { content: true });
  await noToasts(page);
  await page.click('#btn-view-json');
  await page.locator('.modal pre.code').waitFor();
  await sleep(300);
  await shot(page, 's4-rules-json', { el: '.modal', pad: 16 });
  await page.locator('.modal .modal-close').first().click();
  await sleep(300);

  /* ======================= 5. reports ======================= */
  await go(page, '/governance/reports.html');
  await sleep(500);
  await shot(page, 's5-reports', { content: true });
  await page.click('#btn-generate');
  await page.locator('.modal #g-company').waitFor();
  await page.selectOption('#g-company', { label: 'Northwind Traders' });
  await sleep(200);
  facts.generateOptions = await page.locator('#g-company option').allInnerTexts();
  await shot(page, 's5-generate-modal', { el: '.modal', pad: 16 });
  mark = logSize();
  const genResp = page.waitForResponse(r => r.url().endsWith('/api/reports') && r.request().method() === 'POST');
  await page.click('#btn-confirm-generate');
  const gen = await genResp;
  facts.generate = { status: gen.status(), request: gen.request().postDataJSON(), response: await gen.json(),
    requestHeaders: Object.fromEntries(Object.entries(gen.request().headers()).filter(([k]) => /authorization|content-type/i.test(k)).map(([k, v]) => [k, k.toLowerCase() === 'authorization' ? v.slice(0, 44) + '...' : v])) };
  await page.locator('.toast', { hasText: 'generated for' }).waitFor();
  facts.generateToast = (await page.locator('.toast', { hasText: 'generated for' }).innerText()).trim();
  await page.waitForLoadState('networkidle');
  await sleep(700);
  facts.sqlGenerate = logSlice(mark, logSize());
  await shot(page, 's5-report-generated', { content: true });
  facts.reportDetail = (await http('GET', '/api/reports/' + facts.generate.response.reportId, token)).body;
  await noToasts(page);

  await page.click('#btn-open');
  await page.locator('.modal iframe').waitFor();
  await sleep(1000);
  await shot(page, 's5-full-report', { el: '.modal', pad: 16 });
  await page.locator('.modal .modal-close').first().click();
  await sleep(400);

  const dl = page.waitForEvent('download');
  await page.click('#btn-download');
  const download = await dl;
  const dlFile = path.join(OUT, 'downloaded-' + download.suggestedFilename());
  await download.saveAs(dlFile);
  facts.download = { name: download.suggestedFilename(), size: fs.statSync(dlFile).size };
  await sleep(300);
  facts.downloadToast = (await page.locator('.toast').last().innerText().catch(() => '')).trim();
  await shot(page, 's5-download-toast', { content: true });
  const viewer = await newPage();
  await viewer.goto('file:///' + dlFile.replace(/\\/g, '/'));
  await sleep(300);
  await shot(viewer, 's5-downloaded-file');
  await viewer.context().close();
  fs.unlinkSync(dlFile);
  await noToasts(page);

  /* ======================= 5. notifications, logout ======================= */
  await go(page, '/governance/dashboard.html');
  await sleep(600);
  facts.notifications = (await http('GET', '/api/notifications', token)).body;
  await page.click('#btn-bell');
  await page.locator('.notif-panel').waitFor();
  await sleep(300);
  const bell = await box(page, '#btn-bell');
  const panel = await box(page, '.notif-panel');
  const user = await box(page, '#btn-user');
  const r = union(union(bell, panel), user);
  await shot(page, 's5-notifications', { clip: { x: r.x - 380, y: 0, width: r.width + 400, height: r.y + r.height + 20 } });
  await page.click('#mark-read');
  await page.locator('.toast', { hasText: 'marked as read' }).waitFor();
  facts.markReadToast = (await page.locator('.toast', { hasText: 'marked as read' }).innerText()).trim();
  await sleep(300);
  await noToasts(page);
  await page.click('#btn-user');
  await sleep(300);
  await shot(page, 's5-user-menu', { clip: { x: 1440 - 520, y: 0, width: 520, height: 330 } });
  await page.locator('.menu button, .menu a', { hasText: 'Logout' }).first().click();
  await page.waitForURL(/logout\.html/);
  await sleep(500);
  await shot(page, 's5-logout-confirm', { clip: { x: 470, y: 200, width: 500, height: 500 } });
  await page.click('#btn-logout');
  await page.locator('#done-box:not(.hidden)').waitFor();
  await sleep(300);
  await shot(page, 's5-logged-out', { clip: { x: 470, y: 230, width: 500, height: 430 } });
  await page.waitForURL(/login\.html/, { timeout: 10000 });
  await sleep(300);
  facts.afterLogoutToken = await page.evaluate(() => sessionStorage.getItem('secureshift.token'));
  facts.afterLogoutUrl = page.url().replace(BASE, '');

  await browser.close();
  fs.writeFileSync(path.join(OUT, 'facts.json'), JSON.stringify(facts, null, 2));
  console.log('facts.json written');
})().catch(e => { console.error(e); fs.writeFileSync(path.join(OUT, 'facts.partial.json'), JSON.stringify(facts, null, 2)); process.exit(1); });

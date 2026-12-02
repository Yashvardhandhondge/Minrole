// Captures the REAL screenshots for the Application Modernization guide.
//
// Needs: the SecureShift Web API running on BASE_URL against a FRESH database (db setup) that nobody else uses,
// because this script writes data (a user, an enterprise, an application, a component, a link, an assessment,
// a simulation, a plan and two executive decisions) exactly like a person would through the pages.
//
//   set BASE_URL=http://localhost:5500      (the frontend; the API runs on http://localhost:5080)
//   node docs/presentation/src/modernization/capture.js <output folder>
//
// Writes <output folder>/shots/*.jpg and <output folder>/shots/manifest.json (image size + the numbered marks).
// Images are NOT stored in the repo: build.js reads them from the same output folder.
const path = require('path');
const fs = require('fs');
const { chromium } = require(path.resolve(__dirname, '../../../../tests/web/node_modules/@playwright/test'));

const BASE = process.env.BASE_URL || 'http://localhost:5500';   // the frontend (pages); they call the API on :5080 (js/config.js)
const API = process.env.API_URL || 'http://localhost:5080';     // the backend (only for the extra demo appointments)
const OUT = path.resolve(process.argv[2] || path.join(require('os').tmpdir(), 'secureshift-mod-guide'));
const SHOTS = path.join(OUT, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });

const W = 1440, H = 900, QUALITY = 78;
const USERS = {
  superadmin: ['arya.mujumdar@secureshift.io', 'Super@2026'],
  admin: ['sachin.kumar@secureshift.io', 'Admin@2026'],
  architect: ['amanjeet.sharma@secureshift.io', 'Architect@2026'],
  executive: ['shivanand.kumatekar@secureshift.io', 'Exec@2026'],
};
const NEW_USER = { name: 'Priya Nair', email: 'priya.nair@secureshift.io', phone: '9876543210' };
const NEW_ENT = { name: 'Adventure Works Logistics', city: 'Bengaluru', contact: 'Kavya Reddy', email: 'kavya.reddy@adventureworks.com', phone: '9845012345' };
const NEW_APP = 'Treasury Dashboard';

const manifest = {};
const problems = [];
const toasts = [];

/* ---------------- helpers ---------------- */

async function open(page, url) {
  await page.goto(url);
  await page.waitForLoadState('networkidle');
  await page.waitForSelector('#page:not([hidden])', { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(400);
}

async function login(page, who, password) {
  const [email, pw] = Array.isArray(who) ? who : USERS[who];
  await page.goto('/login.html');
  await page.fill('#email', email);
  await page.fill('#password', password || pw);
  await page.click('#btn-login');
  await page.waitForURL(u => !u.toString().includes('login.html'), { timeout: 20000 });
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(500);
}

async function logout(page) {
  await page.goto('/logout.html');
  await page.click('#btn-logout');
  await page.waitForURL(/login\.html/, { timeout: 10000 });
}

async function waitToast(page, text) {
  await page.locator('.toast', { hasText: text }).first().waitFor({ state: 'attached', timeout: 15000 });
}

/** Removes every toast and hides new ones (screenshots never show a toast). */
async function noToasts(page) {
  await page.evaluate(() => {
    if (!document.getElementById('__no-toast')) {
      const s = document.createElement('style');
      s.id = '__no-toast';
      s.textContent = '.toast-wrap{display:none!important} *{caret-color:transparent!important}';
      document.head.appendChild(s);
    }
  });
}

async function boxOf(page, sel) {
  const loc = typeof sel === 'string' ? page.locator(sel).first() : sel;
  if (!(await loc.count())) return null;
  return loc.boundingBox();
}

/**
 * Takes one screenshot.
 *  o.full     : viewport height = the page height (capped by o.maxH), so the fixed sidebar stays full height
 *  o.height   : a fixed viewport height
 *  o.clip     : selector(s) - only this area (+ o.pad) is saved (used for dialogs)
 *  o.marks    : [selector | {sel, at}] - numbered callouts; build.js draws them, the text explains them in the same order
 */
async function snap(page, name, o = {}) {
  await noToasts(page);
  await page.mouse.move(W - 2, 2);
  // let open / fade animations of dialogs and bars finish first
  await page.evaluate(() => Promise.race([
    Promise.all(document.getAnimations().filter(a => a.effect && a.effect.getComputedTiming().iterations !== Infinity).map(a => a.finished.catch(() => {}))),
    new Promise(r => setTimeout(r, 1500))]));
  await page.waitForTimeout(250);
  let vh = H;
  // a clipped shot also uses a window as tall as the page, so every element is on screen at page coordinates
  if (o.full || o.height || o.clip) {
    vh = o.height || await page.evaluate(() => Math.max(document.documentElement.scrollHeight, document.body.scrollHeight));
    if (o.maxH) vh = Math.min(vh, o.maxH);
    vh = Math.max(vh, H);
    await page.setViewportSize({ width: W, height: vh });
    await page.waitForTimeout(500);
    await page.evaluate(() => window.scrollTo(0, 0));
  }
  let clip = { x: 0, y: 0, width: W, height: vh };
  if (o.clip) {
    const sels = Array.isArray(o.clip) ? o.clip : [o.clip];
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    for (const s of sels) {
      const b = await boxOf(page, s);
      if (!b) { problems.push(`${name}: clip ${s} not found`); continue; }
      x1 = Math.min(x1, b.x); y1 = Math.min(y1, b.y); x2 = Math.max(x2, b.x + b.width); y2 = Math.max(y2, b.y + b.height);
    }
    const pad = o.pad == null ? 6 : o.pad;
    clip = { x: Math.max(0, Math.floor(x1 - pad)), y: Math.max(0, Math.floor(y1 - pad)) };
    clip.width = Math.min(W, Math.ceil(x2 + pad)) - clip.x;
    clip.height = Math.min(vh, Math.ceil(y2 + pad)) - clip.y;
  }
  const marks = [];
  for (const m of o.marks || []) {
    const spec = typeof m === 'string' ? { sel: m } : m;
    const b = await boxOf(page, spec.sel);
    if (!b) { problems.push(`${name}: mark ${spec.sel} not found`); marks.push(null); continue; }
    marks.push({ x: b.x - clip.x, y: b.y - clip.y, w: b.width, h: b.height, at: spec.at || 'tl' });
  }
  let content = null;
  if (!o.clip && await page.locator('#content').count()) {
    const b = await page.locator('#content').boundingBox();
    content = { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) };
  }
  const file = name + '.jpg';
  await page.screenshot({ path: path.join(SHOTS, file), type: 'jpeg', quality: QUALITY, clip, animations: 'disabled' });
  manifest[name] = { file, width: clip.width, height: clip.height, marks, content };
  console.log('  shot', name, clip.width + 'x' + clip.height, marks.length ? marks.length + ' marks' : '');
  if (vh !== H) await page.setViewportSize({ width: W, height: H });
}

async function userRow(page, email) {
  await page.fill('#f-search', email);
  await page.locator('#u-count', { hasText: 'Users (1)' }).waitFor();
  return page.locator('#u-table tbody tr', { hasText: email });
}

async function moreMenu(page, row, item, shotName) {
  await row.locator('[data-more]').click();
  const menu = page.locator('body > .menu');
  await menu.waitFor();
  if (shotName) await snap(page, shotName, { clip: ['#u-table table thead', row, menu], pad: 14 });
  await menu.locator('button', { hasText: item }).click();
}

/* ---------------- the walkthrough ---------------- */

async function superAdmin(page) {
  console.log('Super Admin');
  await page.goto('/login.html');
  await page.waitForLoadState('networkidle');
  await page.fill('#email', USERS.superadmin[0]);
  await page.fill('#password', USERS.superadmin[1]);
  await snap(page, 'login', { clip: '.auth-card', pad: 30, marks: ['#email', '#password', '#btn-login'] });
  await page.click('#btn-login');
  await page.waitForURL(/superadmin-dashboard/);
  await open(page, '/modernization/superadmin-dashboard.html');
  await snap(page, 'sa-dashboard', { full: true, marks: ['.sidebar .nav', '.topbar .top-user', '.page-actions', '#page > .grid.g-4',
    '.card:has(#by-role)', '.card:has(#recent-activity)', '.card:has(#access-table)'] });
  // the user menu (top right): profile, change password, logout
  await page.click('#btn-user');
  await page.locator('body > .menu').waitFor();
  await page.addStyleTag({ content: '#content { visibility: hidden !important; }' });   // only the menu, not the page behind it
  await snap(page, 'user-menu', { clip: ['.topbar .top-user', 'body > .menu'], pad: 6 });
  await page.mouse.click(700, 500);

  await open(page, '/modernization/users.html');
  await snap(page, 'sa-users', { full: true, marks: ['#f-search', '#f-role', '#btn-search', '#btn-add', '#u-table table thead',
    { sel: '#u-table tbody tr:first-child td:last-child', at: 'tr' }, '#u-table .table-foot'] });

  // Add user -> the server makes the temporary password
  await page.click('#btn-add');
  await page.fill('#uf-name', NEW_USER.name);
  await page.fill('#uf-email', NEW_USER.email);
  await page.fill('#uf-phone', NEW_USER.phone);
  await page.selectOption('#uf-role', 'Architect');
  await snap(page, 'sa-add-user', { clip: '.modal', marks: ['#uf-name', '#uf-email', '#uf-phone', '#uf-role', '#uf-submit'] });
  await page.click('#uf-submit');
  await page.locator('.modal h2', { hasText: 'User Created' }).waitFor();
  await snap(page, 'sa-user-created', { clip: '.modal', marks: ['#created-msg', '#demo-temp', '#copy-details'] });
  await page.click('#details-ok');

  // Edit user
  let row = await userRow(page, NEW_USER.email);
  await moreMenu(page, row, 'Edit User', 'sa-more-menu');
  await page.fill('#uf-phone', '9876501234');
  await snap(page, 'sa-edit-user', { clip: '.modal' });
  await page.click('#uf-submit');
  await waitToast(page, 'updated');

  // Change role
  await row.locator('[data-edit]').click();
  await page.selectOption('#er-role', 'Admin');
  await page.fill('#er-reason', 'Moved to the enterprise onboarding team');
  await snap(page, 'sa-change-role', { clip: '.modal', marks: ['#er-role', '#er-reason'] });
  await page.click('#er-submit');
  await waitToast(page, 'is now Admin');

  // Deactivate, then activate again
  await moreMenu(page, row, 'Deactivate User');
  await page.locator('.modal', { hasText: 'deactivate' }).waitFor();
  await snap(page, 'sa-deactivate', { clip: '.modal' });
  await page.click('#modal-ok');
  await waitToast(page, 'deactivated');
  await page.waitForTimeout(300);
  await snap(page, 'sa-inactive-row', { clip: ['#u-table table thead', row], pad: 14 });
  await moreMenu(page, row, 'Activate User');
  await page.click('#modal-ok');
  await waitToast(page, 'activated');

  // Reset password
  row = await userRow(page, NEW_USER.email);
  await moreMenu(page, row, 'Reset Password');
  await page.locator('.modal h2', { hasText: 'Password Reset' }).waitFor();
  await snap(page, 'sa-reset-password', { clip: '.modal', marks: ['#temp-pw'] });
  const temp = (await page.locator('#temp-pw').innerText()).trim();
  await page.click('#details-ok');
  await logout(page);

  // the user signs in with the temporary password and must change it first
  await login(page, [NEW_USER.email, temp]);
  await page.waitForURL(/profile\.html/);
  await page.waitForTimeout(600);
  await snap(page, 'sa-forced-change', { clip: '#page', pad: 16, marks: ['#forced-box'] });
  await logout(page);

  // Audit logs
  await login(page, 'superadmin');
  await open(page, '/modernization/audit-logs.html');
  await snap(page, 'sa-audit', { full: true, marks: ['#f-search', '#f-action', '#f-user', '#btn-clear', '#log-table table thead', '#log-table .table-foot'] });
  await logout(page);
}

/** A visitor books a demo on the public home page (no login); the Admin sees it on the Appointments page. */
async function visitorBooks(page) {
  console.log('Visitor books an appointment');
  const d = new Date(Date.now() + 14 * 86400000);
  const day = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  await page.goto('/index.html');
  await page.waitForLoadState('networkidle');
  await page.click('#btn-appointment');
  await page.fill('#ap-name', 'Kavya Reddy');
  await page.fill('#ap-email', 'kavya.reddy@adventureworks.com');
  await page.selectOption('#ap-product', 'Application Modernization - EMDT');
  await page.fill('#ap-date', day);
  await snap(page, 'pub-book-appointment', { clip: '.modal', marks: ['#ap-name', '#ap-product', '#ap-date', '#ap-submit'] });
  await page.click('#ap-submit');
  await page.locator('#ap-success').waitFor();
  await snap(page, 'pub-appointment-saved', { clip: '.modal', marks: ['#ap-success'] });
  await page.click('#ap-ok');
  // two more requests from other visitors (straight to the public API), so the Admin's list has some history
  for (const v of [{ fullName: 'Arjun Menon', workEmail: 'arjun.menon@fabrikam.com', product: 'Cloud Governance', days: 7 },
                   { fullName: 'Meera Iyer', workEmail: 'meera.iyer@contoso.com', product: 'Both', days: 21 }]) {
    const t = new Date(Date.now() + v.days * 86400000);
    const r = await page.request.post(API + '/api/appointments', { data: { fullName: v.fullName, workEmail: v.workEmail, product: v.product,
      preferredDate: t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0') } });
    if (r.status() !== 201) problems.push('extra appointment: ' + r.status());
  }
}

async function admin(page) {
  console.log('Admin');
  await login(page, 'admin');
  await open(page, '/modernization/admin-dashboard.html');
  await snap(page, 'ad-dashboard', { full: true, marks: ['#btn-register', '#kpis', '.card:has(#ent-table) .filters', '#ent-table table thead', '.card:has(#cat-donut)'] });

  // Register a new enterprise
  await page.click('#btn-register');
  await page.fill('#e-name', NEW_ENT.name);
  await page.selectOption('#e-industry', 'Other');
  await page.fill('#e-city', NEW_ENT.city);
  await page.fill('#e-contact', NEW_ENT.contact);
  await page.fill('#e-email', NEW_ENT.email);
  await page.fill('#e-phone', NEW_ENT.phone);
  await snap(page, 'ad-register-enterprise', { clip: '.modal' });
  await page.click('#e-submit');
  await page.waitForURL(/classification\.html\?ent=ENT-\d+/);
  const ent = new URL(page.url()).searchParams.get('ent');
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(500);

  // Classification (EMSI)
  const fill = { '#c-totalApps': '40', '#c-deps': '65', '#c-apis': '24', '#c-loc': '1800000', '#c-dbs': '6', '#c-storageGB': '2048',
    '#c-envs': '4', '#c-units': '5', '#c-users': '350', '#c-crit-low': '12', '#c-crit-medium': '14', '#c-crit-high': '9', '#c-crit-critical': '5' };
  for (const [k, v] of Object.entries(fill)) await page.fill(k, v);
  await page.selectOption('#c-cloud', 'Hybrid Cloud');
  for (const t of ['Java', '.NET']) await page.check(`input[name="tech"][value="${t}"]`);
  for (const p of ['GDPR', 'ISO 27001']) await page.check(`input[name="policy"][value="${p}"]`);
  const put = page.waitForResponse(r => r.url().includes('/api/classifications/') && r.request().method() === 'PUT');
  await page.click('#btn-calc');
  await put;
  await page.waitForTimeout(600);
  await snap(page, 'ad-classification', { full: true, marks: ['#ent-picker', '#cls-form .section-title', '#c-techs',
    '#cls-form .section-title:has-text("Application Criticality")', '#btn-calc', '#result-card'] });

  // the new enterprise now shows as classified
  await open(page, '/modernization/enterprise.html?ent=' + ent);
  await snap(page, 'ad-enterprise-new', {});

  // Enterprise details (a seeded enterprise with a full landscape)
  await open(page, '/modernization/enterprise.html?ent=ENT-001');
  await snap(page, 'ad-enterprise', { full: true, marks: ['.page-actions', '#kpis', '.card:has(#reg)', '.card:has(#class-box)', '.card:has(#inputs)', '#go-apps'] });

  // Application inventory
  await open(page, '/modernization/applications.html?ent=ENT-001');
  await snap(page, 'ad-applications', { full: true, marks: ['#ent-picker', '#btn-register', '#cat-strip', '#kpis', '.card:has(#app-table) .filters',
    '#app-table table thead', { sel: '#app-table tbody tr:first-child td:last-child', at: 'tr' }] });
  const tfp = page.locator('#app-table tbody tr', { hasText: 'Trade Finance Portal' });
  await tfp.locator('[data-view]').click();
  await page.locator('.modal').waitFor();
  await page.waitForTimeout(300);
  await snap(page, 'ad-application-view', { clip: '.modal' });
  await page.locator('.modal-foot button', { hasText: 'Close' }).click();

  // Register application
  await page.click('#btn-register');
  await page.waitForURL(/register-application\.html/);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(400);
  await page.fill('#a-name', NEW_APP);
  await page.fill('#a-unit', 'Treasury');
  await page.fill('#a-owner', 'Treasury Tech Team');
  await page.selectOption('#a-status', 'Active');
  await page.selectOption('#a-deployment', 'Private Cloud');
  await page.selectOption('#a-tech', '.NET');
  await page.fill('#a-framework', '.NET Framework 4.5');
  await page.check('input[name="support"][value="Extended"]');
  await page.fill('#a-age', '9');
  await page.check('input[name="doc"][value="Average"]');
  await page.check('input[name="complexity"][value="Medium"]');
  await page.fill('#a-loc', '320000');
  await page.check('input[name="crit"][value="High"]');
  await page.check('input[name="sensitive"][value="Yes"]');
  await page.fill('#a-security', '3');
  await page.check('input[name="downtime"][value="Low"]');
  await page.fill('#a-compliance', '2');
  await snap(page, 'ad-register-application', { full: true, marks: ['#app-form .section-title',
    '#app-form .section-title:has-text("Technical Details")', '#app-form .section-title:has-text("Business")', '#btn-save-continue', '#btn-save', 'aside.guide'] });
  await page.click('#btn-save');
  await page.waitForURL(/applications\.html/);
  await page.waitForLoadState('networkidle');

  // Dependencies
  await open(page, '/modernization/dependencies.html?ent=ENT-001');
  await snap(page, 'ad-dependencies', { full: true, marks: ['#kpis', '#btn-add-node', '#f-node-app', '#btn-add-link', '.card:has(#link-table) .filters',
    '#link-table table thead', '.card:has(#result-table)'] });
  await page.click('#btn-add-node');
  await page.selectOption('#n-type', 'Service');
  await page.selectOption('#n-app', { label: NEW_APP });
  await page.fill('#n-name', 'Treasury Rates Service');
  await snap(page, 'ad-add-component', { clip: '.modal' });
  await page.click('#n-submit');
  await waitToast(page, 'added');

  const codes = await page.evaluate(([app]) => {
    const apps = SS.EM.load('apps'), nodes = SS.EM.load('nodes');
    const a = apps.filter(x => x.name === app)[0];
    const core = apps.filter(x => x.name === 'Core Banking')[0];
    return { app: a.id, target: core ? core.id : apps[0].id };
  }, [NEW_APP]);
  await page.click('#btn-add-link');
  await page.selectOption('#l-source', codes.app);
  await page.selectOption('#l-target', codes.target);
  await page.check('input[name="lcrit"][value="High"]');
  await page.fill('#l-desc', 'Reads account balances every hour');
  await snap(page, 'ad-add-dependency', { clip: '.modal' });
  await page.click('#l-submit');
  await waitToast(page, 'Dependency DEP-');

  // Digital twin
  await open(page, '/modernization/digital-twin.html?ent=ENT-001');
  await page.locator('#twin-svg .g-node', { hasText: 'Trade Finance Portal' }).first().click();
  await page.waitForTimeout(500);
  await snap(page, 'ad-twin', { full: true, marks: ['.card .filters', '.toolbar', '.legend', '#graph', '#detail'] });

  // Appointments booked on the home page (Account › Appointments, Admin only)
  await open(page, '/modernization/appointments.html');
  await page.locator('#ap-table tbody tr .badge').first().waitFor();
  // the oldest request was already followed up: Mark As > Contacted (the real UI call)
  await page.locator('#ap-table tbody tr', { hasText: 'Arjun Menon' }).locator('select').selectOption('Contacted');
  await waitToast(page, 'marked as Contacted');
  await page.locator('#ap-table tbody tr', { hasText: 'Arjun Menon' }).locator('.badge', { hasText: 'Contacted' }).waitFor();
  await snap(page, 'ad-appointments', { height: 620, marks: ['.nav a[data-nav="appointments"]', '#filter-form',
    '#ap-table table thead', '#ap-table tbody tr:first-child .badge', { sel: '#ap-table tbody tr:first-child select', at: 'tr' }] });
  await logout(page);
}

async function architect(page) {
  console.log('Architect');
  await login(page, 'architect');
  await open(page, '/modernization/architect-dashboard.html');
  await snap(page, 'ar-dashboard', { full: true, marks: ['#kpis', '#ent-table table thead', '.card:has(#assess-table)', '.card:has(#sim-table)', '.card:has(#plan-table)'] });

  await open(page, '/modernization/applications.html?ent=ENT-001');
  const target = page.locator('#app-table tbody tr', { hasText: 'Customer360' });
  await snap(page, 'ar-applications', { full: true, marks: ['#ent-picker', '#page-sub', '#kpis', { sel: target.locator('[data-assess]'), at: 'tr' }] });
  await target.locator('[data-assess]').click();
  await page.waitForURL(/assessments\.html\?app=/);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(400);
  await snap(page, 'ar-assess-before', { marks: ['#status-badge', '#app-select', '#btn-run', '.card:has(#summary)'] });
  const [res] = await Promise.all([page.waitForResponse(r => r.url().endsWith('/api/assessments') && r.request().method() === 'POST'), page.click('#btn-run')]);
  if (res.status() !== 200) problems.push('assessment POST ' + res.status());
  await page.waitForTimeout(800);
  await snap(page, 'ar-assessment', { full: true, marks: ['#status-badge', '#btn-run', '.card:has(#summary)', '.card:has(#td-factors)', '.card:has(#gr-factors)', '#next-box', '.card:has(#history)'] });

  // Simulation
  await page.click('#btn-continue');
  await page.waitForURL(/simulation\.html/);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(400);
  await page.check('input[name="strategy"][value="Replatform"]');
  const [sres] = await Promise.all([page.waitForResponse(r => r.url().endsWith('/api/simulations') && r.request().method() === 'POST'), page.click('#btn-run')]);
  const sim = await sres.json();
  await page.waitForTimeout(900);
  await snap(page, 'ar-simulation', { full: true, marks: ['#s-app', '#app-summary', '#s-strategy', '#btn-run', '#metrics', '#impact-graph', '#reco', '#btn-create-plan', '.card:has(#history)'] });

  // Create plan
  await page.click('#btn-create-plan');
  await page.waitForURL(/create-plan\.html\?sim=/);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(500);
  await page.fill('#p-notes', 'Replatforming moves Customer360 to managed cloud services with little code change. Start after the year-end freeze.');
  await snap(page, 'ar-create-plan', { full: true, marks: ['.card:has(#summary)', '#snapshot', '#p-name', '#p-notes', '.card:has(#info)', '#affected', '#phases', '#actions'] });
  await page.click('#btn-submit');
  await page.locator('.modal', { hasText: 'locked' }).waitFor();
  await snap(page, 'ar-submit-confirm', { clip: '.modal' });
  await page.click('#modal-ok');
  await page.waitForURL(/plans\.html/);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(500);
  const planRow = page.locator('#plan-table tbody tr', { hasText: 'Customer360' }).first();
  await snap(page, 'ar-plans', { full: true });
  await planRow.getByText('View').click();
  await page.waitForURL(/create-plan\.html\?plan=/);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(500);
  await snap(page, 'ar-plan-readonly', { clip: ['.page-head', '.card:has(#summary)'], pad: 16, marks: ['#status-badge', '#decision-card'] });
  await logout(page);
  return sim;
}

async function executive(page) {
  console.log('Executive');
  await login(page, 'executive');
  await open(page, '/modernization/executive-dashboard.html');
  const ourRow = page.locator('#plans-table tbody tr', { hasText: 'Customer360' }).first();
  await snap(page, 'ex-dashboard', { full: true, marks: ['#kpis', '#f-status', '#f-risk', '#f-ent', '#btn-apply', '#showing', '#plans-table table thead', { sel: ourRow.getByText('Review'), at: 'tr' }] });
  const planId = (await ourRow.locator('td').first().innerText()).trim().split(/\s/)[0];
  await ourRow.getByText('Review').click();
  await page.waitForURL(/review-plan\.html\?id=/);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(600);
  await snap(page, 'ex-review', { full: true, marks: ['#status-badge', '.card:has(#summary)', '.card:has(#details)', '.card:has(#reco)', '.card:has(#affected)', '.card:has(#phases)', '#decision-card'] });

  // Reject without a reason -> the message under the comment box
  await page.click('#btn-reject');
  await page.locator('.field:has(#note) .error-text', { hasText: 'reason' }).waitFor();
  await snap(page, 'ex-reject-needs-reason', { clip: '#decision-card', pad: 16 });

  // Approve (comment optional)
  await page.fill('#note', 'Approved. Start in January after the year-end freeze.');
  await page.click('#btn-approve');
  await page.locator('.modal').waitFor();
  await snap(page, 'ex-approve-confirm', { clip: '.modal' });
  await page.click('#modal-ok');
  await page.locator('#status-badge', { hasText: 'Approved' }).waitFor();
  await page.waitForTimeout(600);
  await snap(page, 'ex-approved', { clip: ['.page-head', '.card:has(#details)', '.card:has(#reco)'], pad: 16, marks: ['#status-badge', '.card:has(#details)'] });

  // Reject another submitted plan with a reason
  await open(page, '/modernization/executive-dashboard.html');
  const other = page.locator('#plans-table tbody tr', { hasText: 'Reporting Hub' }).first();
  await other.getByText('Review').click();
  await page.waitForURL(/review-plan\.html\?id=/);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(500);
  await page.fill('#note', 'Rehosting keeps the old reporting engine. Please compare with a Replatform plan first.');
  await page.click('#btn-reject');
  await page.locator('.modal').waitFor();
  await snap(page, 'ex-reject-confirm', { clip: '.modal' });
  await page.click('#modal-ok');
  await page.locator('#status-badge', { hasText: 'Rejected' }).waitFor();
  await page.waitForTimeout(500);

  // History: all decided plans
  await open(page, '/modernization/executive-dashboard.html');
  await page.selectOption('#f-status', '');
  await page.click('#btn-apply');
  await page.waitForTimeout(500);
  await snap(page, 'ex-history', { full: true, marks: ['[data-kpi="Approved"]', '[data-kpi="Rejected"]', '#showing', { sel: '#plans-table tbody tr:first-child td:last-child', at: 'tr' }] });
  await logout(page);
  return planId;
}

async function architectSeesDecision(page) {
  console.log('Architect sees the decision');
  await login(page, 'architect');
  await open(page, '/modernization/plans.html');
  const decided = page.locator('#plan-table tbody tr', { hasText: 'Customer360' }).first();
  await snap(page, 'ar-plans-after', { full: true, marks: ['#btn-new', '#kpis', '#f-search', '#f-status', '#plan-table table thead',
    { sel: decided.locator('td').nth(6), at: 'tr' }, { sel: page.locator('#plan-table tbody tr', { hasText: 'DRAFT' }).first().locator('td:last-child'), at: 'tr' }] });
  await logout(page);
}

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, baseURL: BASE, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', e => problems.push('JS error: ' + e.message));
  // every toast text is logged, so a run can be checked for unexpected messages
  await ctx.addInitScript(() => {
    new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => {
      if (n.classList && n.classList.contains('toast')) console.log('TOAST: ' + n.textContent);
    }))).observe(document, { childList: true, subtree: true });
  });
  page.on('console', m => { if (m.text().startsWith('TOAST: ')) toasts.push(m.text().slice(7)); });
  page.on('response', r => { if (r.url().includes('/api/') && r.status() >= 400) problems.push(`API ${r.status()} ${r.request().method()} ${r.url()}`); });
  try {
    await superAdmin(page);
    await visitorBooks(page);
    await admin(page);
    await architect(page);
    await executive(page);
    await architectSeesDecision(page);
  } catch (e) {
    problems.push('FAILED: ' + e.stack);
    await page.screenshot({ path: path.join(OUT, 'failure.jpg'), type: 'jpeg', quality: 60 }).catch(() => {});
  }
  fs.writeFileSync(path.join(SHOTS, 'manifest.json'), JSON.stringify(manifest, null, 1));
  await browser.close();
  console.log(Object.keys(manifest).length + ' screenshots in ' + SHOTS);
  console.log('Toasts seen:\n  ' + toasts.join('\n  '));
  if (problems.length) { console.log('PROBLEMS:\n' + problems.join('\n')); process.exitCode = 1; }
})();

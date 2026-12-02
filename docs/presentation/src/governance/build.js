// SecureShift Governance presenter guide - step 2: guide.html + screenshots + facts -> ONE A4 PDF.
//
//   node build.js --shots <folder made by capture.js> [--out ../../SecureShift_Governance_Guide.pdf] [--work <folder>]
//
// - {{tokens}} in guide.html are replaced with real data: screenshots, code cut out of the repository files at build
//   time (so the code in the PDF is always the real code), facts.json (API answers, decoded JWT, SQL from the API log).
// - The flow of blocks is laid out on explicit A4 pages (210 x 297 mm) in the browser; a block that does not fit moves
//   to the next page, headings stay with the block after them. Overflowing blocks are reported (exit code 2).
// - Printed with Playwright page.pdf (A4, printBackground). Screenshots stay outside the repository (--shots).
'use strict';
const fs = require('fs');
const path = require('path');

const HERE = __dirname;
const REPO = path.resolve(HERE, '../../../..');
const { chromium } = require(path.join(REPO, 'tests/web/node_modules/@playwright/test'));

function arg(name, def) { const i = process.argv.indexOf('--' + name); return i > -1 ? process.argv[i + 1] : def; }
const SHOTS = path.resolve(arg('shots', 'shots'));
const OUT = path.resolve(arg('out', path.join(REPO, 'docs/presentation/SecureShift_Governance_Guide.pdf')));
const WORK = path.resolve(arg('work', path.join(SHOTS, '..', 'build')));
const DSF = 1.25;   // capture.js deviceScaleFactor

const facts = JSON.parse(fs.readFileSync(path.join(SHOTS, 'facts.json'), 'utf8'));
const readShot = f => { try { return fs.readFileSync(path.join(SHOTS, f), 'utf8').replace(/\r/g, ''); } catch { return ''; } };
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/* ---------------- JPEG size (SOF marker) ---------------- */
function jpegSize(file) {
  const b = fs.readFileSync(file);
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1];
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
    i += 2 + b.readUInt16BE(i + 2);
  }
  throw new Error('no JPEG size: ' + file);
}

/* ---------------- code excerpts: cut from the real files ---------------- */
function dedent(lines) {
  const ind = Math.min(...lines.filter(l => l.trim()).map(l => l.match(/^ */)[0].length));
  return lines.map(l => l.slice(ind)).join('\n');
}
function excerpt(file, from, to, opts = {}) {
  const lines = fs.readFileSync(path.join(REPO, file), 'utf8').replace(/\r/g, '').split('\n');
  const s = lines.findIndex(l => from.test(l));
  if (s < 0) throw new Error(`excerpt start not found in ${file}: ${from}`);
  let e = s;
  if (typeof to === 'number') e = s + to - 1;
  else if (to) { e = lines.findIndex((l, k) => k > s && to.test(l)); if (e < 0) throw new Error(`excerpt end not found in ${file}: ${to}`); }
  let part = lines.slice(s - (opts.before || 0), e + 1);
  if (opts.drop) part = part.filter(l => !opts.drop.test(l));
  return { text: dedent(part), file, line: s + 1 - (opts.before || 0) };
}
const API = 'frontend/js/api.js';
const GOVC = 'backend/src/SecureShift.Api/Controllers/GovernanceControllers.cs';
const GOVS = 'backend/src/SecureShift.Application/Services/Governance/GovernanceService.cs';
const SCORE = 'backend/src/SecureShift.Application/Services/Governance/GovernanceScoring.cs';
const ANAL = 'backend/src/SecureShift.Application/Services/Governance/AnalysisService.cs';
const SEC = 'backend/src/SecureShift.Api/Security/Security.cs';
const PROGRAM = 'backend/src/SecureShift.Api/Program.cs';
const EX = {
  apiRequest: excerpt(API, /^  function request\(method, path, body, form\)/, /^  }$/),
  configJs: excerpt('frontend/js/config.js', /^window\.SS_CONFIG = /, 1),
  apiBase: excerpt(API, /where the API is: js\/config\.js/, /SS\.apiUrl = function/),
  corsSetup: excerpt(PROGRAM, /^\/\/ CORS: the pages come from another origin/, /\.WithExposedHeaders/),
  corsUse: excerpt(PROGRAM, /^\/\/ first, so every answer/, 2),
  apiSession: excerpt(API, /^  SS\.session = \{/, /^  };$/),
  ctrlGenerate: excerpt(GOVC, /<summary>"Generate New Report" from the latest analysis/, /^    }$/),
  svcGenerate: excerpt(GOVS, /<summary>reports\.js "Generate New Report"/, /^    }$/),
  svcIdentities: excerpt(GOVS, /<summary>Identities page: dev\."vw_IdentityRisk"/, /^    }$/),
  ctrlIdentities: excerpt(GOVC, /<summary>The identities of one analysis, highest score first/, /^    }$/),
  scoring: excerpt(SCORE, /public static int UnusedRatio/, /public static string RiskOf/, { before: 1 }),
  matches: excerpt(SCORE, /public static bool Matches/, /^    }$/),
  category: excerpt(SCORE, /public static string\? CategoryOf/, /^    }$/),
  severity: excerpt(SCORE, /public static string SeverityOf/, /};$/),
  rare: excerpt(ANAL, /var rare = u\.Count < rules\.RareThreshold;/, 5),
  roleIf: excerpt(ANAL, /least-privilege role: only for over-privileged identities/, 2),
  tokenCreate: excerpt(SEC, /public \(string Token, DateTime ExpiresUtc\) Create\(User user\)/, /^    }$/),
  activeUser: excerpt(SEC, /protected override async Task HandleRequirementAsync/, /^    }$/),
  jwtValidate: excerpt(SEC, /o\.TokenValidationParameters = new TokenValidationParameters/, /};$/),
  reportsJs: excerpt('frontend/governance/js/reports.js', /var companyId = Number\(SS\.\$\("#g-company", root\)\.value\);/, /SS\.api\.formError\(root, err\)/),
  loginJs: excerpt('frontend/js/pages/login.js', /SS\.api\.post\("\/api\/auth\/login"/, /SS\.go\(s\.mustChangePassword/),
  addCompany: excerpt(GOVS, /Validation\.ThrowIfAny\(/, /\("Subscriptions"/),
  checkPeriod: excerpt('backend/src/SecureShift.Application/Services/Governance/GovernanceInput.cs', /public static string CheckPeriod/, /^    }$/),
  saveRules: excerpt(GOVS, /if \(wUnused \+ wHighRisk \+ wScope != 100\)/, 3),
  patternCheck: excerpt(GOVS, /public static string CheckPattern/, /^    }$/),
  viewDef: excerpt('backend/database/postgres/01_create_secureshift_in_dev.sql', /^CREATE VIEW dev\."vw_IdentityRisk"/, /;$/),
  loginCtrl: excerpt('backend/src/SecureShift.Api/Controllers/AuthController.cs', /var result = await auth\.LoginAsync\(body\.Email/, /return new LoginResponse/),
};

/* ---------------- SQL from the API log ---------------- */
function parseLog(text) {
  const out = [];
  const lines = text.replace(/\r/g, '').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/^(info|dbug|warn|fail): /.test(l)) {
      const msg = (lines[i + 1] || '').trim();
      if (/Executed DbCommand/.test(msg)) {
        const sql = [];
        let k = i + 2;
        while (k < lines.length && !/^(info|dbug|warn|fail): /.test(lines[k])) { if (lines[k].trim()) sql.push(lines[k].replace(/^ {6}/, '')); k++; }
        out.push({ type: 'sql', ms: (msg.match(/\((\d+)ms\)/) || [])[1], params: (msg.match(/Parameters=\[(.*?)\], CommandType/) || [])[1] || '', sql: sql.join('\n') });
        i = k - 1;
      } else if (/Microsoft\.EntityFrameworkCore\.Database\.Transaction/.test(l)) out.push({ type: 'tx', text: msg });
    }
  }
  return out;
}
/* long column lists -> the first few columns + "..." (marked as shortened in the guide) */
function shortCols(sql, keep = 4) {
  return sql.replace(/^SELECT (.+)$/m, (m, cols) => {
    const list = cols.split(', ');
    return list.length > keep + 1 ? 'SELECT ' + list.slice(0, keep).join(', ') + ', ... (' + list.length + ' columns)' : m;
  });
}
function commentFor(sql) {
  if (/FROM dev\."Users" AS u\s+INNER JOIN dev\."Roles"/.test(sql)) return '-- ActiveUserHandler: is user 25 still there, Active, still a Cloud Admin? (every request)';
  if (/FROM dev\."Companies" AS c\s+WHERE/.test(sql)) return '-- the company must exist';
  if (/FROM dev\."Analyses" AS a\s+WHERE a\."CompanyId"/.test(sql)) return '-- the latest analysis of the company';
  if (/^SELECT r\."Code"\s+FROM dev\."Reports"/.test(sql)) return '-- all report codes: the new code = highest number + 1';
  if (/INSERT INTO dev\."AuditLogs"/.test(sql) && /INSERT INTO dev\."Reports"/.test(sql)) return '-- SaveChangesAsync(): the 2 new rows in ONE batch';
  if (/FROM dev\."Reports" AS r\s+INNER JOIN/.test(sql)) return '-- fresh read of the new report for the answer (gov.ReportAsync)';
  if (/vw_IdentityRisk/.test(sql)) return '-- GovernanceService.IdentitiesAsync: the identities of one analysis';
  return '';
}
function sqlGenerate() {
  const ev = parseLog(facts.sqlGenerate || '');
  const out = [];
  let committed = false;
  for (const e of ev) {
    if (e.type === 'tx') {
      if (/^Began transaction/.test(e.text)) out.push('', 'BEGIN;  -- EF log: "' + e.text + '"  (db.Database.BeginTransactionAsync())');
      else if (/^Created transaction savepoint/.test(e.text)) out.push('-- EF log: "Created transaction savepoint." (SaveChanges inside our own transaction)');
      else if (/^Committed transaction/.test(e.text)) { out.push('COMMIT; -- EF log: "' + e.text + '"  (tx.CommitAsync())'); committed = true; }
      continue;
    }
    const c = commentFor(e.sql);
    out.push('', c, shortCols(e.sql) + (/;\s*$/.test(e.sql) ? '' : ';'));
    if (committed && /FROM dev\."Reports" AS r\s+INNER JOIN/.test(e.sql)) break;
  }
  return out.join('\n').replace(/^\n+/, '').replace(/\n{3,}/g, '\n\n');
}
function sqlIdentities() {
  const e = parseLog(facts.sqlIdentities || '').filter(x => x.type === 'sql' && /vw_IdentityRisk/.test(x.sql)).pop();
  return e ? `-- Executed DbCommand (${e.ms}ms) [Parameters=[${e.params}]]\n` + e.sql + ';' : '';
}

/* ---------------- samples (the real files) ---------------- */
const S = f => JSON.parse(fs.readFileSync(path.join(REPO, 'backend/samples/governance', f), 'utf8'));
const arr = x => Array.isArray(x) ? x : x.value;
const assigns = arr(S('role-assignments.json'));
const events = arr(S('activity-log-90d.json'));
const catalog = arr(S('roles-catalog.json'));
const svcA = assigns.find(a => a.principalName === 'svc-webapp-deploy');
const svcE = events.find(e => e.caller === 'svc-webapp-deploy' && /sites\/write$/.test(e.operationName.value)) || events.find(e => e.caller === 'svc-webapp-deploy');
const contributor = catalog.find(r => r.roleName === 'Contributor');
function catalogSnippet() {
  const acts = contributor.permissions[0].actions;
  const j = JSON.stringify({ ...contributor, permissions: [{ actions: ['__A__'], notActions: contributor.permissions[0].notActions || [] }] }, null, 2);
  return j.replace('"__A__"', acts.slice(0, 5).map(a => JSON.stringify(a)).join(',\n        ') + ',\n        "... ' + (acts.length - 5) + ' more actions (' + acts.length + ' in total)"');
}

/* ---------------- tokens ---------------- */
function get(obj, p) { return p.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj); }
function code(text, lang, src) {
  return `<div class="code"${lang ? ` data-lang="${esc(lang)}"` : ''}>${src ? `<div class="src">${esc(src)}</div>` : ''}<pre>${esc(text)}</pre></div>`;
}
function imgTag(name, widthMm, maxH = 150) {
  const file = path.join(SHOTS, name + '.jpg');
  if (!fs.existsSync(file)) throw new Error('missing screenshot ' + name);
  const { w, h } = jpegSize(file);
  const css = w / DSF;
  let mm = widthMm ? Number(widthMm) : css >= 1000 ? 172 : Math.min(172, css * 0.19);
  if (mm * h / w > maxH) mm = maxH * w / h;
  return `<img src="${'file:///' + file.replace(/\\/g, '/')}" style="width:${mm.toFixed(1)}mm" alt="${esc(name)}">`;
}
/* a screenshot cut to the part between x0 and x1 (fractions of its width), shown widthMm wide */
function cropTag(name, widthMm, x0, x1) {
  const file = path.join(SHOTS, name + '.jpg');
  const { w, h } = jpegSize(file);
  const full = widthMm / (x1 - x0);
  const height = full * h / w;
  return `<span class="crop" style="width:${widthMm.toFixed(1)}mm;height:${height.toFixed(1)}mm"><img src="${'file:///' + file.split(path.sep).join('/')}" style="width:${full.toFixed(1)}mm;margin-left:-${(full * x0).toFixed(1)}mm" alt="${esc(name)}"></span>`;
}
const jwt = facts.jwt;
const http = facts.http;
const fmtTime = s => new Date(s * 1000).toISOString().replace('T', ' ').replace('.000Z', ' UTC');
const TOKENS = {
  jwtHeader: () => code(JSON.stringify(jwt.header, null, 2), 'JSON - header (part 1)'),
  jwtPayload: () => code(JSON.stringify({ ...jwt.payload, jti: jwt.payload.jti.slice(0, 8) + '...' }, null, 2), 'JSON - payload (part 2)'),
  jwtStart: () => esc(jwt.start),
  jwtLen: () => String(jwt.length),
  jwtNbf: () => fmtTime(jwt.payload.nbf),
  jwtExp: () => fmtTime(jwt.payload.exp),
  jwtHours: () => String((jwt.payload.exp - jwt.payload.nbf) / 3600),
  httpRows: () => [
    ['GET /api/companies with <b>no token</b>', http.noToken],
    ['GET /api/companies with the Cloud Admin token, <b>last 3 characters changed</b> (signature no longer matches)', http.tampered],
    ['GET /api/companies with the <b>Executive</b> token (Shivanand Kumatekar)', http.executive],
    ['GET /api/companies with the token of a user who still has a <b>temporary password</b> (Rohan Kapoor)', http.temporary],
    ['GET /api/auth/me with that same temporary-password token ([AllowTemporaryPassword])', http.temporaryMe],
    ['POST /api/auth/login with the Cloud Admin email and a <b>wrong password</b>', http.wrongLogin],
    ['GET /api/companies with the <b>Cloud Admin</b> token', http.cloudOk],
  ].map(([what, r]) => `<tr><td>${what}</td><td class="st s${String(r.status)[0]}">${r.status}</td><td>${r.status === 200
    ? (r.body.count != null ? `a JSON list of ${r.body.count} companies` : esc(JSON.stringify(r.body)))
    : `<b>${esc(r.body.title)}</b>: ${esc(r.body.detail)}`}</td></tr>`).join(''),
  sampleAssign: () => code(JSON.stringify(svcA, null, 2), 'role-assignments.json - 1 of ' + assigns.length + ' records (svc-webapp-deploy)'),
  sampleEvent: () => code(JSON.stringify(svcE, null, 2), 'activity-log-90d.json - 1 of ' + events.length.toLocaleString('en-US') + ' events'),
  sampleRole: () => code(catalogSnippet(), 'roles-catalog.json - 1 of ' + catalog.length + ' roles (shortened list of actions)'),
  assignCount: () => String(assigns.length),
  eventCount: () => events.length.toLocaleString('en-US'),
  roleCount: () => String(catalog.length),
  contribCount: () => String(contributor.permissions[0].actions.length),
  sqlGenerate: () => code(sqlGenerate(), 'SQL - from the API log (Microsoft.EntityFrameworkCore.Database.Command / .Transaction), long column lists shortened'),
  sqlIdentities: () => code(sqlIdentities(), 'SQL - from the API log when the Identities page opened'),
  dbExample: () => code(readShot('db-example.txt').trimEnd(), 'psql output on the demo database'),
  genRequest: () => code(`POST /api/reports HTTP/1.1\nHost: localhost:5080\nAuthorization: ${facts.generate.requestHeaders.authorization}\nContent-Type: ${facts.generate.requestHeaders['content-type']}\n\n${JSON.stringify(facts.generate.request)}`, 'HTTP request sent by js/api.js'),
  genResponse: () => code(`HTTP/1.1 ${facts.generate.status} OK\nContent-Type: application/json; charset=utf-8\n\n${JSON.stringify(facts.generate.response, null, 2)}`, 'HTTP response (real, from the demo run)'),
  runInsertTotal: () => Object.values(facts.sqlRun.inserts).reduce((a, b) => a + b, 0).toLocaleString('en-US'),
  runCommands: () => String(facts.sqlRun.commands),
  runInserts: () => Object.entries(facts.sqlRun.inserts).sort((a, b) => b[1] - a[1]).map(([t, n]) => `<tr><td class="mono">dev."${t}"</td><td class="num">${n.toLocaleString('en-US')}</td></tr>`).join(''),
  auditRows: () => readShot('db-audit.txt').trim().split('\n').map(l => { const [a, t, d] = l.split(' | '); return `<tr><td>${esc(a)}</td><td>${esc(t)}</td><td>${esc(d || '')}</td></tr>`; }).join(''),
  identityRows: () => facts.identities.slice(0, 8).map(i => `<tr><td class="mono">${esc(i.user)}</td><td>${esc(i.type)}</td><td>${esc(i.role)}</td><td>${esc(i.scope)}</td><td class="num">${i.granted}</td><td class="num">${i.used}</td><td class="num"><b>${i.score}</b></td><td>${i.risk}</td></tr>`).join(''),
};

/* ---------------- assemble ---------------- */
let html = fs.readFileSync(path.join(HERE, 'guide.html'), 'utf8');
const missing = [];
html = html.replace(/\{\{(\w+)(?::([^}]*))?\}\}/g, (m, key, a) => {
  try {
    if (key === 'img') { const [n, w, mh] = a.split(':'); return imgTag(n, w, mh ? Number(mh) : undefined); }
    if (key === 'crop') { const [n, w, x0, x1] = a.split(':'); return cropTag(n, Number(w), Number(x0), Number(x1)); }
    if (key === 'code') { const [k, lang] = a.split('|'); const e = EX[k]; if (!e) throw new Error('no excerpt ' + k); return code(e.text, lang || '', `${e.file}  (line ${e.line})`); }
    if (key === 'f') { const v = get(facts, a); if (v === undefined) throw new Error('no fact ' + a); return esc(typeof v === 'number' ? v.toLocaleString('en-US') : v); }
    if (TOKENS[key]) return TOKENS[key]();
    throw new Error('unknown token');
  } catch (e) { missing.push(m + ' -> ' + e.message); return `<span class="missing">${esc(m)}</span>`; }
});
if (missing.length) { console.error('TOKEN PROBLEMS:\n' + missing.join('\n')); process.exit(1); }
fs.mkdirSync(WORK, { recursive: true });
const built = path.join(WORK, 'guide-built.html');
fs.writeFileSync(built, html);

/* ---------------- layout on A4 pages (runs in the browser) ---------------- */
function layout() {
  const problems = [];
  const flow = document.getElementById('flow');
  const book = document.getElementById('book');
  const blocks = Array.from(flow.children);

  // figure numbers per part, references, table of contents
  let part = '', n = 0;
  const ids = {};
  for (const b of blocks) {
    if (b.matches('.part-title')) { part = b.getAttribute('data-part'); n = 0; }
    b.querySelectorAll ? [b, ...b.querySelectorAll('figure.shot')].filter(x => x.matches('figure.shot')).forEach(f => {
      n++;
      const label = 'Figure ' + part + '.' + n;
      f.querySelector('.fignum').textContent = label;
      if (f.id) ids[f.id] = label;
    }) : 0;
  }
  document.querySelectorAll('a.ref').forEach(a => { a.textContent = ids[a.getAttribute('data-ref')] || '??'; if (!ids[a.getAttribute('data-ref')]) problems.push('bad ref ' + a.getAttribute('data-ref')); });
  const toc = document.getElementById('toc-list');
  const heads = blocks.filter(b => b.matches('.part-title, h2.sec, .sec-head'));
  heads.forEach((h, i) => {
    h.id = h.id || 'h' + i;
    const isPart = h.matches('.part-title');
    const clone = h.cloneNode(true);
    clone.querySelectorAll('.who').forEach(x => x.remove());
    const title = isPart ? h.querySelector('.pt-name').textContent + (h.querySelector('.pt-who') ? ' - ' + h.querySelector('.pt-who').textContent : '') : clone.textContent.trim();
    const row = document.createElement('div');
    row.className = 'toc-row' + (isPart ? ' toc-part' : '');
    row.innerHTML = '<span class="toc-t"></span><span class="toc-dots"></span><span class="toc-pg" data-for="' + h.id + '"></span>';
    row.querySelector('.toc-t').textContent = (isPart && h.getAttribute('data-part') ? (/^\d$/.test(h.getAttribute('data-part')) ? 'Part ' + h.getAttribute('data-part') + '  ' : '') : '') + title;
    toc.appendChild(row);
  });

  let page = null, body = null;
  const pages = [];
  function newPage(cls) {
    page = document.createElement('section');
    page.className = 'page ' + (cls || '');
    body = document.createElement('div');
    body.className = 'page-body';
    page.appendChild(body);
    const foot = document.createElement('div');
    foot.className = 'page-foot';
    page.appendChild(foot);
    book.appendChild(page);
    pages.push(page);
  }
  const over = () => body.scrollHeight > body.clientHeight + 0.5;
  // headings, .kwn blocks and intro sentences ending with ":" stay with the block after them
  const keepWithNext = el => el.matches('h2, h3, h4, .kwn') || (el.tagName === 'P' && /:\s*$/.test(el.textContent));
  // a screenshot that is a little too big for the rest of the page is shown a little smaller (never below minZoom)
  function fitByZoom(fig, minZoom) {
    const pic = fig.querySelector('.pic');
    if (!pic) return false;
    for (let z = 0.96; z >= minZoom - 1e-9; z -= 0.04) { pic.style.zoom = z.toFixed(2); if (!over()) return true; }
    pic.style.zoom = '';
    return false;
  }
  // lists and tables can continue on the next page (a table repeats its header row there)
  const splittable = el => el.matches('ul, ol, table.t, table.lanes');
  function split(b) {
    if (b.tagName === 'UL' || b.tagName === 'OL') {
      if (b.children.length < 2) return null;
      const rest = b.cloneNode(false);
      while (over() && b.children.length > 1) rest.insertBefore(b.lastElementChild, rest.firstChild);
      if (over() || !rest.children.length) { while (rest.firstElementChild) b.appendChild(rest.firstElementChild); return null; }
      return rest;
    }
    const rows = Array.from(b.rows);
    const head = rows.filter(r => r.querySelector('th'));
    const data = rows.filter(r => !r.querySelector('th'));
    if (data.length < 2) return null;
    const rest = b.cloneNode(false);
    const tb = document.createElement('tbody');
    rest.appendChild(tb);
    head.forEach(h => tb.appendChild(h.cloneNode(true)));
    const moved = [];
    while (over() && data.length - moved.length > 1) { const r = data[data.length - 1 - moved.length]; moved.unshift(r); r.remove(); }
    if (over() || !moved.length) { const parent = data[0].parentNode; moved.forEach(r => parent.appendChild(r)); return null; }
    moved.forEach(r => tb.appendChild(r));
    return rest;
  }
  function place(b) {
    if (!page || b.matches('.part-title, .newpage')) newPage(b.matches('.part-title') ? 'part-start' : '');
    body.appendChild(b);
    if (!over()) return;
    if (b.matches('figure.shot') && body.children.length > 1 && fitByZoom(b, 0.8)) return;
    if (splittable(b)) { const rest = split(b); if (rest) { newPage(); place(rest); return; } }
    if (body.children.length > 1) {
      body.removeChild(b);
      const carry = [];
      while (body.children.length > 1 && keepWithNext(body.lastElementChild)) carry.unshift(body.removeChild(body.lastElementChild));
      newPage();
      carry.forEach(c => body.appendChild(c));
      body.appendChild(b);
      if (!over()) return;
      if (splittable(b)) { const rest = split(b); if (rest) { newPage(); place(rest); return; } }
    }
    if (b.matches('figure.shot') && fitByZoom(b, 0.55)) return;
    problems.push('OVERFLOW on page ' + pages.length + ': ' + (b.id || b.className || '') + ' "' + b.textContent.trim().slice(0, 70) + '"');
  }
  for (const b of blocks) {
    if (b.matches('.cover')) { newPage('cover-page'); body.appendChild(b); page = null; continue; }
    place(b);
  }
  // report how much the screenshots were made smaller
  document.querySelectorAll('figure.shot .pic').forEach(p => { if (p.style.zoom && Number(p.style.zoom) < 0.8) problems.push('INFO small screenshot (' + p.style.zoom + '): ' + p.closest('figure').id); });
  // footers + toc page numbers
  const total = pages.length;
  pages.forEach((p, i) => {
    if (p.matches('.cover-page')) return;
    p.querySelector('.page-foot').innerHTML = '<span>SecureShift &middot; Cloud Governance &middot; Presenter Guide</span><span>Page ' + (i + 1) + ' of ' + total + '</span>';
  });
  document.querySelectorAll('.toc-pg').forEach(s => {
    const h = document.getElementById(s.getAttribute('data-for'));
    s.textContent = h ? String(pages.indexOf(h.closest('.page')) + 1) : '?';
  });
  // empty pages, broken images, wide content
  pages.forEach((p, i) => { if (!p.querySelector('.page-body').textContent.trim() && !p.querySelector('img')) problems.push('EMPTY page ' + (i + 1)); });
  document.querySelectorAll('img').forEach(im => { if (!im.complete || !im.naturalWidth) problems.push('IMAGE not loaded ' + im.alt); });
  pages.forEach((p, i) => p.querySelectorAll('pre, table, img:not(.crop img), .crop, .diagram').forEach(el => {
    if (el.scrollWidth > el.clientWidth + 1 && el.tagName === 'PRE') problems.push('WIDE pre on page ' + (i + 1));
    const r = el.getBoundingClientRect(), pr = p.querySelector('.page-body').getBoundingClientRect();
    if (r.right > pr.right + 1) problems.push('WIDE ' + el.tagName + ' on page ' + (i + 1) + ' (' + Math.round(r.right - pr.right) + 'px)');
  }));
  // how full each page is (% of the page body height used)
  const fill = pages.map(p => {
    const b = p.querySelector('.page-body'), last = b.lastElementChild;
    return last ? Math.round(100 * (last.getBoundingClientRect().bottom - b.getBoundingClientRect().top) / b.clientHeight) : 0;
  });
  flow.remove();
  return { pages: total, problems, fill };
}

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto('file:///' + built.replace(/\\/g, '/'));
  await page.waitForLoadState('load');
  await page.evaluate(() => document.fonts.ready);
  const r = await page.evaluate(layout);
  fs.writeFileSync(path.join(WORK, 'guide-paged.html'), await page.content());
  await page.pdf({ path: OUT, format: 'A4', printBackground: true, margin: { top: 0, right: 0, bottom: 0, left: 0 }, preferCSSPageSize: true });
  await browser.close();
  const size = fs.statSync(OUT).size;
  console.log("page fill % (pages under 60): " + r.fill.map((f, i) => f < 60 && i > 0 ? (i + 1) + ":" + f : null).filter(Boolean).join("  "));
  console.log(`PDF: ${OUT}\npages: ${r.pages}\nsize: ${(size / 1024 / 1024).toFixed(2)} MB`);
  if (r.problems.length) console.log('NOTES:\n  ' + r.problems.join('\n  '));
  if (r.problems.some(p => !p.startsWith('INFO'))) process.exit(2);
  console.log('layout check: no overflow, no empty page, all images loaded');
})().catch(e => { console.error(e); process.exit(1); });

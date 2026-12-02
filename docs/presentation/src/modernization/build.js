// Builds docs/presentation/SecureShift_Modernization_Guide.pdf from content.js + template.html + the screenshots
// that capture.js saved in <output folder>/shots (images are never stored in the repo).
//
//   node docs/presentation/src/modernization/build.js <output folder>
//
// Every page is a fixed A4 box. The script checks every page for overflowing text and for missing images, and fails
// (no PDF) when something does not fit.
const path = require('path');
const fs = require('fs');
const { chromium } = require(path.resolve(__dirname, '../../../../tests/web/node_modules/@playwright/test'));
const { roles } = require('./content');

const OUT = path.resolve(process.argv[2] || path.join(require('os').tmpdir(), 'secureshift-mod-guide'));
const PDF = path.resolve(__dirname, '../../SecureShift_Modernization_Guide.pdf');
const manifest = JSON.parse(fs.readFileSync(path.join(OUT, 'shots', 'manifest.json'), 'utf8'));
const TITLE = 'Application Modernization Guide';
const CONTENT_W = 180;   // mm inside the page margins

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const md = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');

/* ---------------- building blocks ---------------- */

const MAX_MM_PER_PX = 0.26;   // never blow a small screenshot up beyond ~100 dpi
const SIDE_TEXT_MIN = 60;     // mm kept for the text column next to a tall screenshot

/**
 * A screenshot with numbered marks starting at `first`. Every position is a percentage of the picture, so the
 * fit pass in the browser can resize it freely. crop = 'content' shows only the page content (no sidebar, top bar or
 * footer) when the manifest knows where it is.
 */
function shot(name, widthMm, first, caption, crop, maxMm, atMap) {
  const m = manifest[name];
  if (!m) throw new Error('No screenshot "' + name + '" in the manifest - run capture.js first');
  let c = { x: 0, y: 0, w: m.width, h: m.height };
  if (crop === 'content' && m.content) {
    c = { x: m.content.x, y: m.content.y, w: Math.min(m.content.w, m.width - m.content.x), h: Math.min(m.content.h, m.height - m.content.y) };
  }
  const pct = (v, t) => (v / t * 100).toFixed(3) + '%';
  let n = first;
  const marks = (m.marks || []).map(mk => {
    if (!mk) { n++; return ''; }
    const x = mk.x - c.x, y = mk.y - c.y, w = mk.w, h = mk.h;
    const box = `<span class="mk" style="left:${pct(x, c.w)};top:${pct(y, c.h)};width:${pct(w, c.w)};height:${pct(h, c.h)}"></span>`;
    // the numbers may stick out of the picture by up to 3 mm (a gutter), so they cover as little of the screen as possible
    const X = v => `clamp(-3mm, ${v}, calc(100% - 2.2mm))`;
    const Y = v => `clamp(-3mm, ${v}, calc(100% - 2.2mm))`;
    let left, top;
    // capture.js stores 'tl' as its default; only an explicit 'tl' in the screen's overrides forces the corner
    const at = (atMap && atMap[n]) || (mk.at === 'tl' ? '' : mk.at);
    if (at === 'tr') {
      // above the top-right corner
      left = X(`calc(${pct(x + w, c.w)} - 2mm)`);
      top = Y(`calc(${pct(y, c.h)} - 4.2mm)`);
    } else if (at === 'r') {
      left = X(`calc(${pct(x + w, c.w)} + .8mm)`);
      top = Y(`calc(${pct(y + h / 2, c.h)} - 2.6mm)`);
    } else if (at === 'l' || (at !== 'tl' && h <= 60)) {
      // small element (field, button, header row): the number sits just left of it, not on its text
      left = X(`calc(${pct(x, c.w)} - 6mm)`);
      top = Y(`calc(${pct(y + h / 2, c.h)} - 2.6mm)`);
    } else {
      // an area (card, panel): on its top-left corner, mostly outside the area
      left = X(`calc(${pct(x, c.w)} - 3.6mm)`);
      top = Y(`calc(${pct(y, c.h)} - 2.8mm)`);
    }
    return box + `<span class="mk badge" style="left:${left};top:${top}"><b>${n++}</b></span>`;
  }).join('');
  const maxW = Math.min(maxMm || CONTENT_W, c.w * MAX_MM_PER_PX);
  const html = `<figure><div class="shot" data-w="${widthMm}" data-maxw="${maxW.toFixed(1)}" style="width:${widthMm}mm;aspect-ratio:${c.w} / ${c.h}">` +
    `<div class="img"><img src="shots/${m.file}" alt="${esc(name)}" style="left:${pct(-c.x, c.w)};top:${pct(-c.y, c.h)};width:${pct(m.width, c.w)}"></div>${marks}</div>` +
    (caption ? `<figcaption>${md(caption)}</figcaption>` : '') + '</figure>';
  return { html, count: n - first };
}

function partsList(parts, numbered) {
  return '<ol class="parts">' + parts.map((p, i) => i < numbered
    ? `<li><span class="n">${i + 1}</span>${md(p)}</li>`
    : `<li class="plain">${md(p)}</li>`).join('') + '</ol>';
}
const flowList = items => '<ol class="flow">' + items.map(f => `<li>${md(f)}</li>`).join('') + '</ol>';
const block = (label, inner) => `<div><h3 class="lbl">${label}</h3>${inner}</div>`;
const purposeBox = text => `<div class="purpose"><h3 class="lbl">Purpose</h3><p>${md(text)}</p></div>`;
const tipBox = text => text ? `<div class="tip"><b>Good to know:</b> ${md(text)}</div>` : '';

/* ---------------- pages ---------------- */

const pages = [];   // { html }
const toc = [];     // { level, no, title, page, color }

function addPage(inner, o = {}) {
  const role = o.role;
  const style = role ? `--role:${role.color};--role-soft:${role.soft}` : '';
  const run = o.bare ? '' : `<div class="run"><span>SecureShift · ${TITLE}</span>` +
    (role ? `<span class="tag"><i></i>${esc(role.name)}</span>` : `<span>${esc(o.section || '')}</span>`) + '</div>';
  const foot = o.bare ? '' : `<div class="foot"><span>Application Modernization (EMDT)</span><span>Page {{PAGE}}</span></div>`;
  pages.push({ html: `<section class="page ${o.cls || ''}" ${o.fit ? 'data-fit="' + o.fit + '"' : ''} style="${style}">${run}<div class="main">${inner}</div>${foot}</section>` });
  return pages.length;   // page number
}

function screenPage(role, s, no) {
  const head = `<div class="shead"><span class="no">${no}</span><h2>${esc(s.title)}</h2></div>` +
    `<div class="where"><span>${md(s.where)}</span></div>`;
  const crop = s.frame ? '' : 'content';
  let body = '';
  if (s.layout === 'wide') {
    const sh = shot(s.shots[0].name, s.imgW || 150, 1, '', crop, CONTENT_W, s.at);
    body = `<div class="wide"><div class="fig">${sh.html}</div></div>` + purposeBox(s.purpose) +
      `<div class="cols">${block('Parts of the screen', partsList(s.parts, sh.count))}${block('Flow', flowList(s.flow))}</div>` + tipBox(s.tip);
  } else if (s.layout === 'side') {
    const w = s.imgW || 100;
    const sh = shot(s.shots[0].name, w, 1, '', crop, CONTENT_W - 6 - SIDE_TEXT_MIN, s.at);
    body = `<div class="side" style="grid-template-columns:auto 1fr"><div>${sh.html}</div><div class="txt">` +
      purposeBox(s.purpose) + block('Parts of the screen', partsList(s.parts, sh.count)) + '</div></div>' +
      `<div style="margin-top:4mm">${block('Flow', flowList(s.flow))}</div>` + tipBox(s.tip);
  } else if (s.layout === 'dialogs') {
    // rows of images (given, or filled left to right); the numbers run in the order of the shots array
    let rows = s.row;
    if (!rows) {
      rows = [[]]; let used = 0;
      s.shots.forEach((x, i) => {
        if (used + x.w > CONTENT_W + 0.1 && rows[rows.length - 1].length) { rows.push([]); used = 0; }
        rows[rows.length - 1].push(i); used += x.w + 5;
      });
    }
    let n = 1;
    const rendered = s.shots.map(x => { const r = shot(x.name, x.w, n, x.caption, x.crop || '', CONTENT_W, s.at); n += r.count; return r; });
    body = rows.map(r => '<div class="dlg-row">' + r.map(i => rendered[i].html).join('') + '</div>').join('') + purposeBox(s.purpose) +
      `<div class="cols">${block('Parts of the screen', partsList(s.parts, n - 1))}${block('Flow', flowList(s.flow))}</div>` + tipBox(s.tip);
  } else throw new Error('Unknown layout ' + s.layout);
  return head + body;
}

/* cover */
addPage(`
  <div class="in">
    <div class="brand"><i><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2"><path d="M12 3l7 3v5c0 4.5-3 8.3-7 9.5C8 19.3 5 15.5 5 11V6l7-3z"/><path d="M9 12l2 2 4-4"/></svg></i>SECURESHIFT</div>
    <h1>Application Modernization<br>Screen-by-Screen Guide</h1>
    <p class="sub">The web app explained for every role: what each screen is for, what is on it and where it leads.</p>
    <div class="chips">${roles.map(r => `<span><i style="background:${r.color}"></i>${esc(r.name)}</span>`).join('')}</div>
  </div>
  <div class="art">
    <div class="shot" style="left:0;top:0;width:150mm;height:94mm"><div class="img"><img src="shots/${manifest['ar-simulation'].file}" style="width:150mm;left:0;top:0"></div></div>
    <div class="shot" style="left:62mm;top:46mm;width:118mm;height:74mm"><div class="img"><img src="shots/${manifest['ad-twin'].file}" style="width:118mm;left:0;top:0"></div></div>
  </div>
  <div class="bottom"><span>Enterprise Modernization Digital Twin (EMDT)</span><span>December 2026</span></div>`, { bare: true, cls: 'cover' });

/* contents (filled in at the end, when every page number is known) */
const TOC_PAGE = addPage('<!--TOC-->', { section: 'Contents' });

/* introduction */
const roleCards = roles.map(r => `<div class="rcard" style="--c:${r.color}"><h3>${esc(r.name)}</h3><p><b>${esc(r.tagline)}.</b> ${md(r.card)}</p></div>`).join('');
const handoff = (label) => `<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;color:#64748b;font-size:10pt;text-align:center;line-height:1.2">
  <svg width="30" height="16" viewBox="0 0 30 16"><path d="M1 8h24" stroke="#94a3b8" stroke-width="2.4"/><path d="M21 2l7 6-7 6" fill="none" stroke="#94a3b8" stroke-width="2.4"/></svg><span>${label}</span></div>`;
const flowCard = (r, lines, dim) => `<div class="rcard" style="--c:${r.color};padding:2.5mm 3mm;${dim ? 'opacity:.38' : ''}"><h3 style="font-size:11.5pt">${esc(r.name)}</h3>
  ${lines.map(l => `<div style="padding:.9mm 0;border-top:.25mm solid #e8eaf2;line-height:1.25">${esc(l)}</div>`).join('')}</div>`;
const R = Object.fromEntries(roles.map(r => [r.id, r]));
/** The four roles and what they hand over; `only` highlights one role (the others fade). */
const workflow = only => `<div style="display:grid;grid-template-columns:1fr 17mm 1fr 17mm 1fr 17mm 1fr;align-items:stretch">
  ${flowCard(R.superadmin, ['Creates accounts', 'Gives roles', 'Checks the audit log'], only && only !== 'superadmin')}${handoff('accounts')}
  ${flowCard(R.admin, ['Registers enterprises', 'Classifies them', 'Maps applications and links'], only && only !== 'admin')}${handoff('digital twin')}
  ${flowCard(R.architect, ['Assesses', 'Simulates', 'Writes and submits the plan'], only && only !== 'architect')}${handoff('plan')}
  ${flowCard(R.executive, ['Reviews the plan', 'Approves or rejects', 'Adds a comment'], only && only !== 'executive')}</div>
  <div style="display:grid;grid-template-columns:1fr 17mm 1fr 17mm 1fr 17mm 1fr;margin-top:1.5mm">
    <div></div><div></div>
    <div style="grid-column:5 / 8;border:.35mm dashed #94a3b8;border-top:none;border-radius:0 0 2mm 2mm;height:5mm;position:relative"></div>
  </div>
  <div style="text-align:center;color:#64748b;font-size:10pt;margin-top:1mm">The decision and the Executive's comment go back to the Architect.</div>`;

const INTRO_PAGE = addPage(`
  <div class="shead"><span class="no" style="color:var(--brand)">1</span><h2>What Application Modernization Is For</h2></div>
  <p class="lead" style="margin:3mm 0 3mm">Application Modernization (also called <b>EMDT</b>, Enterprise Modernization Digital Twin) is the part of SecureShift that helps
  a company move its old business applications to a modern platform in a safe and planned way. It keeps one shared picture, a
  <b>digital twin</b>, of every enterprise: its applications, the services, databases and APIs inside them, and how they depend on each other.
  With that picture the team measures how risky each application is, tries different modernization strategies on screen, and turns the best
  option into a plan that a decision maker approves.</p>
  <h2 class="h">What It Helps You Do</h2>
  <ul class="bul" style="--role:var(--brand);margin-bottom:4mm">
    <li>Keep every enterprise and its applications in one place.</li>
    <li>See how systems are connected before anything is changed.</li>
    <li>Measure technical debt and governance risk for each application.</li>
    <li>Compare strategies (Rehost, Replatform, Refactor, Rebuild) before spending money.</li>
    <li>Get a written plan approved, with a full history of who decided what and why.</li>
  </ul>
  <div class="note">SecureShift also has a second product, Cloud Governance, which is not part of this guide.</div>
  <h2 class="h">The Four Roles</h2>
  <p style="margin:0 0 3mm">Every person has exactly one role. The role decides which screens they see: the sidebar shows only their own screens,
  and the server refuses anything that belongs to another role.</p>
  <div class="roles4">${roleCards}</div>
  <h2 class="h">How to Read This Guide</h2>
  <p style="margin:0">Each screen has its own page with a <b>real screenshot</b>. Numbered circles on the screenshot match the numbered list
  <b>Parts of the screen</b>. <b>Purpose</b> says why the screen exists; <b>Flow</b> says what you do there and where it leads. The screenshots
  come from a test copy with sample data, so the names and figures on your screens will be different.</p>`, { section: 'Introduction' });
toc.push({ level: 0, no: '1', title: 'What Application Modernization Is For', page: INTRO_PAGE });

const words = [
  ['Enterprise', 'A customer organisation whose applications are being modernized.'],
  ['Application', 'A business system of the enterprise, for example a trading portal.'],
  ['Component', 'A part of an application: a service, a database or an API.'],
  ['Dependency link', '"A needs B". Each link has a criticality: Low, Medium, High or Critical.'],
  ['Digital twin', 'The map of all applications, components and links of one enterprise.'],
  ['EMSI and category', 'A size score of the whole portfolio. It gives a category (Foundation, Growth, Enterprise or Strategic) and a subscription plan.'],
  ['Technical Debt', 'How old and hard to maintain an application is.'],
  ['Governance Risk', 'How much business, security and compliance risk an application carries.'],
  ['Dependency impact', 'How strongly an application depends on other systems.'],
  ['Strategy', 'One of four ways to modernize: Rehost, Replatform, Refactor or Rebuild.'],
  ['Simulation', 'A what-if run of one strategy for one application: risk, effort and cost.'],
  ['Plan', 'A written proposal made from one simulation, with phases, that the Executive approves or rejects.'],
];
const FLOW_PAGE = addPage(`
  <div class="shead"><span class="no" style="color:var(--brand)">2</span><h2>How the Work Flows</h2></div>
  <p style="margin:2mm 0 4mm">The work moves from left to right. The Super Admin gives everybody an account. The Admin builds the digital twin of an
  enterprise. The Architect uses it to assess applications, simulate strategies and write a plan. The Executive approves or rejects the plan,
  and the Architect sees the decision.</p>
  ${workflow()}
  <h2 class="h">Words Used in This Guide</h2>
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:2.4mm 6mm">${words.map(([w, d]) =>
    `<div style="border-left:1mm solid var(--brand);padding:.6mm 0 .6mm 3mm"><b>${w}</b><br><span style="color:var(--muted)">${d}</span></div>`).join('')}</div>`, { section: 'Introduction' });
toc.push({ level: 0, no: '2', title: 'How the Work Flows', page: FLOW_PAGE });

/* signing in */
{
  const login = shot('login', 84, 1);
  const menu = shot('user-menu', 62, 0, 'The user menu');
  const GS_PAGE = addPage(`
    <div class="shead"><span class="no" style="color:var(--brand)">3</span><h2>Signing In and the Screen Layout</h2></div>
    <div class="where"><span>login.html · the same page for every role</span></div>
    <div class="side" style="grid-template-columns:84mm 1fr"><div>${login.html}</div><div class="txt">
      ${purposeBox('Everyone signs in on the same page. SecureShift then opens the dashboard of your role.')}
      ${block('Parts of the screen', partsList(['**Email address:** your work email is your login name.', '**Password:** the eye icon shows or hides it.',
        '**Login** signs you in.', '**Remember Me** keeps your email on this computer.', '**Forgot Password?** tells you to contact your Super Admin (no emails are sent).'], 3))}
    </div></div>
    <div class="side" style="grid-template-columns:1fr 62mm;margin-top:4mm"><div>
      ${block('Every screen after sign-in has', `<ul class="bul">
        <li><b>Sidebar</b> on the left with only the screens of your role. The menu icon at the top folds it.</li>
        <li><b>Top bar</b> with the product name and your name and role.</li>
        <li><b>User menu</b> (click your name): My Profile, Change Password, Back to Home Page, Logout.</li>
        <li><b>Breadcrumb and title</b> that show where you are.</li>
        <li><b>Enterprise picker</b> on the Admin and Architect screens that work on one enterprise.</li>
      </ul>`)}</div><div>${menu.html}</div></div>
    <div style="margin-top:4mm">${block('Flow', flowList([
      'Type your email and password and click **Login**. A wrong password or an inactive account is refused with a message.',
      'If your account has a temporary password, SecureShift first opens **Change Password** (see the Super Admin chapter).',
      'Otherwise your dashboard opens. If you open a page of another role, you are sent back to your own dashboard.',
      'To finish, open the user menu, choose **Logout** and confirm.']))}</div>`, { section: 'Getting started' });
  toc.push({ level: 0, no: '3', title: 'Signing In and the Screen Layout', page: GS_PAGE });
}

/* the four role chapters */
roles.forEach((role, ri) => {
  const chapter = ri + 4;
  const screenNos = role.screens.map((s, i) => `${chapter}.${i + 1}`);
  const introPage = pages.length + 1;
  const list = role.screens.map((s, i) => `<li><span class="no">${screenNos[i]}</span><span>${esc(s.title)}</span><span class="p">page ${introPage + 1 + i}</span></li>`).join('');
  addPage(`
    <div class="rolehero"><div class="k">Chapter ${chapter}</div><h1>${esc(role.name)}</h1><p>${esc(role.tagline)}</p></div>
    <p class="lead" style="margin:0 0 5mm">${md(role.intro)}</p>
    <h2 class="h" style="margin-top:0">Where this role fits</h2>
    ${workflow(role.id)}
    <h2 class="h">Main tasks</h2>
    <ul class="bul" style="display:grid;grid-template-columns:1fr 1fr;column-gap:6mm">${role.tasks.map(t => `<li>${md(t)}</li>`).join('')}</ul>
    <h2 class="h">Screens in this chapter</h2>
    <ul class="slist">${list}</ul>`, { role });
  toc.push({ level: 0, no: String(chapter), title: role.name, page: introPage, color: role.color });
  role.screens.forEach((s, i) => {
    const p = addPage(screenPage(role, s, screenNos[i]), { role, fit: s.layout });
    toc.push({ level: 1, no: screenNos[i], title: s.title, page: p });
  });
});

/* end-to-end flow */
{
  const lanes = [R.superadmin, R.admin, R.architect, R.executive];
  const steps = [
    [0, 'Create accounts and roles'], [1, 'Register the enterprise'], [1, 'Classify it (EMSI)'], [1, 'Register its applications'],
    [1, 'Map components and links'], [1, 'Check the Digital Twin'], [2, 'Assess an application'], [2, 'Simulate strategies'],
    [2, 'Create the plan (Draft)'], [2, 'Submit for approval'], [3, 'Review the plan'], [3, 'Decide: approve or reject'],
    [2, 'See the decision and comment'],
  ];
  const LW = 180, TOP = 44, BW = 164, BH = 40, GAP = 14, W = LW * 4;
  const H = TOP + steps.length * (BH + GAP) + 4;
  let svg = `<svg width="${CONTENT_W}mm" height="${(H * CONTENT_W / W).toFixed(1)}mm" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
    <defs><marker id="ah" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="#64748b"/></marker></defs>`;
  lanes.forEach((r, i) => {
    svg += `<rect x="${i * LW + 3}" y="0" width="${LW - 6}" height="${H}" rx="10" fill="${r.soft}"/>` +
      `<rect x="${i * LW + 3}" y="0" width="${LW - 6}" height="32" rx="10" fill="${r.color}"/>` +
      `<text x="${i * LW + LW / 2}" y="22" text-anchor="middle" font-size="16" font-weight="700" fill="#fff">${esc(r.name)}</text>`;
  });
  // the audit log runs alongside every step
  svg += `<rect x="12" y="${TOP + BH + GAP - 4}" width="${LW - 24}" height="${H - (TOP + BH + GAP) - 4}" rx="8" fill="none" stroke="${R.superadmin.color}" stroke-dasharray="6 5" stroke-width="1.6"/>` +
    `<text x="${LW / 2}" y="${TOP + BH + GAP + 22}" text-anchor="middle" font-size="15" fill="#4b5563">Audit Logs record</text>` +
    `<text x="${LW / 2}" y="${TOP + BH + GAP + 41}" text-anchor="middle" font-size="15" fill="#4b5563">every step</text>`;
  const pos = steps.map(([lane], i) => ({ x: lane * LW + (LW - BW) / 2, y: TOP + i * (BH + GAP) }));
  steps.forEach(([lane], i) => {
    if (i === steps.length - 1) return;
    const a = pos[i], b = pos[i + 1];
    const ax = a.x + BW / 2, ay = a.y + BH, bx = b.x + BW / 2, by = b.y;
    const midY = ay + GAP / 2;
    const d = ax === bx ? `M${ax} ${ay} L${bx} ${by - 1}` : `M${ax} ${ay} L${ax} ${midY} L${bx} ${midY} L${bx} ${by - 1}`;
    svg += `<path d="${d}" fill="none" stroke="#64748b" stroke-width="1.8" marker-end="url(#ah)"/>`;
  });
  steps.forEach(([lane, label], i) => {
    const r = lanes[lane], p = pos[i];
    svg += `<rect x="${p.x}" y="${p.y}" width="${BW}" height="${BH}" rx="7" fill="#fff" stroke="${r.color}" stroke-width="1.8"/>` +
      `<circle cx="${p.x + 15}" cy="${p.y + BH / 2}" r="10" fill="${r.color}"/>` +
      `<text x="${p.x + 15}" y="${p.y + BH / 2 + 5}" text-anchor="middle" font-size="13" font-weight="700" fill="#fff">${i + 1}</text>`;
    const words = label.split(' '); const lines = ['']; const maxC = 16;
    words.forEach(w => { const l = lines[lines.length - 1]; if ((l + ' ' + w).trim().length > maxC && l) lines.push(w); else lines[lines.length - 1] = (l + ' ' + w).trim(); });
    lines.forEach((l, k) => {
      const y = p.y + BH / 2 + 5 + (k - (lines.length - 1) / 2) * 16;
      svg += `<text x="${p.x + 31}" y="${y}" font-size="14.5" fill="#1f2937">${esc(l)}</text>`;
    });
  });
  svg += '</svg>';

  const chip = (t, c, sub) => `<div style="flex:1;text-align:center"><div style="border:.4mm solid ${c};color:${c};font-weight:700;border-radius:10mm;padding:1.3mm 0;background:#fff">${t}</div>
    <div style="font-size:10pt;color:#4b5563;margin-top:1.2mm;line-height:1.25">${sub}</div></div>`;
  const arrow = '<div style="flex:none;width:9mm;text-align:center;color:#64748b;padding-top:1mm">&#10140;</div>';
  const E2E = addPage(`
    <div class="shead"><span class="no" style="color:var(--brand)">8</span><h2>The Whole Journey, End to End</h2></div>
    <p style="margin:1mm 0 3mm">One modernization, from the first account to the final decision. Each box is a screen described in this guide.</p>
    ${svg}
    <h3 class="lbl" style="margin-top:4mm;color:var(--brand)">The life of a plan</h3>
    <div style="display:flex;align-items:flex-start;gap:1mm">
      ${chip('Draft', '#2563eb', 'Architect can still edit it')}${arrow}
      ${chip('Submitted', '#d97706', 'Locked; waiting for the Executive')}${arrow}
      ${chip('Approved', '#059669', 'Final, with a comment')}
      <div style="flex:none;width:6mm;text-align:center;color:#64748b;padding-top:1mm">or</div>
      ${chip('Rejected', '#dc2626', 'Final, with a reason')}
    </div>`, { section: 'End-to-end flow' });
  toc.push({ level: 0, no: '8', title: 'The Whole Journey, End to End', page: E2E });
}

/* contents */
{
  const rows = toc.map(t => t.level === 0
    ? `<div class="row top"><span class="t">${t.color ? `<span class="sw" style="background:${t.color}"></span>` : ''}<span class="no">${t.no}</span>${esc(t.title)}</span><span class="dots"></span><span class="p">${t.page}</span></div>`
    : `<div class="row sub"><span class="t"><span class="no">${t.no}</span>${esc(t.title)}</span><span class="dots"></span><span class="p">${t.page}</span></div>`).join('');
  pages[TOC_PAGE - 1].html = pages[TOC_PAGE - 1].html.replace('<!--TOC-->', `<div class="toc"><h1>Contents</h1>${rows}</div>`);
}

/* ---------------- write the HTML and print the PDF ---------------- */
(async () => {
  const html = fs.readFileSync(path.join(__dirname, 'template.html'), 'utf8')
    .replace('<!--PAGES-->', pages.map((p, i) => p.html.replace('{{PAGE}}', String(i + 1))).join('\n'));
  const htmlFile = path.join(OUT, 'guide.html');
  fs.writeFileSync(htmlFile, html);

  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto('file:///' + htmlFile.replace(/\\/g, '/'));
  await page.waitForLoadState('load');
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => {
    const rowsFit = p => [...p.querySelectorAll('.dlg-row')].every(r => {
      const kids = [...r.children]; const gap = parseFloat(getComputedStyle(r).columnGap) || 0;
      return kids.reduce((t, k) => t + k.getBoundingClientRect().width, 0) + gap * (kids.length - 1) <= r.clientWidth + 0.5;
    });
    // used height = bottom of the lowest child (scrollHeight is never below clientHeight); keep ~1.5 mm spare
    const used = main => Math.max(...[...main.children].map(c => c.getBoundingClientRect().bottom)) - main.getBoundingClientRect().top;
    const fits = (p, main) => used(main) <= main.clientHeight - 6 && main.scrollWidth <= main.clientWidth + 0.5 && rowsFit(p);
    document.querySelectorAll('.page[data-fit]').forEach(p => {
      const main = p.querySelector('.main');
      const shots = [...p.querySelectorAll('.shot[data-w]')];
      const base = shots.map(x => Number(x.dataset.w));
      const apply = k => shots.forEach((x, i) => { x.style.width = (base[i] * k).toFixed(2) + 'mm'; });
      let lo = 0.3, hi = Math.min(...shots.map((x, i) => Number(x.dataset.maxw) / base[i]));
      apply(hi);
      if (fits(p, main)) return;
      for (let i = 0; i < 20; i++) { const mid = (lo + hi) / 2; apply(mid); if (fits(p, main)) lo = mid; else hi = mid; }
      apply(lo);
    });
  });
  const report = await page.evaluate(() => {
    const out = [];
    document.querySelectorAll('img').forEach(i => { if (!i.complete || !i.naturalWidth) out.push('image not loaded: ' + i.getAttribute('src')); });
    document.querySelectorAll('.page').forEach((p, i) => {
      const main = p.querySelector('.main') || p;
      if (main.scrollHeight > main.clientHeight + 1) out.push(`page ${i + 1}: content too tall by ${main.scrollHeight - main.clientHeight}px`);
      if (main.scrollWidth > main.clientWidth + 1) out.push(`page ${i + 1}: content too wide by ${main.scrollWidth - main.clientWidth}px`);
      // free space at the bottom (useful to balance pages)
      const last = [...main.children].reduce((m, c) => Math.max(m, c.getBoundingClientRect().bottom), main.getBoundingClientRect().top);
      p.dataset.free = Math.round((main.getBoundingClientRect().bottom - last) * 25.4 / 96);
    });
    return { problems: out, free: [...document.querySelectorAll('.page')].map((p, i) => `${i + 1}:${p.dataset.free}mm`) };
  });
  console.log('free space per page: ' + report.free.join(' '));
  if (report.problems.length) {
    console.log('LAYOUT PROBLEMS:\n  ' + report.problems.join('\n  '));
    if (!process.argv.includes('--force')) { await browser.close(); process.exit(1); }
  }
  await page.pdf({ path: PDF, format: 'A4', printBackground: true, preferCSSPageSize: true, margin: { top: 0, right: 0, bottom: 0, left: 0 } });
  await browser.close();
  const kb = Math.round(fs.statSync(PDF).size / 1024);
  console.log(`${pages.length} pages -> ${PDF} (${kb} KB)`);
})();

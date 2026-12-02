// Quick manual check of one page in a real browser (for developers, not part of the test run):
//   node tools/check-page.js <email> <password> <page> [screenshot.png] [--click "#btn"] [--wait 1500]
//   node tools/check-page.js aarav.mehta@secureshift.io Cloud@2026 governance/dashboard.html shot.png
// Logs in through login.html, opens the page and prints: JavaScript errors, failed API calls, the visible text.
const { chromium } = require('@playwright/test');

(async () => {
  const [email, password, page, shot] = process.argv.slice(2);
  const base = process.env.BASE_URL || 'http://localhost:5500';   // the frontend
  const clicks = [];
  let wait = 1200;
  for (let i = 2; i < process.argv.length; i++) {
    if (process.argv[i] === '--click') clicks.push(process.argv[++i]);
    if (process.argv[i] === '--wait') wait = Number(process.argv[++i]);
  }
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  const problems = [];
  p.on('pageerror', e => problems.push('JS ERROR: ' + e.message));
  p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') problems.push('console.' + m.type() + ': ' + m.text()); });
  p.on('response', r => { if (r.url().includes('/api/') && r.status() >= 400) problems.push(`API ${r.status()} ${r.request().method()} ${r.url().replace(base, '')}`); });

  if (email && email !== '-') {
    await p.goto(base + '/login.html');
    await p.fill('#email', email);
    await p.fill('#password', password);
    await Promise.all([p.waitForURL(u => !u.toString().includes('login.html'), { timeout: 15000 }).catch(() => {}), p.click('#btn-login')]);
  }
  if (page) await p.goto(base + '/' + page);
  await p.waitForTimeout(wait);
  for (const c of clicks) { await p.click(c); await p.waitForTimeout(wait); }
  console.log('URL : ' + p.url());
  console.log('TEXT: ' + (await p.locator('#content, body').first().innerText()).replace(/\s+\n/g, '\n').slice(0, 3000));
  console.log(problems.length ? 'PROBLEMS:\n  ' + problems.join('\n  ') : 'PROBLEMS: none');
  if (shot) await p.screenshot({ path: shot, fullPage: true });
  await browser.close();
})();

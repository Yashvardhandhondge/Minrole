// Layout check of EVERY page for every role at 1440 (desktop), 768 (tablet) and 390 (phone):
//  - no page-level horizontal scroll: document.documentElement.scrollWidth <= window.innerWidth
//  - every table sits in a bordered .table-wrap inside a card (or a modal), so wide tables scroll INSIDE the card
//  - modals fit the screen on a phone
// SHOTS=1 also saves a full-page screenshot of each page (test-results/responsive/<role>-<page>-<width>.png) to look at.
const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { login, logout } = require('./helpers');

const WIDTHS = [1440, 768, 390];
const SHOT_DIR = path.join(__dirname, '..', 'test-results', 'responsive');
const PAGES = {
  public: ['index.html', 'login.html'],
  cloudadmin: ['governance/dashboard.html', 'governance/analysis.html', 'governance/identities.html', 'governance/identity-detail.html',
    'governance/findings.html', 'governance/roles.html', 'governance/rules.html', 'governance/reports.html', 'governance/companies.html', 'profile.html'],
  superadmin: ['modernization/superadmin-dashboard.html', 'modernization/users.html', 'modernization/audit-logs.html', 'profile.html'],
  admin: ['modernization/admin-dashboard.html', 'modernization/enterprise.html', 'modernization/classification.html', 'modernization/applications.html',
    'modernization/register-application.html', 'modernization/dependencies.html', 'modernization/digital-twin.html', 'modernization/appointments.html', 'profile.html'],
  architect: ['modernization/architect-dashboard.html', 'modernization/applications.html', 'modernization/digital-twin.html', 'modernization/assessments.html',
    'modernization/simulation.html', 'modernization/plans.html', 'modernization/create-plan.html', 'profile.html'],
  executive: ['modernization/executive-dashboard.html', 'modernization/review-plan.html', 'profile.html'],
};

/** What is wrong with the layout of the open page ([] = fine). */
async function layoutProblems(page) {
  return page.evaluate(() => {
    const out = [];
    const vw = window.innerWidth;
    const over = document.documentElement.scrollWidth - vw;
    if (over > 0) {
      // the elements that stick out on the right and are not inside a scrolling box (the cause of the page scroll)
      const culprits = [];
      for (const el of document.querySelectorAll('body *')) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.right <= vw + 1 || getComputedStyle(el).position === 'fixed') continue;
        let clipped = false;
        for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
          if (getComputedStyle(a).overflowX !== 'visible') { clipped = true; break; }
        }
        if (!clipped) culprits.push(el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : '') + ' right=' + Math.round(r.right));
      }
      out.push(`page scrolls sideways by ${over}px: ` + culprits.slice(-6).join(' | '));
    }
    document.querySelectorAll('table').forEach(t => {
      if (t.offsetParent === null) return;   // hidden
      if (!t.closest('.table-wrap')) out.push('table not in a .table-wrap: ' + (t.id || t.className || t.parentElement.id));
      else if (!t.closest('.card, .modal, .auth-card')) out.push('table not in a card: ' + (t.id || t.className || t.closest('.table-wrap').parentElement.id));
    });
    return out;
  });
}

async function check(page, who, file, problems) {
  for (const w of WIDTHS) {
    await page.setViewportSize({ width: w, height: w === 390 ? 844 : 900 });
    await page.goto('/' + file);
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(250);   // charts / twin layout after the data arrived
    for (const p of await layoutProblems(page)) problems.push(`${who} ${file} @${w}: ${p}`);
    if (process.env.SHOTS) {
      fs.mkdirSync(SHOT_DIR, { recursive: true });
      await page.screenshot({ path: path.join(SHOT_DIR, `${who}-${file.replace(/\//g, '_').replace('.html', '')}-${w}.png`), fullPage: true });
    }
  }
}

test.describe('Responsive layout (1440 / 768 / 390)', () => {
  test.setTimeout(240_000);

  for (const who of Object.keys(PAGES)) {
    test(`${who}: every page, no sideways page scroll, tables inside cards`, async ({ page }) => {
      const problems = [];
      if (who !== 'public') { await page.setViewportSize({ width: 1440, height: 900 }); await login(page, who); }
      for (const file of PAGES[who]) await check(page, who, file, problems);
      expect(problems).toEqual([]);
      if (who !== 'public') { await page.setViewportSize({ width: 1440, height: 900 }); await logout(page); }
    });
  }

  test('phone (390): the menu opens as a drawer; modals fit the screen', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/index.html');
    await page.click('#btn-appointment');
    const fits = async () => {
      const b = await page.locator('.modal').boundingBox();
      return b.x >= 0 && b.x + b.width <= 390 && b.y >= 0 && b.y + b.height <= 844;
    };
    expect(await fits()).toBe(true);

    await login(page, 'superadmin');
    await expect(page.locator('.sidebar')).not.toBeInViewport();
    await page.click('#btn-collapse');
    await expect(page.locator('.sidebar')).toBeInViewport();
    await expect(page.locator('.nav a[data-nav="users"] span')).toBeVisible();   // labels, not only icons
    await page.click('.nav a[data-nav="users"]');
    await page.waitForURL(/users\.html/);
    await expect(page.locator('.sidebar')).not.toBeInViewport();
    await page.click('#btn-add');
    expect(await fits()).toBe(true);
  });
});

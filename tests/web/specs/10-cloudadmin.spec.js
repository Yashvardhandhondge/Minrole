// Cloud Admin (Cloud Governance) in the browser, on the seeded data (Northwind Traders, AN-2026-1110).
const { test, expect } = require('@playwright/test');
const path = require('path');
const { watch, login, settle, lastToast } = require('./helpers');

const BAD = path.resolve(__dirname, '../../../backend/samples/governance/bad');
const NORTHWIND = path.resolve(__dirname, '../../../backend/samples/governance');

test('dashboard, identities with filters, identity detail and its evidence', async ({ page }) => {
  const w = watch(page);
  await login(page, 'cloudadmin');
  await expect(page).toHaveURL(/governance\/dashboard\.html/);
  await expect(page.locator('#welcome')).toHaveText('Welcome back, Aarav Mehta');
  await expect(page.locator('#status-title')).toContainText('Latest analysis complete - Northwind Traders');
  await expect(page.locator('#k-total')).toHaveText('128');
  await expect(page.locator('#top-table tbody tr')).toHaveCount(5);
  await expect(page.locator('#top-table tbody tr').first()).toContainText('svc-webapp-deploy');

  await page.click('#lnk-identities');
  await settle(page);
  await expect(page.locator('.table-foot')).toContainText('of 128 identities');
  await page.selectOption('#f-score', 'HIGH');
  await expect(page.locator('.table-foot')).toContainText('of 6 identities');
  await page.fill('#f-search', 'github');
  await expect(page.locator('#id-table tbody tr')).toHaveCount(1);
  await page.click('#id-table tbody tr >> text=View');
  await settle(page);
  await expect(page.locator('#big-score')).toHaveText('84');
  await expect(page.locator('#signals')).toContainText('Unused permission ratio');
  await expect(page.locator('#used-title')).toContainText('Permissions Used');
  w.expectNone();
});

test('findings by category, generated roles review, rules and patterns', async ({ page }) => {
  const w = watch(page);
  await login(page, 'cloudadmin');
  await page.goto('/governance/findings.html');
  await settle(page);
  await expect(page.locator('#summary-cards')).toContainText('Total Findings');
  await page.click('[data-cat="Key Vault"]');
  await expect(page.locator('#f-table tbody tr').first()).toContainText('Key Vault');

  await page.goto('/governance/roles.html');
  await settle(page);
  await expect(page.locator('#role-count')).toHaveText(/of 5 reviewed/);
  await page.click('#btn-reviewed');
  expect(await lastToast(page, /marked as reviewed|moved back to pending/)).toMatch(/marked as reviewed|moved back to pending/);
  await expect(page.locator('#r-json')).toContainText('"IsCustom": true');

  await page.goto('/governance/rules.html');
  await settle(page);
  await page.fill('#w-scope', '30');
  await expect(page.locator('#w-total')).toHaveText('110%');
  await page.click('#btn-save');
  expect(await lastToast(page, 'Weights must add up')).toBe('Weights must add up to 100% before saving');
  await page.fill('#w-scope', '20');
  await page.click('#btn-save');
  expect(await lastToast(page, 'rules.json saved')).toBe('rules.json saved');

  await page.click('#btn-add-pattern');
  await page.fill('#new-pattern', 'bad pattern!');
  await page.click('#btn-confirm-pattern');
  await expect(page.locator('.modal .error-text')).toHaveText('Only letters, numbers, . / * - are allowed');
  await page.fill('#new-pattern', 'Microsoft.Sql/*/write');
  await page.click('#btn-confirm-pattern');
  await expect(page.locator('#patterns')).toContainText('Microsoft.Sql/*/write');
  w.expectNone();
});

test('companies and reports on the seeded data: the prototype columns, history of a company, report preview', async ({ page }) => {
  const w = watch(page);
  await login(page, 'cloudadmin');
  await page.goto('/governance/companies.html');
  await settle(page);
  await expect(page.locator('#c-sub')).toHaveText('10 companies analysed in this workspace');
  await expect(page.locator('#c-table thead th')).toHaveText(['Company', 'Identities', 'Avg Score', 'High-Risk Unused', 'Last Analysis', 'Risk Level', 'Action']);
  await page.locator('#c-table tr', { hasText: 'Northwind Traders' }).locator('[data-open]').click();
  await expect(page.locator('.modal')).toContainText('AN-2026-1110');
  // Northwind Traders: 2 analyses (newest first), each with its seeded report
  await expect(page.locator('#history-table tbody tr')).toHaveCount(2);
  await expect(page.locator('#history-table tbody tr').first()).toContainText('AN-2026-1110');
  await expect(page.locator('#history-table tbody tr').first()).toContainText('RPT-1110');
  await expect(page.locator('#history-table tbody tr').last()).toContainText('RPT-1103');

  await page.goto('/governance/reports.html');
  await settle(page);
  await expect(page.locator('#rep-table thead th')).toHaveText(['Report ID', 'Company', 'Date', 'Identities', 'Avg Score', 'Action']);
  await expect(page.locator('#rep-table tbody tr')).toHaveCount(4);
  await expect(page.locator('#rep-table tbody tr').first()).toContainText('RPT-1110');
  await expect(page.locator('#pv-title')).toHaveText('Report Preview - RPT-1110');
  await expect(page.locator('#preview h3')).toHaveText('Cloud Governance Report · RPT-1110');
  await expect(page.locator('#preview')).toContainText('Northwind Traders · ');
  await page.locator('#rep-table tr', { hasText: 'RPT-1027' }).locator('[data-view]').click();
  await expect(page.locator('#preview h3')).toHaveText('Cloud Governance Report · RPT-1027');
  await expect(page.locator('#preview')).toContainText('Contoso Retail · ');
  w.expectNone();
});

test('the Analysis Wizard shows the server checks: a broken file is refused, nothing is saved', async ({ page }) => {
  const w = watch(page);
  await login(page, 'cloudadmin');
  await page.goto('/governance/analysis.html');
  await settle(page);
  await page.selectOption('#company', { label: 'Northwind Traders' });
  await page.selectOption('#period', 'custom');
  await page.fill('#p-from', '2026-08-12');
  await page.fill('#p-to', '2026-11-09');
  await page.setInputFiles('#file-assign', path.join(NORTHWIND, 'role-assignments.json'));
  await page.setInputFiles('#file-activity', path.join(BAD, 'activity-log-broken.json'));
  await page.setInputFiles('#file-catalog', path.join(NORTHWIND, 'roles-catalog.json'));
  await expect(page.locator('#period-summary')).toContainText('90 days');
  await page.click('#btn-next-1');
  await expect(page.locator('#chk-0')).toHaveClass(/fail/);
  await expect(page.locator('#chk-0')).toContainText('activity-log-broken.json is not valid JSON');
  await expect(page.locator('#checks')).toContainText('Nothing was saved');
  await expect(page.locator('#btn-next-2')).toBeDisabled();
  w.allow(/API 400/);
  w.expectNone();
});

test('a Cloud Admin cannot open a Modernization page', async ({ page }) => {
  await login(page, 'cloudadmin');
  await page.goto('/modernization/users.html');
  await expect(page).toHaveURL(/governance\/dashboard\.html/);
  await page.goto('/modernization/executive-dashboard.html');
  await expect(page).toHaveURL(/governance\/dashboard\.html/);
});

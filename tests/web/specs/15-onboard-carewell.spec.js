// The faculty's question "what if a NEW company (a hospital) wants to use SecureShift?", in the browser, end to end:
// Cloud Admin adds CareWell Hospitals + its company login, uploads its 3 JSON files, analyses, generates and sends the
// report -> the CareWell reviewer logs in with the temporary password, changes it, rejects with a reason -> the Cloud
// Admin sees it and re-sends -> the reviewer accepts. The reviewer never sees another company.
const { test, expect } = require('@playwright/test');
const path = require('path');
const { watch, login, logout, settle, lastToast } = require('./helpers');

const FILES = path.resolve(__dirname, '../../../samples/governance/carewell-hospitals');
const REVIEWER = { email: 'anita.desai@carewellhospitals.in', name: 'Anita Desai', password: 'CareWell@2026x' };
let temp = '';
let firstReport = '';

test.describe.serial('onboard CareWell Hospitals', () => {
  test('Cloud Admin adds the company and creates its company login', async ({ page }) => {
    const w = watch(page);
    await login(page, 'cloudadmin');
    await page.goto('/governance/companies.html');
    await settle(page);
    await page.click('#btn-add');
    await page.fill('#n-name', 'Northwind Traders');
    await page.fill('#n-tenant', 'abc');
    await page.click('#btn-confirm-company');
    await expect(page.locator('.modal')).toContainText('This company already exists');
    await expect(page.locator('.modal')).toContainText('Enter a valid tenant ID');
    await page.fill('#n-name', 'CareWell Hospitals');
    await page.fill('#n-tenant', '8a1f0c3e-2b4d-4e6f-9a7b-1c2d3e4f5a6b');
    await page.fill('#n-subs', '3');
    await page.click('#btn-confirm-company');
    expect(await lastToast(page, 'CareWell Hospitals added')).toBe('CareWell Hospitals added. Run the Analysis Wizard next.');
    await expect(page.locator('#c-table')).toContainText('CareWell Hospitals');

    await page.locator('#c-table tr', { hasText: 'CareWell Hospitals' }).locator('[data-open]').click();
    await page.click('#btn-create-login');
    await page.fill('#cl-name', 'Anita 9');
    await page.fill('#cl-email', 'rohan.iyer@northwind.com');
    await page.fill('#cl-phone', '9822012345');
    await page.click('#cl-submit');
    await expect(page.locator('.modal').last()).toContainText('Only letters and single spaces, 3-50 characters');
    await page.fill('#cl-name', REVIEWER.name);
    await page.click('#cl-submit');
    await expect(page.locator('.modal').last()).toContainText('Email already exists');   // checked by the server
    await page.fill('#cl-email', REVIEWER.email);
    await page.click('#cl-submit');
    await expect(page.locator('#temp-pw')).toHaveText(/^Temp@[1-9][0-9]{3}x$/);
    temp = await page.locator('#temp-pw').innerText();
    await expect(page.locator('#login-details')).toContainText('Company Reviewer (CareWell Hospitals)');
    await page.click('#details-ok');
    await expect(page.locator('#login-table')).toContainText(REVIEWER.email);
    w.allow(/API 400/);
    w.expectNone();
  });

  test('Cloud Admin uploads the 3 files, the server validates and analyses them', async ({ page }) => {
    const w = watch(page);
    await login(page, 'cloudadmin');
    await page.goto('/governance/analysis.html');
    await settle(page);
    await page.selectOption('#company', { label: 'CareWell Hospitals' });
    await page.selectOption('#period', 'custom');
    await page.fill('#p-from', '2026-08-31');
    await page.fill('#p-to', '2026-11-28');
    await page.setInputFiles('#file-assign', path.join(FILES, 'role-assignments.json'));
    await page.setInputFiles('#file-activity', path.join(FILES, 'activity-log-90d.json'));
    await page.setInputFiles('#file-catalog', path.join(FILES, 'roles-catalog.json'));
    await page.click('#btn-next-1');
    await expect(page.locator('#chk-3')).toHaveClass(/ok/, { timeout: 15_000 });
    await expect(page.locator('#chk-3')).toContainText('for CareWell Hospitals');
    await page.click('#btn-next-2');
    await expect(page.locator('#r-company')).toHaveText('CareWell Hospitals', { timeout: 20_000 });
    await expect(page.locator('#r-ids')).toHaveText('12');
    await page.click('#btn-view-identities');
    await settle(page);
    await expect(page.locator('.table-foot')).toContainText('of 12 identities');
    await expect(page.locator('#id-table')).toContainText('svc-patient-portal');
    await expect(page.locator('#id-table')).toContainText('dr-anita-rao');
    w.expectNone();
  });

  test('Cloud Admin generates the report and sends it to CareWell', async ({ page }) => {
    const w = watch(page);
    await login(page, 'cloudadmin');
    await page.goto('/governance/reports.html');
    await settle(page);
    await page.click('#btn-generate');
    await page.selectOption('#g-company', await page.locator('#g-company option', { hasText: 'CareWell Hospitals' }).getAttribute('value'));
    await page.click('#btn-confirm-generate');
    const toast = await lastToast(page, 'generated for CareWell Hospitals');
    expect(toast).toMatch(/^RPT-\d+ generated for CareWell Hospitals$/);
    firstReport = toast.split(' ')[0];
    await expect(page.locator('#status-box')).toContainText('Not sent yet');
    await page.click('#btn-send');
    await page.click('#modal-ok');
    expect(await lastToast(page, ' sent to CareWell Hospitals')).toBe(firstReport + ' sent to CareWell Hospitals');
    await expect(page.locator('#status-box')).toContainText('waiting for CareWell Hospitals');
    w.expectNone();
  });

  test('the CareWell reviewer changes the temporary password, reviews and rejects with a reason', async ({ page }) => {
    const w = watch(page);
    await login(page, { email: REVIEWER.email, password: temp });
    await expect(page).toHaveURL(/profile\.html\?tab=password&forced=1/);
    await expect(page.locator('#forced-box')).toContainText('You are using a temporary password');
    await page.fill('#pw-current', temp);
    await page.fill('#pw-new', REVIEWER.password);
    await page.fill('#pw-confirm', REVIEWER.password);
    await page.click('#btn-change-pw');
    await expect(page).toHaveURL(/governance\/company-dashboard\.html/, { timeout: 10_000 });
    await settle(page);
    await expect(page.locator('#status-title')).toContainText(firstReport);
    await expect(page.locator('#k-total')).toHaveText('12');
    await expect(page.locator('#content')).not.toContainText('Northwind');

    await page.click('#btn-open-latest');
    await settle(page);
    await expect(page.locator('#r-title')).toHaveText('Cloud Governance Report ' + firstReport);
    await expect(page.locator('#findings-title')).toContainText('Findings');
    await page.click('#btn-reject');
    await page.fill('#d-comment', 'no');
    await page.click('#d-confirm');
    await expect(page.locator('.modal .error-text')).toHaveText('Please give a reason (at least 5 characters) to reject');
    await page.fill('#d-comment', 'svc-backup-ehr is our disaster recovery account, please keep its access');
    await page.click('#d-confirm');
    expect(await lastToast(page, 'rejected. SecureShift was notified')).toBe(firstReport + ' rejected. SecureShift was notified.');
    await expect(page.locator('#decision-card')).toContainText('Rejected by Anita Desai');

    // another company's report: never visible
    await page.goto('/governance/company-report.html?id=1');
    await settle(page);
    await expect(page.locator('#r-title')).toHaveText('Report not found');
    w.allow(/API 404/);
    w.expectNone();
  });

  test('Cloud Admin sees the rejection and re-sends; the reviewer accepts', async ({ page }) => {
    const w = watch(page);
    await login(page, 'cloudadmin');
    await page.click('#btn-bell');
    await expect(page.locator('.notif-panel')).toContainText('CareWell Hospitals rejected ' + firstReport);
    await page.goto('/governance/reports.html');
    await settle(page);
    await page.locator('#rep-table tr', { hasText: firstReport }).click();
    await expect(page.locator('#status-box')).toContainText('svc-backup-ehr is our disaster recovery account');
    await page.click('#btn-resend');
    await page.click('#modal-ok');
    const toast = await lastToast(page, 'replaces');
    expect(toast).toMatch(new RegExp('^RPT-\\d+ sent to CareWell Hospitals \\(replaces ' + firstReport + '\\)$'));
    const second = toast.split(' ')[0];
    await logout(page);

    await login(page, { email: REVIEWER.email, password: REVIEWER.password });
    await page.goto('/governance/company-reports.html');
    await settle(page);
    await expect(page.locator('#rep-table')).toContainText(firstReport);
    await page.locator('#rep-table tr', { hasText: second }).click();
    await settle(page);
    await page.click('#btn-accept');
    await page.click('#d-confirm');
    expect(await lastToast(page, 'accepted. SecureShift was notified')).toBe(second + ' accepted. SecureShift was notified.');
    await logout(page);

    await login(page, 'cloudadmin');
    await page.goto('/governance/reports.html');
    await settle(page);
    await expect(page.locator('#rep-table tr', { hasText: second })).toContainText('Accepted');
    w.expectNone();
  });
});

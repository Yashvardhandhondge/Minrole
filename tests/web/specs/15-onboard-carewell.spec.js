// The faculty's question "what if a NEW company (a hospital) wants to use SecureShift?", in the browser, end to end:
// the Cloud Admin adds CareWell Hospitals, uploads its 3 JSON files (the server validates and analyses them), sees the
// analysis in the notifications and on the dashboard, generates the report for CareWell, opens it (preview, full report,
// download) and finds the analysis + report in the company's history. Only the Cloud Admin works in Cloud Governance.
const { test, expect } = require('@playwright/test');
const path = require('path');
const { watch, login, settle, lastToast } = require('./helpers');

const FILES = path.resolve(__dirname, '../../../backend/samples/governance/carewell-hospitals');
// filled by the analysis test, checked by the later tests
const result = { code: '', avg: '', highRisk: '', roles: '' };
let reportCode = '';

test.describe.serial('onboard CareWell Hospitals', () => {
  test('Cloud Admin adds the company (the form checks first)', async ({ page }) => {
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
    await expect(page.locator('#c-sub')).toHaveText('11 companies analysed in this workspace');

    // the new company is on top and not analysed yet
    const row = page.locator('#c-table tbody tr', { hasText: 'CareWell Hospitals' });
    await expect(page.locator('#c-table tbody tr').first()).toContainText('CareWell Hospitals');
    await expect(row).toContainText('Not analysed');
    await expect(row).toContainText('PENDING');
    await row.locator('[data-open]').click();
    await expect(page.locator('.modal h2')).toHaveText('CareWell Hospitals');
    await expect(page.locator('#history-table')).toContainText('No analysis yet');
    await page.click('#btn-company-identities');
    expect(await lastToast(page, 'has no analysis yet')).toBe('CareWell Hospitals has no analysis yet. Run the Analysis Wizard first.');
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
    await expect(page.locator('#r-id')).toHaveText(/^AN-\d{4}-\d+$/);
    result.code = (await page.locator('#r-id').innerText()).trim();
    expect(await lastToast(page, ' saved')).toBe('Analysis ' + result.code + ' saved');
    await expect(page.locator('#r-ids')).toHaveText('12');
    await expect(page.locator('#r-period')).toHaveText('08/31/2026 - 11/28/2026 (90 days)');
    result.avg = (await page.locator('#r-avg').innerText()).trim();
    result.highRisk = (await page.locator('#r-risk').innerText()).trim();
    result.roles = (await page.locator('#r-roles').innerText()).trim();

    await page.click('#btn-view-identities');
    await settle(page);
    await expect(page.locator('.table-foot')).toContainText('of 12 identities');
    await expect(page.locator('#id-table')).toContainText('svc-patient-portal');
    await expect(page.locator('#id-table')).toContainText('dr-anita-rao');
    w.expectNone();
  });

  test('the dashboard and the notifications show the new analysis', async ({ page }) => {
    const w = watch(page);
    await login(page, 'cloudadmin');
    await expect(page).toHaveURL(/governance\/dashboard\.html/);
    await expect(page.locator('#status-title')).toContainText('Latest analysis complete - CareWell Hospitals');
    await expect(page.locator('#k-total')).toHaveText('12');

    // the bell: the 3 messages of the analysis (newest first), unread
    await expect(page.locator('#btn-bell .dot')).toBeVisible();
    await page.click('#btn-bell');
    const panel = page.locator('.notif-panel');
    await expect(panel).toContainText('Analysis ' + result.code + ' completed for CareWell Hospitals');
    await expect(panel).toContainText(result.roles + ' generated roles are waiting for review');
    await expect(panel).toContainText(result.highRisk + ' new high-risk unused permissions found');
    await expect(panel.locator('.notif-item.unread', { hasText: result.code })).toHaveCount(1);
    await page.click('#mark-read');
    expect(await lastToast(page, 'marked as read')).toMatch(/^All notifications marked as read \(\d+\)$/);
    await expect(page.locator('#btn-bell .dot')).toBeHidden();
    w.expectNone();
  });

  test('Cloud Admin generates the report for CareWell and opens it', async ({ page }) => {
    const w = watch(page);
    await login(page, 'cloudadmin');
    await page.goto('/governance/reports.html');
    await settle(page);
    await page.click('#btn-generate');
    await expect(page.locator('.modal')).toContainText('The report uses the latest analysis for the selected company.');
    // only companies with an analysis are offered (the server needs one); the option text is the company name
    const options = await page.locator('#g-company option').allInnerTexts();
    expect(options).toContain('CareWell Hospitals');
    expect(options).toContain('Northwind Traders');
    expect(options).not.toContain('Tailspin Airlines');   // never analysed
    await page.selectOption('#g-company', { label: 'CareWell Hospitals' });
    await page.click('#btn-confirm-generate');
    const toast = await lastToast(page, 'generated for CareWell Hospitals');
    expect(toast).toMatch(/^RPT-\d+ generated for CareWell Hospitals$/);
    reportCode = toast.split(' ')[0];

    // the new report is on top of the list with the numbers of the analysis, and it is shown in the preview
    const row = page.locator('#rep-table tbody tr', { hasText: reportCode });
    await expect(page.locator('#rep-table tbody tr').first()).toContainText(reportCode);
    await expect(row.locator('td').nth(1)).toHaveText('CareWell Hospitals');
    await expect(row.locator('td').nth(3)).toHaveText('12');
    await expect(row.locator('td').nth(4)).toHaveText(result.avg);
    await expect(page.locator('#pv-title')).toHaveText('Report Preview - ' + reportCode);
    await expect(page.locator('#preview h3')).toHaveText('Cloud Governance Report · ' + reportCode);
    await expect(page.locator('#preview')).toContainText('CareWell Hospitals · ');
    await expect(page.locator('#preview .mini-stats b').first()).toHaveText('12');
    await expect(page.locator('#preview ol li')).toHaveCount(3);   // Fix First = the 3 highest scores
    const bands = await page.locator('#preview .hbar > span:last-child').allInnerTexts();
    expect(bands.map(Number).reduce((a, b) => a + b, 0)).toBe(12);

    // View another report, then the CareWell one again
    await page.locator('#rep-table tr', { hasText: 'RPT-1110' }).locator('[data-view]').click();
    await expect(page.locator('#preview h3')).toHaveText('Cloud Governance Report · RPT-1110');
    await row.locator('[data-view]').click();
    await expect(page.locator('#preview h3')).toHaveText('Cloud Governance Report · ' + reportCode);

    // Open Full Report: the HTML made by the server, with every identity of the analysis
    await page.click('#btn-open');
    await expect(page.locator('.modal h2')).toHaveText(reportCode + ' - Full Report');
    const frame = page.frameLocator('#report-frame');
    await expect(frame.locator('h1')).toHaveText('Cloud Governance Report');
    await expect(frame.locator('body')).toContainText(reportCode + ' · CareWell Hospitals · Generated ');
    await expect(frame.locator('table tr')).toHaveCount(13);   // header + 12 identities
    await expect(frame.locator('body')).toContainText('svc-patient-portal');
    await page.click('.modal [data-close]');

    // Download: <code>.html
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#btn-download')]);
    expect(download.suggestedFilename()).toBe(reportCode + '.html');
    w.expectNone();
  });

  test('the Companies page shows CareWell with its analysis and report history (?open=)', async ({ page }) => {
    const w = watch(page);
    await login(page, 'cloudadmin');
    const id = await page.evaluate(() => SS.api.get('/api/companies').then(l => l.find(c => c.name === 'CareWell Hospitals').companyId));
    await page.goto('/governance/companies.html?open=' + id);
    await settle(page);
    await expect(page.locator('.modal h2')).toHaveText('CareWell Hospitals');
    await expect(page.locator('.modal')).toContainText(result.code + ' on ');
    const history = page.locator('#history-table tbody tr');
    await expect(history).toHaveCount(1);
    await expect(history).toContainText(result.code);
    await expect(history).toContainText('08/31/2026 - 11/28/2026');
    await expect(history.locator('td').nth(2)).toHaveText('12');
    await expect(history).toContainText(reportCode);
    await page.click('#btn-company-identities');
    await expect(page).toHaveURL(/governance\/identities\.html\?company=/);
    await settle(page);
    await expect(page.locator('.table-foot')).toContainText('of 12 identities');
    w.expectNone();
  });
});

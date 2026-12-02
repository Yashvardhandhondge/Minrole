// Public pages: the login page has no "Remember Me" any more (faculty change) and "Forgot Password?" sits on the right.
const { test, expect } = require('@playwright/test');
const { watch, login } = require('./helpers');

test.describe('Login page', () => {
  test('no Remember Me; Forgot Password is aligned to the right of the form', async ({ page }) => {
    const problems = watch(page);
    await page.goto('/login.html');
    await expect(page.locator('#remember')).toHaveCount(0);
    await expect(page.locator('.auth-card')).not.toContainText(/remember/i);

    const forgot = await page.locator('#forgot').boundingBox();
    const form = await page.locator('#login-form').boundingBox();
    expect(Math.abs((form.x + form.width) - (forgot.x + forgot.width))).toBeLessThan(4);

    // the email is not kept in the browser after a login
    await login(page, 'admin');
    const kept = await page.evaluate(() => Object.keys(localStorage).filter(k => /remember/i.test(k)));
    expect(kept).toEqual([]);
    problems.expectNone();
  });
});

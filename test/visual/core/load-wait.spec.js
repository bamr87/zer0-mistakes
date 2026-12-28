/**
 * Bounded `load` wait — a third-party subresource that never answers must not
 * stall the shared page-ready helper.
 *
 * Regression: bamr87/bamr87#1160. `waitForJekyll()` and `gotoOrSkip()` in
 * fixtures.js awaited `page.waitForLoadState('load')` with no timeout, so one
 * stalled third-party request (GTM, giscus, a CDN) held every spec until the
 * 45 s per-test timeout — 8 specs x retries per red CI run.
 *
 * The GTM loader skips localhost, so the dev server this suite runs against
 * never requests googletagmanager.com on its own. The init script below
 * inserts the same async `gtm.js` <script> the loader inserts on a real host,
 * before `load` fires, and the route never fulfils it: exactly the CI stall.
 *
 * Run: npm run test:smoke
 */
const { test, expect } = require('@playwright/test');
const { waitForJekyll } = require('../fixtures');

test.describe('waitForJekyll — bounded load wait', () => {
  test('a third-party request that never answers does not stall waitForJekyll', async ({ page }) => {
    // Tighter than the 45 s default so the unbounded wait fails fast.
    test.setTimeout(30000);

    // Never fulfilled, continued or aborted: the request stays pending.
    await page.route('https://www.googletagmanager.com/**', () => {});
    await page.addInitScript(() => {
      document.addEventListener('DOMContentLoaded', () => {
        const s = document.createElement('script');
        s.async = true;
        s.src = 'https://www.googletagmanager.com/gtm.js?id=GTM-STALLED';
        document.head.appendChild(s);
      });
    });

    const started = Date.now();
    await waitForJekyll(page, '/');
    const elapsed = Date.now() - started;

    expect(elapsed, `waitForJekyll took ${elapsed} ms`).toBeLessThan(15000);
    await expect(page.locator('main').first()).toBeVisible();
  });
});

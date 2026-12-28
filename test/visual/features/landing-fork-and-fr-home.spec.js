// @ts-check
// Landing Fork URL, French home, and local vscode:// gating.
// Tagged @critical so the PR gate runs it.

const { test, expect } = require('@playwright/test');
const { waitForJekyll } = require('../fixtures');

test.describe('Landing fork URL and French home', { tag: '@critical' }, () => {
  test('Fork Project points at /fork, not /fork/fork', async ({ page }) => {
    await waitForJekyll(page, '/');
    const fork = page.getByRole('link', { name: /Fork Project/i });
    await expect(fork).toHaveCount(1);
    await expect(fork).toHaveAttribute('href', /github\.com\/[^/]+\/[^/]+\/fork\/?$/);
    const href = await fork.getAttribute('href');
    expect(href).not.toMatch(/\/fork\/fork/);
  });

  test('French home /fr/ is a real page, and /fr/docs/ breadcrumb resolves', async ({ page }) => {
    const home = await page.goto('/fr/');
    expect(home && home.ok()).toBeTruthy();
    await expect(page.getByRole('heading', { name: 'Français', exact: true })).toBeVisible();

    await waitForJekyll(page, '/fr/docs/');
    // Breadcrumbs live in the Settings offcanvas on this theme, so assert the
    // href in the DOM rather than visibility of the closed panel.
    const crumb = page.locator('nav.breadcrumbs a[href$="/fr/"], nav.breadcrumbs a[href$="/fr"]');
    await expect(crumb.first()).toHaveAttribute('href', /\/fr\/?$/);
    const href = await crumb.first().getAttribute('href');
    const response = await page.request.get(href);
    expect(response.ok()).toBeTruthy();
  });

  test('dev server keeps the local Open in VS Code shortcut', async ({ page }) => {
    await waitForJekyll(page, '/');
    await page.locator('[data-bs-target="#info-section"], [href="#info-section"]').first().click({ trial: true }).catch(() => {});
    const html = await page.content();
    expect(html).toContain('vscode://file');
  });
});

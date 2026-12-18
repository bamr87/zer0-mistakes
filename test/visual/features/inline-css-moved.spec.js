/**
 * ============================================================================
 * Inline <style> blocks moved into Sass (Sass rule 4)
 * ----------------------------------------------------------------------------
 * The news, section and sitemap-collection layouts, the section sidebar, the
 * sitemap table, the cookie-consent modal and the AI chat widget each carried
 * an inline <style> block. They now live in _sass/ partials compiled into
 * main.css. Layout-only rules are scoped to the `zer0-layout-<name>` class
 * root.html puts on <body>, so they apply exactly where the inline block used
 * to render. Three things must stay true:
 *
 *   1. No static inline <style> comes back on those pages. The only blocks
 *      left are generated from _config.yml values (nanobar, SVG background,
 *      colour tokens), which cannot live in a precompiled stylesheet.
 *   2. The moved rules still apply on their own layout.
 *   3. They do not leak: a layout's bare selectors (`.card`, `.sidebar-nav
 *      .nav-link`, `.sort-icon`) must not match on other layouts.
 * ============================================================================
 */
const { test, expect } = require('@playwright/test');
const { UI_ROUTES, gotoOrSkip } = require('../fixtures');

const ROUTES = [
  { route: '/news/', layout: 'news' },
  { route: '/news/technology/', layout: 'section' },
  { route: '/sitemap/', layout: 'sitemap-collection' },
];

const style = (locator, prop) => locator.evaluate((el, p) => getComputedStyle(el)[p], prop);

test.describe('Inline <style> blocks moved into Sass', () => {
  for (const r of ROUTES) {
    test(`${r.route} (${r.layout}) has its body scope class and no static inline <style>`, async ({ page }) => {
      await gotoOrSkip(page, r.route);
      await expect(page.locator('body')).toHaveClass(new RegExp(`\\bzer0-layout-${r.layout}\\b`));
      // Check the HTML as served (scripts may add runtime <style> tags later).
      const html = await (await page.request.get(r.route)).text();
      const served = (html.match(/<style[^>]*>/g) || []).filter(
        (tag) => !/id="nanobar-theme"|id="zer0-tokens-inline"|data-zer0-bg-overrides/.test(tag));
      expect(served, `static <style> tags served on ${r.route}`).toEqual([]);
    });
  }

  test('section layout: sidebar link rules apply on section pages', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await gotoOrSkip(page, '/news/technology/');
    const link = page.locator('.section-sidebar-desktop .sidebar-nav .nav-link').first();
    await expect(link).toBeAttached();
    expect(await style(link, 'borderLeftWidth')).toBe('3px');
    expect(await style(link, 'paddingLeft')).toBe('16px');
    expect(await style(link, 'display')).toBe('flex');
  });

  test('news layout: cards keep the 0.2s transform transition', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await gotoOrSkip(page, '/news/');
    const card = page.locator('.card').first();
    await expect(card).toBeAttached();
    // The news rule overrides the global `.card { transition: all 0.4s }`.
    expect(await style(card, 'transitionProperty')).toBe('transform');
    expect(await style(card, 'transitionDuration')).toBe('0.2s');
  });

  test('sitemap layout: column widths and outline badge still apply', async ({ page }) => {
    await gotoOrSkip(page, '/sitemap/');
    const actions = page.locator('.sitemap-col-actions').first();
    await expect(actions).toBeAttached();
    expect(await style(actions, 'width')).toBe('80px');
    const badge = page.locator('.badge.bg-outline-primary').first();
    if (await badge.count()) expect(await style(badge, 'backgroundColor')).toBe('rgba(0, 0, 0, 0)');
  });

  test('layout-scoped rules do not leak onto other layouts', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await gotoOrSkip(page, UI_ROUTES.home);
    await expect(page.locator('body')).not.toHaveClass(/\bzer0-layout-(news|section|sitemap-collection)\b/);
    // Probe elements that the news/section/sitemap rules would match if unscoped.
    const probe = await page.evaluate(() => {
      const host = document.createElement('div');
      host.innerHTML = `
        <div id="probe-card" class="card"></div>
        <div class="sidebar-nav"><a id="probe-link" class="nav-link" href="#">x</a></div>
        <span id="probe-sort" class="sort-icon"></span>`;
      document.body.appendChild(host);
      const cs = (id) => getComputedStyle(document.getElementById(id));
      const out = {
        cardDuration: cs('probe-card').transitionDuration,
        linkBorder: cs('probe-link').borderLeftWidth,
        sortOpacity: cs('probe-sort').opacity,
      };
      host.remove();
      return out;
    });
    expect(probe.cardDuration, '.card transition leaked from news').not.toBe('0.2s');
    expect(probe.linkBorder, '.sidebar-nav .nav-link border leaked from section').not.toBe('3px');
    expect(probe.sortOpacity, '.sort-icon opacity leaked from sitemap').toBe('1');
  });
});

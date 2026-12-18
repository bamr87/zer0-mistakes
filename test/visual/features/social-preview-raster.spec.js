// =============================================================================
// social-preview-raster.spec.js — og:image is always a raster image (#696)
// =============================================================================
// _includes/content/seo.html used to copy an SVG `preview` (or site.og_image)
// into og:image / twitter:image verbatim. The large link-preview consumers
// accept only raster images there, so those pages shared with no picture. An
// SVG cover now resolves to a raster companion (preview_raster, og_image, a
// raster preview, site.og_image_raster, site.og_image), or the tags are
// omitted. The on-page cover keeps the SVG.
//
// The Liquid contract (every fallback, the no-raster case, jekyll-seo-tag
// precedence) is pinned with fixture builds in test/test_social_preview_image.rb,
// which test/test_core.sh runs. This spec checks the rendered site:
//   • each page emits one og:image and one twitter:image with the same URL
//   • that URL is never an SVG, and it is served as PNG/JPEG/GIF/WebP
//   • on the evidence fixture page (only present in the consumer-overlay
//     build from test/visual/evidence/social-preview-raster/README.md), the
//     tags use the raster companion while the intro banner keeps the SVG
// Playwright cannot rebuild the site with an SVG site banner mid-run, so the
// before/after for that consumer setup lives in the evidence folder.
// =============================================================================

const { test, expect } = require('@playwright/test');
const { waitForJekyll } = require('../fixtures');

const ROUTES = ['/', '/faq/', '/docs/features/preview-image-generator/'];
const FIXTURE = '/social-preview-fixture/';
const RASTER_TYPE = /^image\/(png|jpe?g|gif|webp)\b/i;

/** og:image / twitter:image values on the current page. */
async function socialImages(page) {
  const og = await page.locator('meta[property="og:image"]').evaluateAll((m) => m.map((e) => e.content));
  const tw = await page.locator('meta[name="twitter:image"]').evaluateAll((m) => m.map((e) => e.content));
  return { og, tw };
}

/**
 * Fetch an og:image URL from the server under test. Builds stamp absolute
 * URLs with site.url, which need not be the host Playwright is talking to.
 */
async function fetchImage(page, url) {
  const u = new URL(url, page.url());
  const local = ['localhost', '127.0.0.1'].includes(u.hostname);
  const target = local ? new URL(u.pathname + u.search, page.url()).href : u.href;
  const res = await page.request.get(target);
  return { status: res.status(), type: (res.headers()['content-type'] || '').split(';')[0] };
}

const extensionOf = (url) => new URL(url, 'http://x').pathname.split('.').pop().toLowerCase();

test.describe('Social preview images are raster (#696)', () => {
  for (const route of ROUTES) {
    test(`${route} declares one raster og:image matching twitter:image`, async ({ page }) => {
      await waitForJekyll(page, route);
      const { og, tw } = await socialImages(page);
      test.skip(og.length === 0 && tw.length === 0, `${route} declares no social image`);

      expect(og, 'exactly one og:image').toHaveLength(1);
      expect(tw, 'twitter:image mirrors og:image').toEqual(og);
      expect(['svg', 'svgz'], `og:image ${og[0]} must not be an SVG`).not.toContain(extensionOf(og[0]));

      const img = await fetchImage(page, og[0]);
      expect(img.status, `${og[0]} is served`).toBe(200);
      expect(img.type, `${og[0]} is served as a raster type`).toMatch(RASTER_TYPE);
    });
  }

  test('an SVG cover keeps the SVG on the page and shares its raster companion', async ({ page }) => {
    const res = await page.goto(FIXTURE, { waitUntil: 'load' });
    test.skip(!res || res.status() === 404, 'fixture page only exists in the evidence build');

    const { og, tw } = await socialImages(page);
    expect(og).toHaveLength(1);
    expect(tw).toEqual(og);
    expect(new URL(og[0]).pathname).toBe('/assets/images/previews/ai-preview-image-generator.png');
    const img = await fetchImage(page, og[0]);
    expect(img.type).toMatch(RASTER_TYPE);

    const banner = await page.locator('.bd-intro').evaluate((el) => getComputedStyle(el).backgroundImage);
    expect(banner, 'the intro banner still draws the SVG cover').toContain('/assets/backgrounds/gradients/sunrise.svg');
  });
});

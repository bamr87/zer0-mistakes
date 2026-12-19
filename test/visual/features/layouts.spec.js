/**
 * ============================================================================
 * Layout & UI framework spec — landing, default, article, breadcrumbs,
 * section archive, intro hero, welcome, keyboard shortcuts, token wiring
 * ----------------------------------------------------------------------------
 * Structural and accessibility checks for the layouts touched by the v1.8 UI/UX
 * framework refresh (ZER0-019/040/047/062/063/064):
 *
 *   - landing.html       : data-driven hero + features + get-started sections
 *   - default.html       : intro gating, FAB stack, breadcrumbs
 *   - article.html       : single H1, sidebar resolution per post_type,
 *                          hero opt-in + LCP loading / reserved box (#303, #485)
 *   - section archive     : sidebar + posts grid containment (e.g. /news/*)
 *   - welcome.html       : onboarding accordions
 *
 * Also covers the intro hero's meta-footer/actions layout and the global
 * keyboard-shortcuts help modal (bound from default chrome, reachable from
 * any page).
 *
 * Many sites won't have all of these URLs populated, so each test guards
 * with `test.skip()` when the route 404s. This keeps the suite green for
 * minimal fork installations while still exercising what's there.
 * ============================================================================
 */
const path = require('path');
const { test, expect } = require('@playwright/test');
const {
  VIEWPORTS,
  UI_ROUTES,
  waitForJekyll,
  gotoOrSkip,
  assertStackedVertically,
} = require('../fixtures');

test.describe('Landing layout', { tag: '@critical' }, () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize(VIEWPORTS.desktop);
  });

  test('homepage exposes exactly one accessible h1', async ({ page }) => {
    await waitForJekyll(page, '/');
    // getByRole respects display:none / aria-hidden, so README-as-homepage
    // setups that hide the body's leading <h1> via SCSS pass cleanly.
    const headings = page.getByRole('heading', { level: 1 });
    const count = await headings.count();
    expect(count, 'A page should expose exactly one h1 for assistive tech').toBe(1);
  });

  test('features section renders from _data/landing.yml', async ({ page }) => {
    await waitForJekyll(page, '/');
    const features = page.locator('#features');
    if (await features.count() === 0) {
      test.skip(true, 'Landing layout not in use on /');
      return;
    }
    await expect(features).toBeVisible();
    // Three cards rendered by default (theme ships with three landing.features.items)
    const cards = features.locator('.landing-feature-card');
    expect(await cards.count()).toBeGreaterThanOrEqual(1);
  });

  test('hero CTA buttons expose accessible names', async ({ page }) => {
    await waitForJekyll(page, '/');
    const ctas = page.locator('.landing-hero a.btn');
    const count = await ctas.count();
    for (let i = 0; i < count; i++) {
      const cta = ctas.nth(i);
      const text = (await cta.textContent() || '').trim();
      const ariaLabel = await cta.getAttribute('aria-label');
      expect(text.length + (ariaLabel?.length ?? 0)).toBeGreaterThan(0);
    }
  });
});

test.describe('Posts archive (/pages/) — pagination', () => {
  test('active page exposes aria-current="page"', async ({ page }) => {
    await gotoOrSkip(page, '/pages/');
    const wrapper = page.locator('[data-posts-archive]');
    if (await wrapper.count() === 0) {
      test.skip(true, 'No posts archive on this site');
      return;
    }
    const active = page.locator('#pagination-controls .page-item.active .page-link');
    if (await active.count() === 0) {
      test.skip(true, 'No pagination rendered (single page of posts)');
      return;
    }
    await expect(active.first()).toHaveAttribute('aria-current', 'page');
  });
});

test.describe('Default layout — chrome', { tag: '@critical' }, () => {
  test('breadcrumbs <nav> exposes aria-label', async ({ page }) => {
    await gotoOrSkip(page, '/about/');
    const nav = page.locator('nav.breadcrumbs[aria-label]');
    if (await nav.count() === 0) {
      test.skip(true, 'Breadcrumbs not rendered on /about/');
      return;
    }
    const label = await nav.first().getAttribute('aria-label');
    expect((label || '').length).toBeGreaterThan(0);
  });

  test('breadcrumbs are <ol> with <li> children (no orphan <i>)', async ({ page }) => {
    await gotoOrSkip(page, '/about/');
    const nav = page.locator('nav.breadcrumbs');
    if (await nav.count() === 0) {
      test.skip(true, 'Breadcrumbs not rendered on /about/');
      return;
    }
    const directIconChild = await page.evaluate(() => {
      const ol = document.querySelector('nav.breadcrumbs ol');
      if (!ol) return false;
      return Array.from(ol.children).some((c) => c.tagName === 'I');
    });
    expect(directIconChild, '<ol> children must be <li>, not <i>').toBe(false);
  });
});

test.describe('Article layout — single H1', { tag: '@critical' }, () => {
  test('article post has exactly one h1', async ({ page }) => {
    const response = await page.goto('/posts/', { waitUntil: 'domcontentloaded' });
    if (!response || response.status() >= 400) {
      test.skip(true, 'No /posts/ archive');
      return;
    }
    await page.waitForLoadState('load');
    // Click the first post link to reach an article page
    const firstPost = page.locator('article a, .post-item a').first();
    if (await firstPost.count() === 0) {
      test.skip(true, 'No posts to follow');
      return;
    }
    await firstPost.click();
    await page.waitForLoadState('load');
    const headings = page.getByRole('heading', { level: 1 });
    const count = await headings.count();
    expect(count, 'Article pages should never duplicate the post title').toBe(1);
  });
});

// =============================================================================
// Article hero — show_hero opt-in (issue #303)
// =============================================================================
// _layouts/article.html renders the page's preview: image as a top-of-article
// hero (figure.featured-hero) automatically for featured/breaking posts.
// show_hero: true opts ANY post_type into that hero without promoting the
// post (sidebar, typography and the post-type badge keep their post_type
// defaults). The flag is nil on every existing post, so default output is
// unchanged — proven by a whole-build before/after diff in
// test/visual/evidence/show-hero/ (only the opted-in post differs).
//
// Fixtures (real demo content):
//   opted-in : 2026-06-17 coffee post — standard + show_hero: true
//   control  : 2026-06-16 favicon post — standard, no flag
//   featured : 2025-01-22 git-workflow post — auto-hero, must keep working
test.describe('Article hero — show_hero opt-in (issue #303)', () => {
  const OPTED_IN = '/posts/2026/06/17/bayesian-modeled-my-coffee-and-wept-with-joy/';
  const STANDARD = '/posts/2026/06/16/favicon-ico-unlocked-door-to-collapse/';
  const FEATURED = '/posts/2025/01/22/git-workflow-best-practices/';

  test('standard post with show_hero: true renders its preview as the hero', async ({ page }) => {
    await waitForJekyll(page, OPTED_IN);
    const hero = page.locator('figure.featured-hero');
    await expect(hero).toHaveCount(1);
    const loaded = await hero.locator('img').first().evaluate((img) => img.complete && img.naturalWidth > 0);
    expect(loaded, 'hero image must actually load').toBe(true);
    // Opt-in must NOT promote the post: standard posts carry no post-type badge.
    await expect(page.locator('#page-title .badge, .post-type-badge')).toHaveCount(0);
  });

  test('standard post without the flag still renders no hero', async ({ page }) => {
    await waitForJekyll(page, STANDARD);
    await expect(page.locator('figure.featured-hero')).toHaveCount(0);
  });

  test('featured posts keep their automatic hero', async ({ page }) => {
    await waitForJekyll(page, FEATURED);
    await expect(page.locator('figure.featured-hero')).toHaveCount(1);
  });
});

// =============================================================================
// Article hero — LCP image loading (issue #485)
// =============================================================================
// The hero is the above-the-fold LCP element, so it must not inherit
// components/preview-image.html's lazy default, and its box must be reserved
// BEFORE the image arrives or the article text jumps when it does. The box is
// pinned in CSS (.featured-hero img { aspect-ratio }) rather than by width/
// height attributes because preview assets vary in shape — the portrait case
// below serves the real 720x960 asset under the hero's URL. Evidence:
// test/visual/evidence/hero-lcp/.
test.describe('Article hero — LCP image loading (issue #485)', () => {
  const HERO_POST = '/posts/2026/06/17/bayesian-modeled-my-coffee-and-wept-with-joy/';
  const PREVIEWS = '**/images/previews/**';
  const PORTRAIT = path.join(__dirname, '../../../assets/images/previews/site-personalization-configuration.png');

  /** Hero geometry + where the content after the figure starts (document coords). */
  const measure = (page) => page.locator('figure.featured-hero img').evaluate((img) => {
    const r = img.getBoundingClientRect();
    const next = img.closest('figure').nextElementSibling;
    return {
      w: r.width,
      h: r.height,
      nextTop: next ? next.getBoundingClientRect().top + window.scrollY : null,
      loaded: img.complete && img.naturalWidth > 0,
      natural: [img.naturalWidth, img.naturalHeight],
      objectFit: getComputedStyle(img).objectFit,
    };
  });

  /** Hold every preview-image response until release() — the "slow network" state. */
  async function holdPreviews(page, fulfill) {
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    await page.route(PREVIEWS, async (route) => {
      await gate;
      if (fulfill && route.request().url() === fulfill.url) await route.fulfill({ path: fulfill.path });
      else await route.continue();
    });
    return () => release();
  }

  test('hero loads eagerly at high priority; related-post cards stay lazy', async ({ page }) => {
    await waitForJekyll(page, HERO_POST);
    const hero = page.locator('figure.featured-hero img');
    await expect(hero).toHaveCount(1);
    await expect(hero).toHaveAttribute('loading', 'eager');
    await expect(hero).toHaveAttribute('fetchpriority', 'high');

    const related = page.locator('.related-posts img');
    expect(await related.count(), 'fixture post must render related-post cards').toBeGreaterThan(0);
    for (const img of await related.all()) {
      await expect(img).toHaveAttribute('loading', 'lazy');
      expect(await img.getAttribute('fetchpriority'), 'below-the-fold cards get no priority hint').toBeNull();
    }
  });

  test('hero box is reserved before the image arrives — no layout shift', async ({ page }) => {
    const release = await holdPreviews(page);
    await page.goto(HERO_POST, { waitUntil: 'domcontentloaded' });
    const pending = await measure(page);
    expect(pending.loaded, 'image must still be in flight for this measurement').toBe(false);
    expect(pending.h, 'the box must be reserved, not collapsed to 0').toBeCloseTo(Math.min(pending.w * 2 / 3, 500), 0);

    release();
    await expect.poll(async () => (await measure(page)).loaded).toBe(true);
    const loaded = await measure(page);
    expect(loaded.h, 'hero height must not change when the image lands').toBeCloseTo(pending.h, 0);
    expect(loaded.nextTop, 'content below the hero must not move').toBeCloseTo(pending.nextTop, 0);
  });

  test('a portrait preview fills the same box, cropped not distorted', async ({ page }) => {
    // Serve the real 720x960 portrait asset under the hero's own URL.
    await page.goto(HERO_POST, { waitUntil: 'domcontentloaded' });
    const heroUrl = await page.locator('figure.featured-hero img').evaluate((img) => img.currentSrc || img.src);
    const release = await holdPreviews(page, { url: heroUrl, path: PORTRAIT });
    await page.reload({ waitUntil: 'domcontentloaded' });
    const pending = await measure(page);
    release();
    await expect.poll(async () => (await measure(page)).loaded).toBe(true);
    const loaded = await measure(page);
    expect(loaded.natural, 'the portrait asset must be what loaded').toEqual([720, 960]);
    expect(loaded.objectFit, 'cover crops to the box instead of stretching').toBe('cover');
    expect(loaded.h).toBeCloseTo(pending.h, 0);
    expect(loaded.nextTop).toBeCloseTo(pending.nextTop, 0);
  });
});

/** A page with the docs sidebar (#bdSidebar), so `b` has something to toggle. */
const SHORTCUTS_ROUTE = '/docs/installation/';

test.describe('Keyboard shortcuts help modal', () => {
  test('pressing ? opens the shortcuts modal', async ({ page }) => {
    await waitForJekyll(page, '/');
    const modal = page.locator('#zer0-shortcuts-modal');
    if (await modal.count() === 0) {
      test.skip(true, 'shortcuts-modal not present');
      return;
    }
    // Ensure body is focused so the keydown reaches our document listener,
    // then dispatch a synthetic '?' keydown. Playwright's `keyboard.press`
    // for `Shift+/` does not always yield `event.key === '?'` cross-platform.
    await page.evaluate(() => document.body.focus());
    await page.evaluate(() => {
      const ev = new KeyboardEvent('keydown', {
        key: '?',
        code: 'Slash',
        shiftKey: true,
        bubbles: true,
        cancelable: true,
      });
      document.dispatchEvent(ev);
    });
    await expect(modal).toHaveClass(/show/, { timeout: 2000 });
  });

  // WCAG 2.1.4 Character Key Shortcuts (issue #684): a visitor can turn the
  // single-key shortcuts off, and then `b` and `?` must do nothing.
  test('with the Keyboard shortcuts switch off, b and ? take no action', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('zer0-shortcuts', 'off'));
    await waitForJekyll(page, SHORTCUTS_ROUTE);
    // KeyboardShortcuts is installed in navigation init phase 1.
    await page.waitForFunction(() => !!window.zer0Navigation?.getModule?.('keyboard'));

    const sidebarState = () => page.evaluate(() => {
      const el = document.getElementById('bdSidebar');
      const wrapper = el?.closest('.bd-sidebar');
      return {
        present: !!el,
        className: el?.className ?? null,
        wrapperClass: wrapper?.className ?? null,
        prefHidden: document.documentElement.classList.contains('bd-sidebar-pref-hidden'),
      };
    });
    const before = await sidebarState();
    expect(before.present, `#bdSidebar on ${SHORTCUTS_ROUTE}`).toBe(true);

    const prevented = await page.evaluate(() => {
      document.body.focus();
      const fire = (init) => {
        const ev = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
        document.body.dispatchEvent(ev);
        return ev.defaultPrevented;
      };
      // All six single-key shortcuts: [ ] / b t ?
      return {
        prev: fire({ key: '[', code: 'BracketLeft' }),
        next: fire({ key: ']', code: 'BracketRight' }),
        search: fire({ key: '/', code: 'Slash' }),
        b: fire({ key: 'b', code: 'KeyB' }),
        t: fire({ key: 't', code: 'KeyT' }),
        help: fire({ key: '?', code: 'Slash', shiftKey: true }),
      };
    });
    expect(prevented, 'no preventDefault while shortcuts are off').toEqual({
      prev: false, next: false, search: false, b: false, t: false, help: false,
    });
    // Give a (wrongly) handled toggle time to apply before comparing.
    await page.waitForTimeout(400);
    expect(await sidebarState()).toEqual(before);
    await expect(page.locator('#zer0-shortcuts-modal')).not.toHaveClass(/show/);

    // Switching back on (as the Settings switch does) re-enables `?` without a reload.
    await page.evaluate(() => window.zer0Navigation.getModule('keyboard').setEnabled(true));
    expect(await page.evaluate(() => localStorage.getItem('zer0-shortcuts'))).toBe('on');
    await expect(page.locator('[data-zer0-shortcuts-toggle]').first()).toBeChecked();
    await page.evaluate(() => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', {
        key: '?', code: 'Slash', shiftKey: true, bubbles: true, cancelable: true,
      }));
    });
    await expect(page.locator('#zer0-shortcuts-modal')).toHaveClass(/show/, { timeout: 2000 });
  });
});

test.describe('Welcome layout', () => {
  test('welcome page has an h1 when present', async ({ page }) => {
    await gotoOrSkip(page, '/welcome/');
    const headings = page.getByRole('heading', { level: 1 });
    expect(await headings.count()).toBeGreaterThanOrEqual(1);
  });
});

test.describe('Token wiring', () => {
  test('--zer0-color-primary is defined on :root', async ({ page }) => {
    await waitForJekyll(page, '/');
    const value = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--zer0-color-primary').trim()
    );
    expect(value.length, '--zer0-color-primary must resolve to a value').toBeGreaterThan(0);
  });

  test('--zer0-bp-lg is defined on :root', async ({ page }) => {
    await waitForJekyll(page, '/');
    const value = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--zer0-bp-lg').trim()
    );
    expect(value).toMatch(/^\d+px$/);
  });
});

// Dedup: the "Axe smoke — refreshed layouts (advisory)" describe block
// (homepage axe scan, threshold <25) is dropped here — it is a confirmed
// duplicate of core/accessibility.spec.js's "UI refresh smoke" per-viewport
// axe scan (same route, same axe tags), which is already stricter (<20).

test.describe('Intro hero — layout and metadata', { tag: '@critical' }, () => {
  test('meta footer wraps actions and stacks below description', async ({ page }) => {
    await page.setViewportSize(VIEWPORTS.desktop);
    await gotoOrSkip(page, UI_ROUTES.quickstart);

    const intro = page.locator('.bd-intro');
    if ((await intro.count()) === 0) {
      test.skip(true, 'No intro on this page');
      return;
    }

    const footer = intro.locator('.bd-intro-meta-footer');
    await expect(footer).toBeVisible();
    await expect(footer.locator('.bd-intro-actions')).toBeVisible();
    await expect(footer.locator('.bd-intro-meta-row[aria-label]')).toBeVisible();

    const description = intro.locator('.bd-intro-description');
    if (await description.count()) {
      await assertStackedVertically(expect, description.first(), footer);
    }

    const actions = footer.locator('.bd-intro-actions button, .bd-intro-actions a.btn');
    expect(await actions.count()).toBeGreaterThanOrEqual(2);
  });

  test('intro action buttons share consistent height', async ({ page }) => {
    await page.setViewportSize(VIEWPORTS.desktop);
    await gotoOrSkip(page, UI_ROUTES.quickstartArticle);

    const buttons = page.locator('.bd-intro-actions .btn:not(.dropdown-toggle)');
    const count = await buttons.count();
    if (count < 2) {
      test.skip(true, 'Intro actions not rendered');
      return;
    }

    const heights = [];
    for (let i = 0; i < count; i++) {
      const box = await buttons.nth(i).boundingBox();
      if (box) heights.push(box.height);
    }
    const maxDelta = Math.max(...heights) - Math.min(...heights);
    expect(maxDelta, 'Action buttons should be similar height').toBeLessThanOrEqual(14);
  });
});

test.describe('Section archive — sidebar and grid', { tag: '@critical' }, () => {
  test('news section page loads with layout containment', async ({ page }) => {
    await page.setViewportSize(VIEWPORTS.desktop);
    await gotoOrSkip(page, UI_ROUTES.newsSection);

    await expect(page.locator('.section-layout, #all-posts').first()).toBeVisible();

    const sidebar = page.locator('.section-layout-sidebar, aside.section-layout-sidebar').first();
    const posts = page.locator('#all-posts').first();
    if ((await sidebar.count()) === 0 || (await posts.count()) === 0) {
      test.skip(true, 'Section sidebar or posts grid missing');
      return;
    }

    const sidebarBox = await sidebar.boundingBox();
    const postsBox = await posts.boundingBox();
    if (!sidebarBox || !postsBox) return;
    expect(postsBox.x).toBeGreaterThanOrEqual(sidebarBox.x + sidebarBox.width - 8);
  });
});

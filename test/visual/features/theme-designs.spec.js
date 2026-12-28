/**
 * ============================================================================
 * Theme designs spec — the second theming axis beside skins (ZER0-093)
 * ----------------------------------------------------------------------------
 * Behavioural/structural regression tests for:
 *
 *   - `theme_design` on <html data-theme-design="…"> (_layouts/root.html),
 *     from _config.yml or page front matter
 *   - classic (the default) adds no rules: computed styles match a page with
 *     no attribute at all
 *   - desktop (_sass/designs/_desktop.scss): paper ground, sticker shadow on
 *     panels, press-down buttons, monospace machine text
 *   - marketing layout (_layouts/marketing.html): one H1 in a dark header, the
 *     header links on the active skin's dark-mode link colour for every skin,
 *     an "On this page" rail on wide screens only, no sideways scroll
 *   - marketing footer (_sass/designs/_marketing.scss): the "Powered by" row's
 *     label and links keep 4.5:1 as painted, opacity included, in every palette
 *     skin, light and dark (v1.34.0 faded the row to opacity 0.75: 3.75:1)
 *
 * Runs against the theme's demo pages (pages/designs-*.md). Forks without
 * them skip cleanly via gotoOrSkip().
 * ============================================================================
 */
const { test, expect } = require('@playwright/test');
const {
  VIEWPORTS, SKINS, gotoOrSkip, dismissCookieConsent, measurePaintedContrast,
} = require('../fixtures');

const MARKETING_URL = '/designs/marketing/';
const DESKTOP_URL = '/designs/desktop/';

/** WCAG 2.x contrast ratio between two computed `rgb(…)` strings. */
function contrast(a, b) {
  const lum = (rgb) => {
    const [r, g, bl] = rgb.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number).map((v) => {
      const c = v / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Palette skins (_sass/theme/_skins.scss) publish --zer0-color-link-on-dark;
 *  the legacy `contrast` and `dark` entries in SKINS do not, so they are skipped. */
const isPaletteSkin = (page, skin) => page.evaluate((s) => {
  document.documentElement.setAttribute('data-theme-skin', s);
  return getComputedStyle(document.documentElement)
    .getPropertyValue('--zer0-color-link-on-dark').trim() !== '';
}, skin);

/** Switching skins mid-test: links animate colour, so read the settled value. */
const noTransitions = (page) => page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; }' });

const setDesign = (page, value) => page.evaluate((v) => {
  if (v === null) document.documentElement.removeAttribute('data-theme-design');
  else document.documentElement.setAttribute('data-theme-design', v);
}, value);

test.describe('Theme designs — the attribute', { tag: '@critical' }, () => {
  test.beforeEach(async ({ page }) => {
    await dismissCookieConsent(page);
    await page.setViewportSize(VIEWPORTS.desktop);
  });

  test('a page with no theme_design gets the site default', async ({ page }) => {
    await gotoOrSkip(page, '/');
    await expect(page.locator('html')).toHaveAttribute('data-theme-design', /^[a-z-]+$/);
  });

  test('front matter picks a design for one page', async ({ page }) => {
    await gotoOrSkip(page, DESKTOP_URL);
    await expect(page.locator('html')).toHaveAttribute('data-theme-design', 'desktop');
  });

  test('classic adds no rules: computed styles match a page without the attribute', async ({ page }) => {
    await gotoOrSkip(page, '/');
    const probe = () => page.evaluate(() => {
      const pick = (sel, props) => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const cs = getComputedStyle(el);
        return props.map((p) => cs.getPropertyValue(p));
      };
      return JSON.stringify([
        pick('body', ['background-color', 'font-family']),
        pick('h1', ['font-weight', 'letter-spacing']),
        pick('.card', ['box-shadow', 'border-radius']),
        pick('.btn', ['box-shadow', 'border-radius']),
        pick('.bd-footer', ['display', 'flex-direction']),
      ]);
    });
    await setDesign(page, null);
    const without = await probe();
    await setDesign(page, 'classic');
    expect(await probe()).toBe(without);
  });
});

test.describe('Theme designs — desktop', () => {
  test.beforeEach(async ({ page }) => {
    await dismissCookieConsent(page);
    await page.setViewportSize(VIEWPORTS.desktop);
    await gotoOrSkip(page, DESKTOP_URL);
  });

  test('paper ground in light and dark mode', async ({ page }) => {
    for (const [mode, ground] of [['light', 'rgb(238, 239, 233)'], ['dark', 'rgb(22, 23, 29)']]) {
      await page.evaluate((m) => document.documentElement.setAttribute('data-bs-theme', m), mode);
      const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
      expect(bg, `${mode} ground`).toBe(ground);
    }
  });

  test('panels carry the sticker shadow, buttons press down, code is monospace', async ({ page }) => {
    const styles = await page.evaluate(() => {
      const cs = (sel) => getComputedStyle(document.querySelector(sel));
      return {
        card: cs('#main-content .card').boxShadow,
        btn: cs('#main-content .btn-outline-secondary').boxShadow,
        code: cs('#main-content code').fontFamily,
      };
    });
    expect(styles.card).toMatch(/-3px 3px 0px/);
    expect(styles.btn).toMatch(/0px 2px 0px/);
    expect(styles.code.toLowerCase()).toMatch(/mono|menlo|consolas/);
  });

  test('every skin keeps 4.5:1 for links on the paper ground', async ({ page }) => {
    await noTransitions(page);
    await page.evaluate(() => document.documentElement.setAttribute('data-bs-theme', 'light'));
    let checked = 0;
    for (const skin of SKINS) {
      if (!(await isPaletteSkin(page, skin))) continue;
      checked += 1;
      const [link, ground] = await page.evaluate((s) => {
        document.documentElement.setAttribute('data-theme-skin', s);
        const probe = document.createElement('span');
        probe.style.color = 'var(--bs-link-color)';
        document.body.appendChild(probe);
        const out = [getComputedStyle(probe).color, getComputedStyle(document.body).backgroundColor];
        probe.remove();
        return out;
      }, skin);
      expect(contrast(link, ground), `${skin} link on paper`).toBeGreaterThanOrEqual(4.5);
    }
    expect(checked).toBeGreaterThanOrEqual(7);
  });
});

test.describe('Marketing layout', { tag: '@critical' }, () => {
  test.beforeEach(async ({ page }) => {
    await dismissCookieConsent(page);
  });

  test('one H1, in the dark page header, with the rail on wide screens', async ({ page }) => {
    await page.setViewportSize(VIEWPORTS.desktop);
    await gotoOrSkip(page, MARKETING_URL);
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('.zer0-page-header h1')).toBeVisible();
    await expect(page.locator('.zer0-page-header')).toHaveAttribute('data-bs-theme', 'dark');
    await expect(page.locator('.zer0-summary')).toBeVisible();
    const toc = page.locator('#TableOfContents.zer0-toc');
    await expect(toc).toBeVisible();
    expect(await toc.locator('a').count()).toBeGreaterThanOrEqual(3);
  });

  test('the rail is a wide-screen aid: hidden on a phone, and nothing scrolls sideways', async ({ page }) => {
    await page.setViewportSize(VIEWPORTS.mobile);
    await gotoOrSkip(page, MARKETING_URL);
    await expect(page.locator('#TableOfContents.zer0-toc')).toBeHidden();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test('header links follow the active skin\'s dark-mode link colour, at 4.5:1 or better', async ({ page }) => {
    await page.setViewportSize(VIEWPORTS.desktop);
    await gotoOrSkip(page, MARKETING_URL);
    await noTransitions(page);
    let checked = 0;
    for (const skin of SKINS) {
      if (!(await isPaletteSkin(page, skin))) continue;
      checked += 1;
      const { link, expected } = await page.evaluate((s) => {
        document.documentElement.setAttribute('data-theme-skin', s);
        const header = document.querySelector('.zer0-page-header');
        const a = header.querySelector('.breadcrumb a');
        const probe = document.createElement('span');
        probe.style.color = 'var(--zer0-color-link-on-dark)';
        header.appendChild(probe);
        const out = { link: getComputedStyle(a).color, expected: getComputedStyle(probe).color };
        probe.remove();
        return out;
      }, skin);
      expect(link, `${skin} crumb colour`).toBe(expected);
      // #10294a is the lightest stop of the header's gradient.
      expect(contrast(link, 'rgb(16, 41, 74)'), `${skin} crumb contrast`).toBeGreaterThanOrEqual(4.5);
    }
    expect(checked).toBeGreaterThanOrEqual(7);
  });

  test('a card that is a link lifts on hover under the marketing design', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.setViewportSize(VIEWPORTS.desktop);
    await gotoOrSkip(page, MARKETING_URL);
    const linked = page.locator('.card:has(.stretched-link)').first();
    await linked.hover();
    await expect.poll(() => linked.evaluate((el) => getComputedStyle(el).transform)).not.toBe('none');
  });
});

test.describe('Marketing design — footer credits', { tag: '@critical' }, () => {
  // The design moves the "Powered by" row under the dark block as a quieter
  // line. Quieter must not mean under WCAG 1.4.3: measure the label and every
  // credit as painted, so a fade by opacity counts against them.
  const CREDITS = '.bd-footer > .footer-powered-by :is(.footer-powered-by-label, .powered-by-link)';

  test.beforeEach(async ({ page }) => {
    await dismissCookieConsent(page);
    await page.setViewportSize(VIEWPORTS.desktop);
    await gotoOrSkip(page, MARKETING_URL);
    await noTransitions(page);
  });

  for (const mode of ['light', 'dark']) {
    test(`the "Powered by" label and links keep 4.5:1 in every palette skin (${mode})`, async ({ page }) => {
      await expect(page.locator('html')).toHaveAttribute('data-theme-design', 'marketing');
      await page.evaluate((m) => document.documentElement.setAttribute('data-bs-theme', m), mode);
      const failing = [];
      let checked = 0;
      for (const skin of SKINS) {
        if (!(await isPaletteSkin(page, skin))) continue;
        checked += 1;
        const rows = await measurePaintedContrast(page, CREDITS);
        expect(rows.length, `${skin}: the label and at least one credit`).toBeGreaterThanOrEqual(2);
        for (const r of rows) {
          if (r.ratio < 4.5) failing.push(`${skin}: ${r.ratio}:1  ${r.fg} on ${r.bg}  ${r.probe}`);
        }
      }
      expect(checked).toBeGreaterThanOrEqual(7);
      expect(failing, `under 4.5:1 (${mode}):\n${failing.join('\n')}`).toEqual([]);
    });
  }
});

// =============================================================================
// section-topic-controls.spec.js — Section sidebar topic controls
// =============================================================================
// Regression cover for the dead sub-topic anchors in the section sidebar.
//
// The bug: _includes/navigation/section-sidebar.html emitted
// <a href="#{{ subcat | slugify }}"> for every tag with >= 1 post, but the
// matching scroll target — <section id="{{ subcat | slugify }}"> at
// _layouts/section.html — is only emitted inside the `magazine` branch, and
// there only for the first 5 sub-categories that still have a post once the
// featured hero is excluded. So:
//
//   - grid / list sections emitted ONE DEAD ANCHOR PER TAG (no ids at all)
//   - magazine sections emitted dead anchors for tags 6..15, because the
//     sidebar iterated `limit: 15` while the layout rendered `limit: 5`
//
// A clean build of this repo's own demo site carried 64 such anchors. They are
// invalid markup, a dead click for keyboard and screen-reader users, and they
// left the sidebar's IntersectionObserver scrollspy unable to ever activate.
//
// The fix: an anchor is emitted only where a target provably exists (magazine,
// and only for the exact set the layout renders). Every other style renders
// <button data-filter="..."> instead, which the layout's existing [data-filter]
// handler already wires to the [data-tags] cards.
//
// These tests assert the invariant directly — every same-page anchor on a
// section page resolves to a real element — plus the control-type split and
// the filtering behaviour that replaced the anchors.
// =============================================================================

const { test, expect } = require('@playwright/test');

// The demo site covers all three styles; see pages/_posts/*/2000-01-01-index.md
const SECTION_PAGES = [
  { url: '/news/science/', style: 'grid' },
  { url: '/news/development/', style: 'grid' },
  { url: '/news/technology/', style: 'grid' },
  { url: '/news/business/', style: 'list' },
  { url: '/news/world/', style: 'magazine' },
  { url: '/news/tutorial/', style: 'magazine' },
];

test.describe('Section topic controls', () => {
  for (const { url, style } of SECTION_PAGES) {
    test(`${url} (${style}): every same-page anchor resolves`, async ({ page }) => {
      await page.goto(url);

      const dangling = await page.evaluate(() =>
        Array.from(document.querySelectorAll('a[href^="#"]'))
          .map((a) => a.getAttribute('href'))
          .filter((h) => h && h.length > 1)
          .filter((h) => {
            try {
              return document.querySelector(h) === null;
            } catch {
              return true; // unparseable selector counts as broken
            }
          }),
      );

      expect(dangling, `dangling anchors on ${url}`).toEqual([]);
    });

    test(`${url} (${style}): sidebar uses the control type its style supports`, async ({ page }) => {
      await page.goto(url);

      const links = await page.locator('.section-sidebar-desktop a.nav-link').count();
      const buttons = await page.locator('.section-sidebar-desktop button.nav-link').count();

      if (style === 'magazine') {
        // Scroll targets exist here, so topics are real anchors.
        expect(links).toBeGreaterThan(0);
        expect(buttons).toBe(0);
      } else {
        // No per-topic scroll targets exist; topics must be filter buttons.
        expect(buttons).toBeGreaterThan(0);
        expect(links).toBe(0);
      }
    });
  }

  test('magazine: every sidebar topic anchor has a matching <section id>', async ({ page }) => {
    await page.goto('/news/tutorial/');

    const { hrefs, ids } = await page.evaluate(() => ({
      hrefs: Array.from(document.querySelectorAll('.section-sidebar-desktop a.nav-link'))
        .map((a) => a.getAttribute('href'))
        .filter(Boolean),
      ids: Array.from(document.querySelectorAll('section[id]')).map((s) => s.id),
    }));

    expect(hrefs.length).toBeGreaterThan(0);
    for (const href of hrefs) {
      expect(ids, `${href} has no matching <section id>`).toContain(href.slice(1));
    }
  });

  test('grid: sidebar topic button filters the card list', async ({ page }) => {
    await page.goto('/news/technology/');

    const cards = page.locator('[data-tags]');
    const totalCards = await cards.count();
    expect(totalCards).toBeGreaterThan(0);

    // :not() rather than .filter({ hasNot }) — hasNot excludes elements that
    // CONTAIN a match, and the "All Articles" button does not contain a
    // [data-filter="all"] descendant, it IS one. With hasNot this resolved to
    // the All button, so the test filtered by "all", every card stayed visible,
    // and the tag assertion below failed against an unfiltered list.
    const topicButton = page
      .locator('.section-sidebar-desktop button.nav-link[data-filter]:not([data-filter="all"])')
      .first();
    const filter = await topicButton.getAttribute('data-filter');
    expect(filter, 'expected at least one non-"all" topic control').not.toBe('all');

    await topicButton.click();

    // Only cards carrying that tag remain visible.
    const visible = await cards.evaluateAll(
      (els, f) => els.filter((el) => el.style.display !== 'none').map((el) => el.dataset.tags),
      filter,
    );
    expect(visible.length).toBeGreaterThan(0);
    for (const tags of visible) {
      // Whole-tag membership, not toContain: a substring check is the very bug
      // this pins — it passes for a card tagged "edge-ai" when filtering "ai".
      expect(String(tags).split(' ').filter(Boolean)).toContain(filter);
    }

    // The filtered count must agree with the topic's own badge. These are built
    // by two different mechanisms — the badge in Liquid, the filtering in JS —
    // and they silently disagreed while the filter matched substrings.
    const badge = await topicButton.locator('.badge').textContent();
    expect(visible.length).toBe(Number(badge.trim()));

    // The clicked control is marked active, and stays a nav-link (no pill
    // btn-* classes leak onto the sidebar).
    await expect(topicButton).toHaveClass(/active/);
    await expect(topicButton).not.toHaveClass(/btn-outline-secondary/);
  });

  test('grid: "All Articles" restores every card after filtering', async ({ page }) => {
    await page.goto('/news/technology/');

    const cards = page.locator('[data-tags]');
    const totalCards = await cards.count();

    // See the note on the previous test: hasNot did not exclude the All button.
    await page
      .locator('.section-sidebar-desktop button.nav-link[data-filter]:not([data-filter="all"])')
      .first()
      .click();

    const afterFilter = await cards.evaluateAll(
      (els) => els.filter((el) => el.style.display !== 'none').length,
    );
    expect(afterFilter).toBeLessThan(totalCards);

    await page.locator('.section-sidebar-desktop button.nav-link[data-filter="all"]').click();

    const afterReset = await cards.evaluateAll(
      (els) => els.filter((el) => el.style.display !== 'none').length,
    );
    expect(afterReset).toBe(totalCards);
  });

  // Issue #656: the pill row was `sub_categories | sort` then `limit: 8`, so it
  // kept the first 8 topics ALPHABETICALLY. On /news/technology/ (22 topics)
  // "manufacturing" (3 posts) and "strategy" (2) had no pill while 1-post
  // topics did, and "strategy" fell off the 15-item desktop sidebar too.
  // Controls now rank busiest first (count desc, name asc), keep the caps
  // (8 pills / 15 sidebar) and add a "+N more" opener for the rest.
  test('grid: filter pills show the busiest topics first', async ({ page }) => {
    await page.goto('/news/technology/');

    const pills = await page
      .locator('.topic-filters button[data-filter]:not([data-filter="all"])')
      .evaluateAll((els) => els.map((el) => el.dataset.filter));
    expect(pills).toHaveLength(8);
    expect(pills[0]).toBe('ai');
    for (const busy of ['ai', 'manufacturing', 'digital-transformation', 'strategy']) {
      expect(pills, `pill for multi-post topic ${busy}`).toContain(busy);
    }
    await expect(page.locator('.topic-filters button[data-filter="all"]')).toHaveCount(1);

    // The rest are one click away: a "+N more" control that opens the full
    // topic list and is not itself a filter.
    const total = await page.locator('#sectionSidebar button[data-filter]:not([data-filter="all"])').count();
    const more = page.locator('.topic-filters [data-bs-target="#sectionSidebar"]');
    await expect(more).toHaveCount(1);
    await expect(more).not.toHaveAttribute('data-filter', /.*/);
    await expect(more).toHaveText(`+${total - 8} more`, { useInnerText: true });
    await more.click();
    await expect(page.locator('#sectionSidebar')).toHaveClass(/\bshow\b/);
  });

  test('grid: sidebar ranks topics by post count; offcanvas lists all', async ({ page }) => {
    await page.goto('/news/technology/');

    const desktop = await page
      .locator('.section-sidebar-desktop button[data-filter]:not([data-filter="all"])')
      .evaluateAll((els) => els.map((el) => el.dataset.filter));
    expect(desktop).toHaveLength(15);
    expect(desktop).toContain('strategy');

    const counts = await page
      .locator('#sectionSidebar button[data-filter]:not([data-filter="all"])')
      .evaluateAll((els) =>
        els.map((el) => ({ f: el.dataset.filter, n: Number(el.querySelector('.badge').textContent.trim()) })),
      );
    expect(counts).toHaveLength(22);
    expect(counts[0].f).toBe('ai');
    for (let i = 1; i < counts.length; i += 1) {
      expect(counts[i].n, `offcanvas order at ${counts[i].f}`).toBeLessThanOrEqual(counts[i - 1].n);
    }
  });

  // Issue #658: topic labels were `{{ subcat | capitalize }}`, and Liquid's
  // capitalize lowercases everything after the first letter, so "ai" read
  // "Ai", "b2b" read "B2b" and "edge-ai" read "Edge-ai". A label is now the
  // tag as authored, or its entry in _data/tag_labels.yml (the demo maps
  // ai / b2b / edge-ai). The slug used for filtering must not change.
  test('grid: topic labels come from tag_labels.yml or the tag as authored', async ({ page }) => {
    await page.goto('/news/technology/');

    const expected = { ai: 'AI', b2b: 'B2B', 'edge-ai': 'Edge AI', manufacturing: 'manufacturing' };

    // The visible label text of a control, excluding its icon and count badge.
    const labelOf = (loc) =>
      loc.evaluate((el) =>
        Array.from(el.childNodes)
          .filter((n) => n.nodeType === Node.TEXT_NODE || n.classList?.contains('nav-text'))
          .map((n) => n.textContent)
          .join('')
          .trim(),
      );

    for (const [slug, label] of Object.entries(expected)) {
      // Filter pills: only the 8 busiest topics get one, so only assert those present.
      const pill = page.locator(`.topic-filters button[data-filter="${slug}"]`);
      if (await pill.count()) {
        await expect(pill).toHaveText(label, { useInnerText: true });
      }

      // Desktop sidebar (the 15 busiest): visible, so innerText also catches a CSS text-transform.
      const side = page.locator(`.section-sidebar-desktop button[data-filter="${slug}"] .nav-text`);
      if (await side.count()) {
        await expect(side).toHaveText(label, { useInnerText: true });
      }

      // Mobile offcanvas lists every topic.
      const off = page.locator(`#sectionSidebar button[data-filter="${slug}"]`);
      expect(await labelOf(off), `offcanvas label for ${slug}`).toBe(label);
    }

    // "ai" is the busiest topic, so a mapped label is always checked on a pill and in the sidebar.
    await expect(page.locator('.topic-filters button[data-filter="ai"]')).toHaveCount(1);
    await expect(page.locator('.section-sidebar-desktop button[data-filter="ai"]')).toHaveCount(1);

    // Filtering still keys on the slug: the "AI" pill shows only ai-tagged cards.
    await page.locator('.topic-filters button[data-filter="ai"]').click();
    const visible = await page.locator('[data-tags]').evaluateAll((els) =>
      els.filter((el) => el.style.display !== 'none').map((el) => el.dataset.tags),
    );
    expect(visible.length).toBeGreaterThan(0);
    for (const tags of visible) {
      expect(String(tags).split(' ').filter(Boolean)).toContain('ai');
    }
  });

  test('magazine: section headings use the tag label, not capitalize', async ({ page }) => {
    await page.goto('/news/tutorial/');
    const sections = await page.locator('section.subcategory-section').evaluateAll((els) =>
      els.map((el) => ({ id: el.id, heading: el.querySelector('h2').innerText.trim() })),
    );
    expect(sections.length).toBeGreaterThan(0);
    // The demo's tutorial tags are lowercase single words, so each tag equals
    // its slug and none is in tag_labels.yml: the heading is the tag itself
    // ("css", where capitalize printed "Css").
    for (const { id, heading } of sections) {
      expect(heading, `heading of <section id="${id}">`).toBe(id);
    }
  });

  test('list sections expose data-tags so their topic buttons can filter', async ({ page }) => {
    await page.goto('/news/business/');

    // Before the fix the list branch emitted no [data-tags] at all, which would
    // have made sidebar filter buttons inert.
    await expect(page.locator('[data-tags]').first()).toBeAttached();
  });
});

// Issue #655 (WCAG 4.1.2 / 4.1.3): the topic filters are toggle buttons, but
// their selection lived only in `.active` and colour classes, and filtering the
// grid changed card `display` silently. Every [data-filter] control — the grid
// pills, the desktop sidebar and the offcanvas copies — now carries
// aria-pressed, kept in sync by the one [data-filter] handler, and a polite
// status region reports what the filter left on screen.
test.describe('Section topic filters expose state to assistive tech (#655)', () => {
  const PAGE = '/news/science/';

  const pressedByFilter = (page) =>
    page.locator('[data-filter]').evaluateAll((els) =>
      els.map((el) => ({ filter: el.dataset.filter, pressed: el.getAttribute('aria-pressed') })),
    );

  const visibleCards = (page) =>
    page.locator('[data-tags]').evaluateAll((els) => els.filter((el) => el.style.display !== 'none').length);

  test('every filter control has aria-pressed, and only "all" is pressed on load', async ({ page }) => {
    await page.goto(PAGE);
    const controls = await pressedByFilter(page);
    expect(controls.length).toBeGreaterThan(1);
    for (const { filter, pressed } of controls) {
      expect(pressed, `aria-pressed on [data-filter="${filter}"]`).toBe(filter === 'all' ? 'true' : 'false');
    }
    // The grid pills are real buttons that never submit.
    const pillTypes = await page
      .locator('.topic-filters button[data-filter]')
      .evaluateAll((els) => els.map((el) => el.getAttribute('type')));
    expect(pillTypes.length).toBeGreaterThan(1);
    expect(new Set(pillTypes)).toEqual(new Set(['button']));
  });

  test('aria-pressed follows a click across pills, sidebar and offcanvas', async ({ page }) => {
    await page.goto(PAGE);

    const pill = page.locator('.topic-filters button[data-filter]:not([data-filter="all"])').first();
    const topic = await pill.getAttribute('data-filter');
    await pill.click();

    let controls = await pressedByFilter(page);
    // The topic has a control in more than one group (pill + sidebar + offcanvas).
    expect(controls.filter((c) => c.filter === topic).length).toBeGreaterThan(1);
    for (const { filter, pressed } of controls) {
      expect(pressed, `aria-pressed on [data-filter="${filter}"]`).toBe(filter === topic ? 'true' : 'false');
    }

    // A sidebar button updates the pills the same way.
    const sidebarBtn = page
      .locator(`.section-sidebar-desktop button[data-filter]:not([data-filter="all"]):not([data-filter="${topic}"])`)
      .first();
    const other = await sidebarBtn.getAttribute('data-filter');
    await sidebarBtn.click();
    controls = await pressedByFilter(page);
    for (const { filter, pressed } of controls) {
      expect(pressed, `aria-pressed on [data-filter="${filter}"]`).toBe(filter === other ? 'true' : 'false');
    }
    const otherPill = page.locator(`.topic-filters button[data-filter="${other}"]`);
    if (await otherPill.count()) await expect(otherPill).toHaveAttribute('aria-pressed', 'true');
    await expect(pill).toHaveAttribute('aria-pressed', 'false');
  });

  test('filtering is announced through one polite status region', async ({ page }) => {
    await page.goto(PAGE);

    const status = page.locator('[data-filter-status]');
    await expect(status).toHaveCount(1);
    await expect(status).toHaveAttribute('role', 'status');
    await expect(status).toHaveAttribute('aria-live', 'polite');

    const total = await page.locator('[data-tags]').count();
    const pill = page.locator('.topic-filters button[data-filter]:not([data-filter="all"])').first();
    const label = (await pill.innerText()).trim();
    await pill.click();
    const shown = await visibleCards(page);
    expect(shown).toBeLessThanOrEqual(total);
    await expect(status).toHaveText(`Showing ${shown} of ${total} ${total === 1 ? 'article' : 'articles'} tagged ${label}`);

    await page.locator('.topic-filters button[data-filter="all"]').click();
    await expect(status).toHaveText(`Showing all ${total} ${total === 1 ? 'article' : 'articles'}`);
  });
});

test.describe('Section topic filters pass axe after filtering (#655)', () => {
  test('/news/science/ has no WCAG A/AA violations with a topic selected', async ({ page }) => {
    const AxeBuilder = require('@axe-core/playwright').default;
    await page.goto('/news/science/');
    await page.locator('.topic-filters button[data-filter]:not([data-filter="all"])').first().click();
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
  });
});
